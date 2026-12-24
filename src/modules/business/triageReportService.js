/**
 * Serviço de Relatório de Triagem da Conversa — NEO
 * Consolida de forma segura e isolada por `tenantId`:
 *  - Dados de identidade do contato / sessão WhatsApp
 *  - Dados coletados pela IA (`ChatSession.stateData.triageData` + `ChatMessage.metadata.triageExtract` + `docExtract`)
 *  - Extração determinística por regex sobre o histórico (e-mail, CPF, CNPJ, CEP) para conversas antigas
 *  - Documentos / comprovantes em `DocumentSubmission`
 *  - Correspondência com cliente já cadastrado (`existingClient`)
 */
const prisma = require('../../database/prisma');
const { getBrazilianPhoneVariants } = require('../chat/chatSessionService');

function digitsOnly(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function phoneTailKey(raw) {
  const d = digitsOnly(raw);
  if (d.length < 8) return '';
  return d.slice(-8);
}

function parseJsonSafe(raw, fallback = null) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function extractRegexTriageFromMessages(messages = []) {
  const found = {
    email: null,
    cpfCnpj: null,
    cep: null,
    address: null,
    serviceRequested: null
  };

  for (const msg of messages) {
    const meta = parseJsonSafe(msg.metadata, {});
    if (meta?.triageExtract && typeof meta.triageExtract === 'object') {
      if (!found.email && meta.triageExtract.email) found.email = String(meta.triageExtract.email).trim();
      if (!found.cpfCnpj && meta.triageExtract.cpfCnpj) found.cpfCnpj = String(meta.triageExtract.cpfCnpj).trim();
      if (!found.address && meta.triageExtract.address) found.address = String(meta.triageExtract.address).trim();
      if (!found.serviceRequested && meta.triageExtract.serviceRequested) {
        found.serviceRequested = String(meta.triageExtract.serviceRequested).trim();
      }
    }

    if (msg.role !== 'user') continue;
    const text = String(msg.content || '').trim();
    if (!text) continue;

    if (!found.email) {
      const emailMatch = text.match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
      if (emailMatch) found.email = emailMatch[1].toLowerCase();
    }
    if (!found.cpfCnpj) {
      const cnpjFmt = text.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
      const cpfFmt = text.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
      const cnpjRaw = text.match(/\b(\d{14})\b/);
      const cpfRaw = text.match(/\b(\d{11})\b/);
      if (cnpjFmt) found.cpfCnpj = cnpjFmt[1];
      else if (cpfFmt) found.cpfCnpj = cpfFmt[1];
      else if (cnpjRaw) found.cpfCnpj = cnpjRaw[1];
      else if (cpfRaw && !cpfRaw[1].startsWith('55') && !/^[1-9]{2}9\d{8}$/.test(cpfRaw[1])) {
        found.cpfCnpj = cpfRaw[1];
      }
    }
    if (!found.cep) {
      const cepMatch = text.match(/\b(\d{5}-?\d{3})\b/);
      if (cepMatch) found.cep = cepMatch[1];
    }
    if (!found.address) {
      const addrMatch = text.match(/\b((?:rua|r\.|av\.?|avenida|travessa|estrada|alameda|rod\.?|rodovia)\s+[^\n;.!?]{4,90})/i);
      if (addrMatch) found.address = addrMatch[1].trim();
    }
  }

  return found;
}

async function buildConversationTriageReport(tenantId, rawPhone) {
  const cleanPhone = digitsOnly(rawPhone) || String(rawPhone || '').trim();
  const variants = getBrazilianPhoneVariants(cleanPhone);
  const tail = phoneTailKey(cleanPhone);

  const [sessions, messages, contacts, allDocs, allClients] = await Promise.all([
    prisma.chatSession.findMany({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : cleanPhone
      },
      orderBy: { lastInteraction: 'desc' }
    }),
    prisma.chatMessage.findMany({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : cleanPhone
      },
      orderBy: { createdAt: 'asc' },
      take: 150
    }),
    prisma.whatsAppContact.findMany({
      where: {
        tenantId,
        phone: variants.length > 1 ? { in: variants } : cleanPhone
      },
      take: 5
    }),
    prisma.documentSubmission.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 150
    }),
    prisma.client.findMany({
      where: { tenantId },
      select: {
        id: true,
        tradeName: true,
        legalName: true,
        representativeName: true,
        document: true,
        email: true,
        phone: true,
        linkedContactPhone: true,
        address: true
      }
    })
  ]);

  const session = sessions[0] || null;
  const contact = contacts[0] || null;
  const stateData = parseJsonSafe(session?.stateData, {});
  const storedTriage = stateData?.triageData && typeof stateData.triageData === 'object' ? stateData.triageData : {};
  const regexTriage = extractRegexTriageFromMessages(messages);

  const documents = allDocs
    .filter((d) => {
      if (tail && phoneTailKey(d.customerPhone) === tail) return true;
      const docDigits = digitsOnly(d.customerDocument);
      const triageDocDigits = digitsOnly(storedTriage.cpfCnpj || regexTriage.cpfCnpj);
      if (docDigits && triageDocDigits && docDigits === triageDocDigits) return true;
      return false;
    })
    .slice(0, 20)
    .map((d) => ({
      id: d.id,
      docType: d.docType,
      title: d.title,
      amount: d.amount,
      dueDate: d.dueDate,
      status: d.status,
      customerEmail: d.customerEmail,
      customerDocument: d.customerDocument,
      aiSummary: d.aiSummary,
      fileUrl: d.fileUrl || d.nfFileUrl || d.boletoFileUrl || null,
      createdAt: d.createdAt
    }));

  const docWithEmail = documents.find((d) => d.customerEmail);
  const docWithCpfCnpj = documents.find((d) => d.customerDocument);

  const resolvedName =
    storedTriage.customerName ||
    contact?.name ||
    contact?.pushName ||
    session?.customerName ||
    '';
  const resolvedEmail =
    storedTriage.email ||
    regexTriage.email ||
    docWithEmail?.customerEmail ||
    '';
  const resolvedCpfCnpj =
    storedTriage.cpfCnpj ||
    regexTriage.cpfCnpj ||
    docWithCpfCnpj?.customerDocument ||
    '';
  const resolvedAddress =
    storedTriage.address ||
    regexTriage.address ||
    '';
  const resolvedService =
    storedTriage.serviceRequested ||
    regexTriage.serviceRequested ||
    '';
  const resolvedUrgency = storedTriage.urgency || '';
  const resolvedSummary = storedTriage.summary || '';
  const resolvedNotes = contact?.notes || '';

  // Localiza cliente existente (telefone ou CPF/CNPJ) dentro do tenant
  const cpfDigits = digitsOnly(resolvedCpfCnpj);
  const existingClient =
    allClients.find((cl) => {
      if (tail && (phoneTailKey(cl.phone) === tail || phoneTailKey(cl.linkedContactPhone) === tail)) return true;
      if (cpfDigits && cpfDigits.length >= 11 && digitsOnly(cl.document) === cpfDigits) return true;
      return false;
    }) || null;

  const fields = [
    { key: 'customerName', label: 'Nome / Empresa', value: resolvedName || existingClient?.tradeName || '', group: 'contato' },
    { key: 'phone', label: 'Telefone / WhatsApp', value: cleanPhone ? `+${cleanPhone}` : '', group: 'contato' },
    { key: 'email', label: 'E-mail', value: resolvedEmail || existingClient?.email || '', group: 'contato' },
    { key: 'cpfCnpj', label: 'CPF / CNPJ', value: resolvedCpfCnpj || existingClient?.document || '', group: 'fiscal' },
    { key: 'address', label: 'Endereço', value: resolvedAddress || existingClient?.address || '', group: 'endereco' },
    ...(regexTriage.cep ? [{ key: 'cep', label: 'CEP', value: regexTriage.cep, group: 'endereco' }] : []),
    { key: 'serviceRequested', label: 'Serviço / Problema', value: resolvedService, group: 'triagem' },
    { key: 'urgency', label: 'Urgência / Turno', value: resolvedUrgency, group: 'triagem' },
    { key: 'summary', label: 'Resumo da IA', value: resolvedSummary, group: 'triagem' },
    { key: 'notes', label: 'Observações do contato', value: resolvedNotes, group: 'triagem' }
  ].filter((f) => Boolean(String(f.value || '').trim()));

  // Captura extrações de comprovantes/PDFs salvas direto nas mensagens (ex: [DOC_EXTRACT])
  const messageDocExtracts = [];
  for (const m of messages) {
    const meta = parseJsonSafe(m.metadata, {});
    if (meta?.docExtract && typeof meta.docExtract === 'object') {
      messageDocExtracts.push({
        docType: meta.docExtract.docType || 'DOCUMENTO',
        title: meta.docExtract.title || 'Documento enviado na conversa',
        amount: meta.docExtract.amount ?? null,
        dueDate: meta.docExtract.dueDate || null,
        summary: meta.docExtract.summary || '',
        createdAt: m.createdAt
      });
    }
  }

  return {
    identity: {
      customerName: resolvedName || existingClient?.tradeName || cleanPhone,
      customerPhone: cleanPhone,
      pushName: contact?.pushName || null,
      whatsappLinked: Boolean(contact)
    },
    fields,
    documents,
    messageDocExtracts,
    existingClient: existingClient
      ? {
          id: existingClient.id,
          tradeName: existingClient.tradeName,
          document: existingClient.document,
          email: existingClient.email,
          phone: existingClient.phone,
          address: existingClient.address
        }
      : null,
    clientPrefill: {
      id: existingClient?.id || undefined,
      tradeName: resolvedName || existingClient?.tradeName || cleanPhone,
      phone: cleanPhone,
      linkedContactPhone: cleanPhone,
      whatsappLinked: true,
      email: resolvedEmail || existingClient?.email || '',
      document: resolvedCpfCnpj || existingClient?.document || '',
      address: resolvedAddress || existingClient?.address || '',
      notes: [
        resolvedService ? `Serviço solicitado: ${resolvedService}` : '',
        resolvedSummary ? `Resumo triagem IA: ${resolvedSummary}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    }
  };
}

module.exports = {
  buildConversationTriageReport,
  extractRegexTriageFromMessages
};
