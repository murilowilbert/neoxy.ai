const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const prisma = require('../../database/prisma');
const { logger } = require('../../config');
const realtimeBus = require('../realtime/realtimeBus');
const evolutionClient = require('../whatsapp/evolutionClient');
const whatsappSyncService = require('../whatsapp/whatsappSyncService');
const antiBanService = require('../whatsapp/antiBanService');
const outboundQueueService = require('../whatsapp/outboundQueueService');
const { humanizeWhatsAppReply } = require('../ai/humanizerFilter');
const emailService = require('../notifications/emailService');
const {
  isValidEmail,
  resolveTenantContactEmail,
  resolveTenantPublicLogoUrl,
  renderTenantEmailTemplate
} = require('../notifications/emailTemplate');
const { createZipBuffer } = require('./zipBuilder');
const {
  sanitizeOrganizedFileName,
  validateBillingFileBuffer,
  parseNfeXml,
  extractPdfBillingData,
  persistBillingAsset,
  readBillingAssetBuffer,
  formatCpfCnpjDigits,
  formatCepDigits,
  formatBrazilianTitleCase,
  composeStructuredAddress,
  normalizePhoneBr,
  normalizeIsoDate,
  parseMoneyValue
} = require('./billingExtractor');

const FONTS_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const FONT_REGULAR = path.join(FONTS_DIR, 'IBMPlexSans-Regular.ttf');
const FONT_BOLD = path.join(FONTS_DIR, 'IBMPlexSans-Bold.ttf');

const VALID_STATUSES = new Set(['OPEN', 'PENDING', 'OVERDUE', 'PAYMENT_REPORTED', 'PAID', 'DRAFT', 'ARCHIVED', 'REVIEWED']);

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function getBrtNowParts(now = new Date()) {
  const d = new Date(now);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(d);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const yyyy = map.year || String(d.getUTCFullYear());
    const mm = map.month || String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = map.day || String(d.getUTCDate()).padStart(2, '0');
    const hour = Number(map.hour === '24' ? 0 : map.hour || 0);
    const minute = Number(map.minute || 0);
    return {
      todayIso: `${yyyy}-${mm}-${dd}`,
      yearMonth: `${yyyy}-${mm}`,
      hour,
      minute
    };
  } catch {
    const shifted = new Date(d.getTime() - 3 * 60 * 60 * 1000);
    const yyyy = shifted.getUTCFullYear();
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(shifted.getUTCDate()).padStart(2, '0');
    return {
      todayIso: `${yyyy}-${mm}-${dd}`,
      yearMonth: `${yyyy}-${mm}`,
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes()
    };
  }
}

function formatDateDisplayBr(isoOrBr) {
  const s = String(isoOrBr || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s || '-';
}

function formatMoneyBr(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function computeEffectiveStatus(doc, todayIso) {
  const rawStatus = String(doc?.status || 'OPEN').toUpperCase();
  if (rawStatus === 'REVIEWED' || rawStatus === 'PAID') return 'PAID';
  if (rawStatus === 'PAYMENT_REPORTED' || rawStatus === 'DRAFT' || rawStatus === 'ARCHIVED' || rawStatus === 'OVERDUE') {
    return rawStatus;
  }
  if ((rawStatus === 'OPEN' || rawStatus === 'PENDING') && doc?.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.dueDate)) {
    const todayMs = new Date(`${todayIso}T12:00:00Z`).getTime();
    const dueMs = new Date(`${doc.dueDate}T12:00:00Z`).getTime();
    if (Number.isFinite(todayMs) && Number.isFinite(dueMs)) {
      const diffDays = Math.round((dueMs - todayMs) / 86400000);
      if (diffDays < 0) return 'OVERDUE';
      if (diffDays >= 0 && diffDays <= 3) return 'PENDING';
    }
  }
  return rawStatus === 'PENDING' ? 'PENDING' : 'OPEN';
}

function statusLabelPt(effectiveStatus) {
  switch (String(effectiveStatus || '').toUpperCase()) {
    case 'PAID':
      return 'Pago';
    case 'PAYMENT_REPORTED':
      return 'Informou pagamento';
    case 'OVERDUE':
      return 'Atrasado';
    case 'DRAFT':
      return 'Rascunho';
    case 'ARCHIVED':
      return 'Arquivado';
    case 'PENDING':
      return 'Vencendo';
    case 'OPEN':
    default:
      return 'Em aberto';
  }
}

function resolveAttachmentExt(url, mimeType, fallback = 'pdf') {
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('xml')) return 'xml';
  if (m.includes('pdf')) return 'pdf';
  const u = String(url || '').toLowerCase();
  if (u.endsWith('.xml')) return 'xml';
  if (u.endsWith('.pdf')) return 'pdf';
  return fallback;
}

function enrichBillingRecord(doc, clientsIndex = null, todayIso = getBrtNowParts().todayIso) {
  if (!doc) return doc;

  // Compatibilidade retroativa: registros legados com apenas fileUrl
  const legacyUrl = doc.fileUrl || null;
  const legacyIsNf =
    legacyUrl &&
    (String(doc.docType || '').toUpperCase().includes('NF') ||
      String(doc.docType || '').toUpperCase().includes('NOTA') ||
      legacyUrl.toLowerCase().endsWith('.xml'));

  const nfFileUrl = doc.nfFileUrl || (legacyIsNf ? legacyUrl : null);
  const boletoFileUrl = doc.boletoFileUrl || (!legacyIsNf && legacyUrl ? legacyUrl : null);

  const nfExt = nfFileUrl ? resolveAttachmentExt(nfFileUrl, doc.nfMimeType, 'pdf') : null;
  const boletoExt = boletoFileUrl ? resolveAttachmentExt(boletoFileUrl, doc.boletoMimeType, 'pdf') : null;

  const nfFileName = nfFileUrl
    ? sanitizeOrganizedFileName({
        kind: 'NF',
        customerName: doc.customerName,
        dueDate: doc.dueDate,
        ext: nfExt
      })
    : null;

  const boletoFileName = boletoFileUrl
    ? sanitizeOrganizedFileName({
        kind: 'BOLETO',
        customerName: doc.customerName,
        dueDate: doc.dueDate,
        ext: boletoExt
      })
    : null;

  let linkedClient = null;
  if (clientsIndex) {
    if (doc.clientId && clientsIndex.byId.has(doc.clientId)) {
      linkedClient = clientsIndex.byId.get(doc.clientId);
    } else if (doc.customerDocument) {
      const docDigits = normalizeDigits(doc.customerDocument);
      if (docDigits && clientsIndex.byDoc.has(docDigits)) {
        linkedClient = clientsIndex.byDoc.get(docDigits);
      }
    }
    if (!linkedClient && doc.customerPhone) {
      const phoneDigits = normalizeDigits(doc.customerPhone);
      if (phoneDigits && clientsIndex.byPhone.has(phoneDigits)) {
        linkedClient = clientsIndex.byPhone.get(phoneDigits);
      }
    }
  }

  const effectiveStatus = computeEffectiveStatus(doc, todayIso);

  return {
    ...doc,
    nfFileUrl,
    nfFileName,
    nfMimeType: doc.nfMimeType || (nfExt === 'xml' ? 'application/xml' : nfFileUrl ? 'application/pdf' : null),
    boletoFileUrl,
    boletoFileName,
    boletoMimeType: doc.boletoMimeType || (boletoFileUrl ? 'application/pdf' : null),
    hasNf: Boolean(nfFileUrl),
    hasBoleto: Boolean(boletoFileUrl),
    effectiveStatus,
    effectiveStatusLabel: statusLabelPt(effectiveStatus),
    client: linkedClient
      ? {
          id: linkedClient.id,
          tradeName: linkedClient.tradeName,
          legalName: linkedClient.legalName,
          document: linkedClient.document,
          phone: linkedClient.linkedContactPhone || linkedClient.phone,
          email: linkedClient.email,
          avatarUrl: linkedClient.avatarUrl
        }
      : null
  };
}

function buildClientsIndex(clients = []) {
  const byId = new Map();
  const byDoc = new Map();
  const byPhone = new Map();
  for (const c of clients) {
    byId.set(c.id, c);
    const d = normalizeDigits(c.document);
    if (d.length >= 11) byDoc.set(d, c);
    for (const p of [c.linkedContactPhone, c.phone]) {
      const pd = normalizeDigits(p);
      if (pd.length >= 8) {
        byPhone.set(pd, c);
        if (pd.startsWith('55') && pd.length >= 12) byPhone.set(pd.slice(2), c);
        else if (pd.length >= 10 && pd.length <= 11) byPhone.set(`55${pd}`, c);
      }
    }
  }
  return { byId, byDoc, byPhone };
}

function stripCompanySuffixes(str) {
  return normalizeText(str)
    .replace(/\b(ltda|me|epp|eireli|s\/a|s\.a\.|sa|ss|sociedade|simples|limitada|comercio|servicos|industria)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tenta localizar o cliente cadastrado por CPF/CNPJ, telefone ou nome;
 * se não existir, retorna sugestão estruturada para o modal perguntar ao usuário se deseja cadastrar.
 */
async function findMatchingClient(tenantId, extracted = {}) {
  const clients = await prisma.client.findMany({
    where: { tenantId },
    select: {
      id: true,
      document: true,
      tradeName: true,
      legalName: true,
      representativeName: true,
      phone: true,
      linkedContactPhone: true,
      email: true,
      address: true,
      avatarUrl: true
    }
  });

  const targetDoc = normalizeDigits(extracted.customerDocument);
  const targetName = normalizeText(extracted.customerName);
  const targetCoreName = stripCompanySuffixes(extracted.customerName);
  const targetPhone = normalizeDigits(extracted.customerPhone);

  let matched = null;

  // 1) CPF/CNPJ exato
  if (targetDoc.length >= 11) {
    matched = clients.find((c) => normalizeDigits(c.document) === targetDoc) || null;
  }

  // 2) Nome exato ou muito próximo (Fantasia / Razão Social, tolerando sufixos LTDA/ME/EPP)
  if (!matched && targetName.length >= 3) {
    matched =
      clients.find((c) => {
        const tn = normalizeText(c.tradeName);
        const ln = normalizeText(c.legalName);
        const tnCore = stripCompanySuffixes(c.tradeName);
        const lnCore = stripCompanySuffixes(c.legalName);
        return (
          (tn && (tn === targetName || tn.includes(targetName) || targetName.includes(tn))) ||
          (ln && (ln === targetName || ln.includes(targetName) || targetName.includes(ln))) ||
          (targetCoreName.length >= 3 &&
            ((tnCore && (tnCore === targetCoreName || tnCore.includes(targetCoreName) || targetCoreName.includes(tnCore))) ||
              (lnCore && (lnCore === targetCoreName || lnCore.includes(targetCoreName) || targetCoreName.includes(lnCore)))))
        );
      }) || null;
  }

  // 3) Telefone
  if (!matched && targetPhone.length >= 10) {
    const shortTarget = targetPhone.slice(-8);
    matched =
      clients.find((c) => {
        const p1 = normalizeDigits(c.linkedContactPhone || '');
        const p2 = normalizeDigits(c.phone || '');
        return (p1 && p1.endsWith(shortTarget)) || (p2 && p2.endsWith(shortTarget));
      }) || null;
  }

  if (matched) {
    return {
      matchedClient: matched,
      suggestedNewClient: null
    };
  }

  const hasUsefulData = Boolean(
    (extracted.customerName && String(extracted.customerName).trim().length >= 2) ||
      targetDoc.length >= 11
  );

  const formattedName = formatBrazilianTitleCase(extracted.customerName || '');
  const formattedAddress = formatBrazilianTitleCase(extracted.customerAddress || '', { isAddress: true });
  return {
    matchedClient: null,
    suggestedNewClient: hasUsefulData
      ? {
          document: extracted.customerDocument || '',
          tradeName: formattedName,
          legalName: targetDoc.length === 14 ? formattedName : '',
          email: extracted.customerEmail || '',
          phone: extracted.customerPhone || '',
          address: formattedAddress,
          cep: extracted.customerCep || formatCepDigits(formattedAddress),
          city: extracted.customerCity || ''
        }
      : null
  };
}

/**
 * Recebe upload de Nota Fiscal ou Boleto (PDF ou XML), valida segurança (magic bytes / Anti-XXE),
 * extrai dados, persiste em MediaAsset e verifica se o cliente já está cadastrado.
 */
async function uploadAndExtractDocument(tenant, { fileBase64, mimeType, originalName, expectedKind }) {
  if (!fileBase64) {
    throw new Error('Nenhum arquivo enviado.');
  }

  const b64Match = String(fileBase64).match(/^data:([^;]+);base64,([\s\S]+)$/);
  const resolvedMime = (b64Match ? b64Match[1] : mimeType || '').toLowerCase().trim();
  const rawBase64 = (b64Match ? b64Match[2] : String(fileBase64)).replace(/\s+/g, '');
  const buffer = Buffer.from(rawBase64, 'base64');

  const validated = validateBillingFileBuffer(buffer, resolvedMime, originalName);

  let extracted;
  if (validated.isXml) {
    const xmlStr = buffer.toString('utf8').replace(/^\uFEFF/, '');
    extracted = parseNfeXml(xmlStr);
  } else {
    extracted = await extractPdfBillingData(buffer, originalName, tenant);
  }

  const docRole =
    expectedKind === 'NF' || expectedKind === 'BOLETO'
      ? expectedKind
      : extracted.docRole === 'NF'
      ? 'NF'
      : 'BOLETO';

  const savedAsset = await persistBillingAsset({
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    buffer,
    mimeType: validated.mimeType,
    ext: validated.ext
  });

  const clientResolution = await findMatchingClient(tenant.id, extracted);
  const matched = clientResolution.matchedClient;

  // Quando o cliente já existe no cadastro, priorizamos os dados validados do cadastro
  // sobre os dados crus da Nota Fiscal / Boleto (nome, telefone, e-mail, documento, endereço).
  const prioritizedExtracted = matched
    ? {
        ...extracted,
        customerName: matched.tradeName || matched.legalName || extracted.customerName || '',
        customerDocument: matched.document
          ? formatCpfCnpjDigits(matched.document) || matched.document
          : extracted.customerDocument || '',
        customerPhone: matched.linkedContactPhone || matched.phone || extracted.customerPhone || '',
        customerEmail: matched.email || extracted.customerEmail || '',
        customerAddress: matched.address || extracted.customerAddress || ''
      }
    : extracted;

  const organizedFileName = sanitizeOrganizedFileName({
    kind: docRole,
    customerName: prioritizedExtracted.customerName,
    dueDate: prioritizedExtracted.dueDate,
    ext: validated.ext
  });

  return {
    fileUrl: savedAsset.fileUrl,
    fileName: organizedFileName,
    mimeType: validated.mimeType,
    ext: validated.ext,
    docRole,
    extracted: prioritizedExtracted,
    matchedClient: matched,
    suggestedNewClient: clientResolution.suggestedNewClient
  };
}

async function listBillings(tenantId, filters = {}) {
  const { clientId, month, status, search, sort } = filters || {};
  const todayIso = getBrtNowParts().todayIso;

  const [rawDocs, clients] = await Promise.all([
    prisma.documentSubmission.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.client.findMany({
      where: { tenantId },
      select: {
        id: true,
        document: true,
        tradeName: true,
        legalName: true,
        phone: true,
        linkedContactPhone: true,
        email: true,
        avatarUrl: true
      }
    })
  ]);

  const clientsIndex = buildClientsIndex(clients);
  let items = rawDocs.map((d) => enrichBillingRecord(d, clientsIndex, todayIso));

  if (clientId) {
    const targetClient = clientsIndex.byId.get(String(clientId));
    const targetDocDigits = targetClient ? normalizeDigits(targetClient.document) : '';
    const targetPhoneDigits = targetClient
      ? normalizeDigits(targetClient.linkedContactPhone || targetClient.phone)
      : '';
    items = items.filter((it) => {
      if (it.clientId && it.clientId === String(clientId)) return true;
      if (targetDocDigits && normalizeDigits(it.customerDocument) === targetDocDigits) return true;
      if (targetPhoneDigits && normalizeDigits(it.customerPhone).endsWith(targetPhoneDigits.slice(-8))) {
        return true;
      }
      return false;
    });
  }

  if (month && month !== 'all') {
    items = items.filter((it) => {
      const refDate = it.dueDate || (it.createdAt ? new Date(it.createdAt).toISOString().slice(0, 10) : '');
      return refDate.startsWith(String(month));
    });
  }

  if (status && status !== 'ALL') {
    const upper = String(status).toUpperCase();
    items = items.filter((it) => it.effectiveStatus === upper);
  }

  if (search && String(search).trim()) {
    const q = normalizeText(search);
    const qDigits = normalizeDigits(search);
    items = items.filter((it) => {
      const haystack = normalizeText(
        `${it.customerName} ${it.title} ${it.customerEmail || ''} ${it.customerDocument || ''} ${it.dueDate || ''} ${it.amount ?? ''} ${it.nfFileName || ''} ${it.boletoFileName || ''}`
      );
      if (haystack.includes(q)) return true;
      if (qDigits.length >= 3) {
        const docDigits = normalizeDigits(it.customerDocument);
        const phoneDigits = normalizeDigits(it.customerPhone);
        if (docDigits.includes(qDigits) || phoneDigits.includes(qDigits)) return true;
      }
      return false;
    });
  }

  switch (String(sort || 'recent')) {
    case 'oldest':
      items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      break;
    case 'amount_asc':
      items.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
      break;
    case 'amount_desc':
      items.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
      break;
    case 'due_asc':
      items.sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')));
      break;
    case 'alpha_asc':
      items.sort((a, b) => String(a.customerName || '').localeCompare(String(b.customerName || ''), 'pt-BR'));
      break;
    case 'alpha_desc':
      items.sort((a, b) => String(b.customerName || '').localeCompare(String(a.customerName || ''), 'pt-BR'));
      break;
    case 'recent':
    default:
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      break;
  }

  return items;
}

async function syncLinkedSalesQuotesForBillings(tenantId, billingIds, nextBillingStatus) {
  const ids = (Array.isArray(billingIds) ? billingIds : [billingIds])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  if (ids.length === 0) return;

  const st = String(nextBillingStatus || '').toUpperCase();
  if (st === 'PAID' || st === 'REVIEWED') {
    const res = await prisma.salesQuote.updateMany({
      where: {
        tenantId,
        billingDocumentId: { in: ids },
        status: { not: 'FINALIZED' }
      },
      data: { status: 'FINALIZED' }
    });
    if (res.count > 0) {
      realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
    }
  } else if (['OPEN', 'PENDING', 'OVERDUE', 'PAYMENT_REPORTED'].includes(st)) {
    const res = await prisma.salesQuote.updateMany({
      where: {
        tenantId,
        billingDocumentId: { in: ids },
        status: 'FINALIZED'
      },
      data: { status: 'IN_PROGRESS' }
    });
    if (res.count > 0) {
      realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
    }
  }
}

async function createOrUpdateBilling(tenantId, data = {}) {
  const customerName = String(data.customerName || '').trim();
  if (!customerName) {
    throw new Error('Informe o nome do cliente.');
  }

  let validatedClientId = null;
  if (data.clientId) {
    const ownedClient = await prisma.client.findFirst({
      where: { id: String(data.clientId), tenantId },
      select: { id: true }
    });
    if (!ownedClient) {
      throw new Error('Cliente não encontrado ou sem permissão para este estabelecimento.');
    }
    validatedClientId = ownedClient.id;
  } else {
    const matchRes = await findMatchingClient(tenantId, {
      customerDocument: data.customerDocument,
      customerName,
      customerPhone: data.customerPhone
    });
    if (matchRes.matchedClient) {
      validatedClientId = matchRes.matchedClient.id;
    }
  }

  const dueDate = normalizeIsoDate(data.dueDate) || (data.dueDate ? String(data.dueDate).trim() : null);
  const amount = parseMoneyValue(data.amount);
  const nfFileUrl = data.nfFileUrl ? String(data.nfFileUrl).trim() : null;
  const boletoFileUrl = data.boletoFileUrl ? String(data.boletoFileUrl).trim() : null;
  const nfMimeType = nfFileUrl
    ? data.nfMimeType || (nfFileUrl.toLowerCase().endsWith('.xml') ? 'application/xml' : 'application/pdf')
    : null;
  const boletoMimeType = boletoFileUrl
    ? data.boletoMimeType || 'application/pdf'
    : null;

  const nfExt = nfFileUrl ? resolveAttachmentExt(nfFileUrl, nfMimeType, 'pdf') : 'pdf';
  const boletoExt = boletoFileUrl ? resolveAttachmentExt(boletoFileUrl, boletoMimeType, 'pdf') : 'pdf';

  const nfFileName = nfFileUrl
    ? sanitizeOrganizedFileName({ kind: 'NF', customerName, dueDate, ext: nfExt })
    : null;
  const boletoFileName = boletoFileUrl
    ? sanitizeOrganizedFileName({ kind: 'BOLETO', customerName, dueDate, ext: boletoExt })
    : null;

  const resolvedDocType =
    nfFileUrl && boletoFileUrl
      ? 'NF_BOLETO'
      : nfFileUrl
      ? 'NF'
      : boletoFileUrl
      ? 'BOLETO'
      : String(data.docType || 'BOLETO').trim() || 'BOLETO';

  const rawStatus = String(data.status || 'OPEN').toUpperCase();
  const safeStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'OPEN';

  const payload = {
    clientId: validatedClientId,
    title: String(data.title || (resolvedDocType === 'NF' ? 'Nota Fiscal' : 'Cobrança')).trim().slice(0, 160),
    docType: resolvedDocType,
    customerName: customerName.slice(0, 160),
    customerPhone: normalizePhoneBr(data.customerPhone || '') || String(data.customerPhone || '').trim() || '',
    customerEmail: data.customerEmail ? String(data.customerEmail).trim().toLowerCase() : null,
    customerDocument: data.customerDocument ? formatCpfCnpjDigits(data.customerDocument) || String(data.customerDocument).trim() : null,
    amount,
    dueDate,
    fileUrl: boletoFileUrl || nfFileUrl || (data.fileUrl ? String(data.fileUrl).trim() : null),
    nfFileUrl,
    nfFileName,
    nfMimeType,
    boletoFileUrl,
    boletoFileName,
    boletoMimeType,
    aiSummary: data.aiSummary ? String(data.aiSummary).trim() : null,
    notes: data.notes ? String(data.notes).trim() : null,
    status: safeStatus,
    paused: Boolean(data.paused)
  };

  let saved;
  if (data.id) {
    const owned = await prisma.documentSubmission.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Cobrança não encontrada ou sem permissão para este estabelecimento.');
    }
    saved = await prisma.documentSubmission.update({
      where: { id: owned.id },
      data: payload
    });
  } else {
    saved = await prisma.documentSubmission.create({
      data: {
        tenantId,
        ...payload
      }
    });
  }

  await syncLinkedSalesQuotesForBillings(tenantId, saved.id, saved.status);
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
  return enrichBillingRecord(saved);
}

async function patchBilling(tenantId, documentId, patch = {}) {
  const owned = await prisma.documentSubmission.findFirst({
    where: { id: String(documentId), tenantId }
  });
  if (!owned) {
    throw new Error('Cobrança não encontrada ou sem permissão para este estabelecimento.');
  }

  const updateData = {};
  if (patch.status !== undefined) {
    const s = String(patch.status).toUpperCase();
    if (!VALID_STATUSES.has(s)) {
      throw new Error('Status de cobrança inválido.');
    }
    updateData.status = s;
  }
  if (patch.paused !== undefined) {
    updateData.paused = Boolean(patch.paused);
  }
  if (patch.notes !== undefined) {
    updateData.notes = patch.notes ? String(patch.notes).trim() : null;
  }

  const updated = await prisma.documentSubmission.update({
    where: { id: owned.id },
    data: updateData
  });
  if (updateData.status !== undefined) {
    await syncLinkedSalesQuotesForBillings(tenantId, updated.id, updated.status);
  }
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
  return enrichBillingRecord(updated);
}

async function bulkBillingAction(tenantId, { ids = [], action, status, paused }) {
  const cleanIds = Array.isArray(ids) ? ids.map((id) => String(id).trim()).filter(Boolean) : [];
  if (cleanIds.length === 0) {
    throw new Error('Selecione ao menos uma cobrança.');
  }

  const act = String(action || '').toLowerCase();
  if (act === 'delete') {
    const res = await prisma.documentSubmission.deleteMany({
      where: { tenantId, id: { in: cleanIds } }
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    return { affected: res.count, action: 'delete' };
  }

  if (act === 'pause' || act === 'resume') {
    const res = await prisma.documentSubmission.updateMany({
      where: { tenantId, id: { in: cleanIds } },
      data: { paused: act === 'pause' }
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    return { affected: res.count, action: act };
  }

  if (act === 'status') {
    const nextStatus = String(status || '').toUpperCase();
    if (!VALID_STATUSES.has(nextStatus)) {
      throw new Error('Status inválido para atualização em lote.');
    }
    const res = await prisma.documentSubmission.updateMany({
      where: { tenantId, id: { in: cleanIds } },
      data: { status: nextStatus }
    });
    await syncLinkedSalesQuotesForBillings(tenantId, cleanIds, nextStatus);
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    return { affected: res.count, action: 'status', status: nextStatus };
  }

  if (paused !== undefined) {
    const res = await prisma.documentSubmission.updateMany({
      where: { tenantId, id: { in: cleanIds } },
      data: { paused: Boolean(paused) }
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    return { affected: res.count, action: Boolean(paused) ? 'pause' : 'resume' };
  }

  throw new Error('Ação em lote inválida.');
}

async function deleteBilling(tenantId, documentId) {
  const res = await prisma.documentSubmission.deleteMany({
    where: { id: String(documentId), tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
  return res;
}

function getBrtGreeting(now = new Date()) {
  const { hour } = getBrtNowParts(now);
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function isPdfAsset(url, mimeType) {
  if (!url) return false;
  const mime = String(mimeType || '').toLowerCase();
  const cleanUrl = String(url || '').toLowerCase().split('?')[0];
  return mime.includes('pdf') || cleanUrl.endsWith('.pdf');
}

function buildBillingClosingBubble() {
  return (
    'Caso você já tenha realizado o pagamento, pode desconsiderar esta mensagem.\n' +
    'Se precisar de alguma coisa ou tiver qualquer dúvida, é só responder por aqui.'
  );
}

/**
 * Envia anexos PDF separados no WhatsApp, com legenda específica por tipo de documento.
 */
async function sendPdfAttachmentsWithCaptions({
  tenantId,
  phone,
  attachments = [],
  instanceName = null,
  overrideCfg = null,
  transportOverride = null,
  delayMs = 800
}) {
  const sentFiles = [];
  for (const att of attachments) {
    const asset = await readBillingAssetBuffer(att.url, tenantId);
    if (!asset?.buffer) continue;
    const dataUri = `data:application/pdf;base64,${asset.buffer.toString('base64')}`;
    const caption = att.caption || (att.kind === 'NF' ? 'Segue *Nota Fiscal* ☝️' : 'Segue *Boleto* ☝️');

    if (transportOverride?.sendDocument) {
      await transportOverride.sendDocument({
        tenantId,
        phone,
        kind: att.kind,
        fileName: att.fileName,
        caption,
        mimeType: 'application/pdf',
        buffer: asset.buffer,
        dataUri
      });
      sentFiles.push(att.fileName);
    } else if (instanceName) {
      await evolutionClient.sendMediaMessage(
        instanceName,
        phone,
        dataUri,
        caption,
        'document',
        overrideCfg,
        {
          isBase64: true,
          mimetype: 'application/pdf',
          fileName: att.fileName,
          delay: delayMs
        }
      );
      sentFiles.push(att.fileName);
    }
  }
  return sentFiles;
}

/**
 * Monta os balões separados de aviso informativo e humanizado (nunca acusatório):
 * 1) Saudação por horário BRT ("Bom dia, Nome! Tudo bem?")
 * 2) Aviso de valor e vencimento
 * [etapa intermediária externa: envio separado da NF e/ou Boleto quando existir]
 * 3) Encerramento cordial ("Caso já tenha realizado o pagamento...")
 */
function buildInformativeDueMessages(
  doc,
  { now = new Date(), todayIso = getBrtNowParts(now).todayIso } = {}
) {
  const firstName = String(doc.customerName || 'cliente').trim().split(/\s+/)[0] || 'cliente';
  const greeting = getBrtGreeting(now);
  const dueDisplay = formatDateDisplayBr(doc.dueDate);
  const amountDisplay =
    doc.amount !== null && doc.amount !== undefined
      ? `no valor de *${formatMoneyBr(doc.amount)}*`
      : '';

  let datePhrase = 'registrado em seu nome';
  if (doc.dueDate === todayIso) {
    datePhrase = `que vence *hoje (${dueDisplay})*`;
  } else if (doc.dueDate && doc.dueDate < todayIso) {
    datePhrase = `com vencimento em *${dueDisplay}*`;
  } else if (doc.dueDate) {
    datePhrase = `que vence em *${dueDisplay}*`;
  }

  const greetingBubble = `${greeting}, ${firstName}! Tudo bem?`;
  const infoRaw = amountDisplay
    ? `Passando apenas para avisar que tens um valor em aberto ${amountDisplay} ${datePhrase}.`
    : `Passando apenas para avisar que tens uma cobrança em aberto ${datePhrase}.`;
  const infoBubble = humanizeWhatsAppReply(infoRaw);
  const closingBubble = humanizeWhatsAppReply(buildBillingClosingBubble());

  return {
    greetingBubble,
    infoBubble,
    closingBubble,
    bubbles: [greetingBubble, infoBubble, closingBubble]
  };
}

function buildInformativeDueMessage(doc, opts = {}) {
  return buildInformativeDueMessages(doc, opts).bubbles.join('\n\n');
}

/**
 * Dispara o aviso de vencimento/cobrança via WhatsApp em balões separados:
 * 1) Saudação + 2) Aviso de valor/vencimento + 3) NF PDF ("Segue *Nota Fiscal* ☝️") / Boleto PDF ("Segue *Boleto* ☝️") em mensagens separadas (se houver) + 4) Mensagem final.
 */
async function dispatchBillingReminder(
  tenant,
  documentId,
  { isAutomatic = false, transportOverride = null, now = new Date() } = {}
) {
  const docRaw = await prisma.documentSubmission.findFirst({
    where: { id: String(documentId), tenantId: tenant.id }
  });
  if (!docRaw) {
    throw new Error('Cobrança não encontrada ou sem permissão para este estabelecimento.');
  }

  const enriched = enrichBillingRecord(docRaw);
  let targetPhone = normalizePhoneBr(enriched.customerPhone);

  if (!targetPhone && enriched.clientId) {
    const linkedClient = await prisma.client.findFirst({
      where: { id: enriched.clientId, tenantId: tenant.id },
      select: { linkedContactPhone: true, phone: true }
    });
    if (linkedClient) {
      targetPhone = normalizePhoneBr(linkedClient.linkedContactPhone || linkedClient.phone);
    }
  }

  if (!targetPhone || targetPhone.length < 10) {
    throw new Error('Esta cobrança não possui telefone WhatsApp cadastrado para envio.');
  }

  let session = null;
  let overrideCfg = null;
  if (!transportOverride) {
    session = await prisma.tenantWhatsAppSession.findFirst({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'asc' }
    });
    if (!session || session.status !== 'CONNECTED') {
      throw new Error('WhatsApp não está conectado. Sincronize na aba WhatsApp antes de enviar.');
    }
    overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
  }

  const { greetingBubble, infoBubble, closingBubble, bubbles } = buildInformativeDueMessages(enriched, { now });
  const messageText = bubbles.join('\n\n');
  const syncPrefs = whatsappSyncService.getSyncSettings(tenant)?.preferences || {};
  const typingDelayMs = syncPrefs.typingIndicator === false ? 2000 : 2000;

  const sentWaIds = [];
  let firstWaKey = null;

  const sendBubble = async (text, delay = typingDelayMs) => {
    if (transportOverride?.sendText) {
      await transportOverride.sendText({
        tenantId: tenant.id,
        phone: targetPhone,
        text,
        delayMs: delay
      });
    } else {
      const sentRes = await evolutionClient.sendTextMessage(
        session.instanceName,
        targetPhone,
        text,
        null,
        overrideCfg,
        delay > 0 ? { delay, presence: 'composing' } : {}
      );
      if (sentRes?.key && !firstWaKey) firstWaKey = sentRes.key;
      const ids = evolutionClient.extractWaMessageIds ? evolutionClient.extractWaMessageIds(sentRes) : [];
      for (const id of ids) {
        if (!sentWaIds.includes(id)) sentWaIds.push(id);
      }
    }
  };

  // Balão 1: Saudação (com ~2s "digitando...")
  await sendBubble(greetingBubble, typingDelayMs);
  if (!transportOverride && antiBanService.sleep) {
    await antiBanService.sleep(450);
  }

  // Balão 2: Valor + vencimento (com ~2s "digitando...")
  await sendBubble(infoBubble, typingDelayMs);

  // Etapa intermediária (opcional): NF e/ou Boleto em mensagens separadas com legendas próprias
  const pdfCandidates = [];
  if (isPdfAsset(enriched.nfFileUrl, enriched.nfMimeType)) {
    pdfCandidates.push({
      kind: 'NF',
      url: enriched.nfFileUrl,
      fileName: enriched.nfFileName,
      caption: 'Segue *Nota Fiscal* ☝️'
    });
  }
  if (isPdfAsset(enriched.boletoFileUrl, enriched.boletoMimeType)) {
    pdfCandidates.push({
      kind: 'BOLETO',
      url: enriched.boletoFileUrl,
      fileName: enriched.boletoFileName,
      caption: 'Segue *Boleto* ☝️'
    });
  }

  const attachmentsSent = await sendPdfAttachmentsWithCaptions({
    tenantId: tenant.id,
    phone: targetPhone,
    attachments: pdfCandidates,
    instanceName: session?.instanceName,
    overrideCfg,
    transportOverride,
    delayMs: 900
  });

  if (!transportOverride && antiBanService.sleep) {
    await antiBanService.sleep(550);
  }

  // Balão final: Caso já tenha pago
  await sendBubble(closingBubble, typingDelayMs);

  // Registra no histórico de conversas do WhatsApp
  const attachmentSummary = attachmentsSent.length > 0 ? `\n\n📎 Anexos enviados: ${attachmentsSent.join(', ')}` : '';
  const sentMeta = attachmentsSent.map((name) => {
    const matched = pdfCandidates.find((p) => p.fileName === name);
    return {
      name,
      docId: docRaw.id,
      kind: matched?.kind || 'PDF'
    };
  });
  await prisma.chatSession.upsert({
    where: {
      tenantId_customerPhone: {
        tenantId: tenant.id,
        customerPhone: targetPhone
      }
    },
    update: {
      customerName: enriched.customerName,
      lastInteraction: new Date()
    },
    create: {
      tenantId: tenant.id,
      customerPhone: targetPhone,
      customerName: enriched.customerName,
      state: 'IDLE'
    }
  });

  const msgMeta = {
    ...(sentMeta.length > 0 ? { attachments: sentMeta } : {}),
    ...(firstWaKey ? { waMessageKey: firstWaKey } : {}),
    ...(sentWaIds.length > 0 ? { waMessageIds: sentWaIds } : {})
  };
  await prisma.chatMessage.create({
    data: {
      tenantId: tenant.id,
      customerPhone: targetPhone,
      role: 'model',
      content: `${messageText}${attachmentSummary}`,
      ...(sentMeta.length > 0 ? { mediaType: 'document' } : {}),
      ...(Object.keys(msgMeta).length > 0 ? { metadata: JSON.stringify(msgMeta) } : {})
    }
  });

  const nowDate = new Date();
  await prisma.documentSubmission.update({
    where: { id: docRaw.id },
    data: {
      lastRemindedAt: nowDate,
      reminderCount: { increment: 1 },
      ...(isAutomatic ? { notifiedOnDueAt: nowDate } : {})
    }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'document' });
  realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { customerPhone: targetPhone });

  return {
    sentWhatsApp: true,
    phone: targetPhone,
    messageText,
    bubbles,
    attachmentsSent,
    emailStatus: 'manual_available',
    emailNote: 'Cobrança enviada no WhatsApp.'
  };
}

/**
 * Envia lembrete de cobrança por e-mail usando o template multi-tenant neutro NEO
 * e anexando automaticamente os PDFs de Nota Fiscal e/ou Boleto, quando presentes.
 */
async function sendBillingReminderEmail(tenant, documentId, { now = new Date() } = {}) {
  const docRaw = await prisma.documentSubmission.findFirst({
    where: { id: String(documentId), tenantId: tenant.id }
  });
  if (!docRaw) {
    throw new Error('Cobrança não encontrada ou sem permissão para este estabelecimento.');
  }

  const enriched = enrichBillingRecord(docRaw, null, getBrtNowParts(now).todayIso);
  let targetEmail = String(enriched.customerEmail || '').trim();

  if (!isValidEmail(targetEmail) && enriched.clientId) {
    const linkedClient = await prisma.client.findFirst({
      where: { id: enriched.clientId, tenantId: tenant.id },
      select: { email: true }
    });
    if (linkedClient?.email) {
      targetEmail = String(linkedClient.email).trim();
    }
  }

  if (!isValidEmail(targetEmail)) {
    throw new Error('Esta cobrança não possui um e-mail válido cadastrado para envio.');
  }

  if (!emailService.isEmailConfigured()) {
    throw new Error('Servidor de e-mail SMTP não configurado.');
  }

  const attachments = [];
  const candidates = [];
  if (isPdfAsset(enriched.nfFileUrl, enriched.nfMimeType)) {
    candidates.push({
      url: enriched.nfFileUrl,
      fileName: enriched.nfFileName || 'Nota_Fiscal.pdf',
      mimeType: enriched.nfMimeType || 'application/pdf'
    });
  }
  if (isPdfAsset(enriched.boletoFileUrl, enriched.boletoMimeType)) {
    candidates.push({
      url: enriched.boletoFileUrl,
      fileName: enriched.boletoFileName || 'Boleto.pdf',
      mimeType: enriched.boletoMimeType || 'application/pdf'
    });
  }

  for (const c of candidates) {
    const asset = await readBillingAssetBuffer(c.url, tenant.id).catch(() => null);
    if (asset?.buffer && asset.buffer.length > 0) {
      attachments.push({
        filename: c.fileName,
        content: asset.buffer,
        contentType: asset.mimeType || c.mimeType || 'application/pdf'
      });
    }
  }

  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const companyEmail = await resolveTenantContactEmail(tenant);
  const publicLogoUrl = resolveTenantPublicLogoUrl(tenant);
  const companyPhones =
    Array.isArray(storeInfo.contactPhones) && storeInfo.contactPhones.length > 0
      ? storeInfo.contactPhones
      : storeInfo.phone
      ? [storeInfo.phone]
      : [];

  const eff = String(enriched.effectiveStatus || enriched.status || '').toUpperCase();
  const badgeText =
    eff === 'OVERDUE'
      ? 'COBRANÇA EM ATRASO'
      : eff === 'PENDING' || eff === 'DUE_SOON'
      ? 'COBRANÇA VENCENDO'
      : 'COBRANÇA';
  const title = eff === 'OVERDUE' ? 'Lembrete de cobrança em aberto' : 'Lembrete de cobrança';
  const dueDateBr =
    enriched.dueDate && /^\d{4}-\d{2}-\d{2}/.test(enriched.dueDate)
      ? enriched.dueDate.replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$3/$2/$1')
      : '';
  const amountStr =
    Number.isFinite(Number(enriched.amount)) && Number(enriched.amount) > 0
      ? formatMoneyBr(enriched.amount)
      : 'Sob consulta';

  const attachmentNames = attachments.map((a) => a.filename);
  const introText =
    attachmentNames.length > 0
      ? `Enviamos este lembrete referente à cobrança com a ${tenant.name}. Os documentos em PDF seguem anexados abaixo.\n\nCaso você já tenha efetuado o pagamento, pode desconsiderar este aviso.`
      : `Enviamos este lembrete referente à cobrança com a ${tenant.name}.\n\nCaso você já tenha efetuado o pagamento, pode desconsiderar este aviso.`;

  const summaryRows = [
    { label: 'Descrição', value: enriched.title || 'Cobrança' },
    ...(dueDateBr ? [{ label: 'Vencimento', value: dueDateBr }] : []),
    { label: 'Status', value: statusLabelPt(eff) },
    { label: 'Valor', value: amountStr, highlight: true }
  ];

  const runtimeEmailCfg = emailService.getRuntimeConfig();
  const { html, text } = renderTenantEmailTemplate({
    tenant,
    customerName: enriched.customerName,
    badgeText,
    title,
    introText,
    summaryRows,
    attachmentLabel: attachmentNames.join(', '),
    companyEmail,
    companyPhones,
    companyAddress: storeInfo.address || '',
    logoUrl: publicLogoUrl,
    senderEmail: runtimeEmailCfg.senderAddress
  });

  await emailService.sendEmail({
    to: targetEmail,
    fromName: tenant.name,
    replyTo: companyEmail,
    subject: `Lembrete de cobrança — ${tenant.name}`,
    html,
    text,
    attachments
  });

  await prisma.documentSubmission.update({
    where: { id: docRaw.id },
    data: {
      lastRemindedAt: new Date(),
      reminderCount: { increment: 1 }
    }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'document' });

  return {
    sentEmail: true,
    email: targetEmail,
    attachmentsSent: attachmentNames
  };
}

/**
 * Executa a checagem automática de cobranças com vencimento no dia atual às 09:00 BRT (horário de Brasília).
 */
async function runDueDateCheck({ now = new Date(), transportOverride = null, forceIgnoreHour = false } = {}) {
  const { todayIso, hour } = getBrtNowParts(now);

  // Só dispara automaticamente a partir das 09:00 no horário de Brasília
  if (!forceIgnoreHour && hour < 9) {
    return { checked: 0, dispatched: 0, skippedBeforeHour: true, todayIso, hour };
  }

  const candidates = await prisma.documentSubmission.findMany({
    where: {
      dueDate: todayIso,
      paused: false,
      notifiedOnDueAt: null,
      status: { notIn: ['PAID', 'PAYMENT_REPORTED', 'DRAFT', 'ARCHIVED', 'REVIEWED'] }
    },
    include: {
      tenant: true
    }
  });

  let dispatched = 0;
  let queued = 0;
  let errors = 0;
  const results = [];

  for (const doc of candidates) {
    const tenant = doc.tenant;
    if (!tenant || !tenant.active) continue;
    let enabledModules = [];
    try {
      enabledModules = typeof tenant.enabledModules === 'string'
        ? JSON.parse(tenant.enabledModules)
        : tenant.enabledModules || [];
    } catch {
      enabledModules = [];
    }
    if (!enabledModules.includes('documents')) continue;

    // Em testes com transportOverride, executa diretamente para validação determinística rápida.
    if (transportOverride) {
      try {
        const res = await dispatchBillingReminder(tenant, doc.id, {
          isAutomatic: true,
          transportOverride,
          now
        });
        dispatched += 1;
        results.push({ id: doc.id, ok: true, ...res });
      } catch (err) {
        errors += 1;
        logger.debug({ err: err?.message, documentId: doc.id, tenantId: tenant.id }, 'Aviso automático de cobrança não enviado');
        results.push({ id: doc.id, ok: false, error: err?.message });
      }
      continue;
    }

    // Em produção, enfileira na fila anti-spam compartilhada com espaçamento humanizado (25s–55s)
    const enqueueRes = await outboundQueueService.enqueue(tenant, {
      jobKey: `billing:${doc.id}`,
      category: 'billing',
      isAutomatic: !forceIgnoreHour,
      run: () =>
        dispatchBillingReminder(tenant, doc.id, {
          isAutomatic: true,
          now
        })
    });
    if (enqueueRes.queued) {
      queued += 1;
    }
    results.push({ id: doc.id, ok: Boolean(enqueueRes.queued || enqueueRes.deduplicated), ...enqueueRes });
  }

  return {
    checked: candidates.length,
    dispatched,
    queued,
    errors,
    todayIso,
    hour,
    results
  };
}

let dueDateSchedulerTimer = null;

function startDueDateScheduler() {
  if (dueDateSchedulerTimer) return dueDateSchedulerTimer;
  dueDateSchedulerTimer = setInterval(() => {
    runDueDateCheck().catch((err) => {
      logger.warn({ err: err?.message }, 'Erro no agendador automático de cobranças');
    });
  }, 15 * 60 * 1000);
  if (dueDateSchedulerTimer.unref) dueDateSchedulerTimer.unref();

  // Primeira checagem suave 20s após o boot
  setTimeout(() => {
    runDueDateCheck().catch(() => {});
  }, 20000).unref?.();

  logger.info('Agendador de avisos de cobrança no vencimento (09:00 BRT) iniciado.');
  return dueDateSchedulerTimer;
}

async function downloadSingleFile(tenantId, documentId, kind) {
  const doc = await prisma.documentSubmission.findFirst({
    where: { id: String(documentId), tenantId }
  });
  if (!doc) {
    throw new Error('Cobrança não encontrada ou sem permissão.');
  }
  const enriched = enrichBillingRecord(doc);
  const k = String(kind || '').toLowerCase();
  const url = k === 'nf' ? enriched.nfFileUrl : enriched.boletoFileUrl;
  const fileName = k === 'nf' ? enriched.nfFileName : enriched.boletoFileName;
  if (!url) {
    throw new Error(k === 'nf' ? 'Esta cobrança não possui Nota Fiscal anexada.' : 'Esta cobrança não possui Boleto anexado.');
  }
  const asset = await readBillingAssetBuffer(url, tenantId);
  if (!asset?.buffer) {
    throw new Error('Arquivo não encontrado no armazenamento.');
  }
  return {
    buffer: asset.buffer,
    mimeType: asset.mimeType,
    fileName
  };
}

async function buildDownloadZip(tenantId, { ids = [], kind = 'both' } = {}) {
  const cleanIds = Array.isArray(ids) ? ids.map((id) => String(id).trim()).filter(Boolean) : [];
  if (cleanIds.length === 0) {
    throw new Error('Selecione ao menos uma cobrança para baixar.');
  }

  const docs = await prisma.documentSubmission.findMany({
    where: { tenantId, id: { in: cleanIds } }
  });
  if (docs.length === 0) {
    throw new Error('Nenhuma cobrança encontrada para este estabelecimento.');
  }

  const wantKind = String(kind || 'both').toLowerCase();
  const entries = [];

  for (const raw of docs) {
    const doc = enrichBillingRecord(raw);
    if ((wantKind === 'nf' || wantKind === 'both') && doc.nfFileUrl) {
      const asset = await readBillingAssetBuffer(doc.nfFileUrl, tenantId);
      if (asset?.buffer) {
        entries.push({ name: doc.nfFileName, data: asset.buffer });
      }
    }
    if ((wantKind === 'boleto' || wantKind === 'both') && doc.boletoFileUrl) {
      const asset = await readBillingAssetBuffer(doc.boletoFileUrl, tenantId);
      if (asset?.buffer) {
        entries.push({ name: doc.boletoFileName, data: asset.buffer });
      }
    }
  }

  if (entries.length === 0) {
    throw new Error('Nenhuma das cobranças selecionadas possui os arquivos solicitados.');
  }

  const singleDoc = docs.length === 1 ? enrichBillingRecord(docs[0]) : null;
  const zipName = singleDoc
    ? `Documentos - ${singleDoc.customerName.slice(0, 40)}.zip`
    : wantKind === 'nf'
    ? 'Notas Fiscais Selecionadas.zip'
    : wantKind === 'boleto'
    ? 'Boletos Selecionados.zip'
    : 'Cobrancas Selecionadas.zip';

  return {
    buffer: createZipBuffer(entries),
    fileName: zipName.replace(/[\\/:*?"<>|]/g, '-'),
    includedCount: entries.length
  };
}

/**
 * Gera relatório PDF moderno NEO com a lista de cobranças filtradas.
 */
async function exportBillingsPdf(tenant, { ids = null, monthLabel = 'Todos os meses', statusLabel = 'Todos' } = {}) {
  let items = await listBillings(tenant.id, {});
  if (Array.isArray(ids) && ids.length > 0) {
    const idSet = new Set(ids.map(String));
    items = items.filter((it) => idSet.has(it.id));
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      info: {
        Title: `Relatório de Cobranças - ${tenant.name}`,
        Author: 'NEO Platform'
      }
    });

    const hasRegularFont = fs.existsSync(FONT_REGULAR);
    const hasBoldFont = fs.existsSync(FONT_BOLD);
    if (hasRegularFont) doc.registerFont('NeoRegular', FONT_REGULAR);
    if (hasBoldFont) doc.registerFont('NeoBold', FONT_BOLD);
    const fRegular = hasRegularFont ? 'NeoRegular' : 'Helvetica';
    const fBold = hasBoldFont ? 'NeoBold' : 'Helvetica-Bold';

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => {
      resolve({
        buffer: Buffer.concat(chunks),
        fileName: `Relatorio de Cobrancas - ${String(tenant.name || 'NEO').replace(/[\\/:*?"<>|]/g, '')}.pdf`
      });
    });
    doc.on('error', reject);

    // Cabeçalho Carbono + faixa NEO Volt
    doc.rect(0, 0, doc.page.width, 84).fill('#0A0A0B');
    doc.rect(0, 0, 8, 84).fill('#D4FF00');
    doc.fillColor('#D4FF00').font(fBold).fontSize(10).text('NEO · GESTÃO DE COBRANÇAS', 36, 22);
    doc.fillColor('#F6F6F4').font(fBold).fontSize(18).text(tenant.name || 'Relatório Financeiro', 36, 38);
    doc
      .fillColor('#A1A1AA')
      .font(fRegular)
      .fontSize(9.5)
      .text(`Período: ${monthLabel}  ·  Status: ${statusLabel}  ·  Registros: ${items.length}`, 36, 63);

    // Resumo KPI
    let sumTotal = 0;
    let sumPaid = 0;
    let sumOpenOrPending = 0;
    let sumOverdue = 0;
    for (const it of items) {
      const val = Number(it.amount) || 0;
      sumTotal += val;
      if (it.effectiveStatus === 'PAID') sumPaid += val;
      else if (it.effectiveStatus === 'OVERDUE') sumOverdue += val;
      else if (it.effectiveStatus !== 'DRAFT' && it.effectiveStatus !== 'ARCHIVED') sumOpenOrPending += val;
    }

    const kpiY = 102;
    const kpiW = (doc.page.width - 72 - 24) / 4;
    const kpis = [
      { label: 'TOTAL LISTADO', value: formatMoneyBr(sumTotal), accent: '#0A0A0B' },
      { label: 'PAGOS', value: formatMoneyBr(sumPaid), accent: '#15803D' },
      { label: 'EM ABERTO / VENC.', value: formatMoneyBr(sumOpenOrPending), accent: '#B45309' },
      { label: 'ATRASADOS', value: formatMoneyBr(sumOverdue), accent: '#B91C1C' }
    ];

    kpis.forEach((k, idx) => {
      const x = 36 + idx * (kpiW + 8);
      doc.roundedRect(x, kpiY, kpiW, 48, 8).fill('#F6F6F4').stroke('#E4E4E7');
      doc.fillColor('#71717A').font(fBold).fontSize(7.5).text(k.label, x + 10, kpiY + 9, { width: kpiW - 20 });
      doc.fillColor(k.accent).font(fBold).fontSize(12).text(k.value, x + 10, kpiY + 23, { width: kpiW - 20 });
    });

    // Cabeçalho da Tabela
    let y = 168;
    const colX = {
      valor: 36,
      status: 112,
      venc: 204,
      cliente: 274,
      contato: 422
    };

    const drawTableHeader = (topY) => {
      doc.roundedRect(36, topY, doc.page.width - 72, 24, 6).fill('#EFEFED');
      doc.fillColor('#52525B').font(fBold).fontSize(8.5);
      doc.text('VALOR', colX.valor + 6, topY + 7);
      doc.text('STATUS', colX.status, topY + 7);
      doc.text('VENCIMENTO', colX.venc, topY + 7);
      doc.text('CLIENTE', colX.cliente, topY + 7);
      doc.text('CONTATO', colX.contato, topY + 7);
      return topY + 30;
    };

    y = drawTableHeader(y);

    if (items.length === 0) {
      doc.fillColor('#71717A').font(fRegular).fontSize(10).text('Nenhuma cobrança encontrada para os filtros selecionados.', 36, y + 12);
    } else {
      items.forEach((it, idx) => {
        if (y > doc.page.height - 72) {
          doc.addPage();
          y = drawTableHeader(36);
        }
        if (idx % 2 === 1) {
          doc.rect(36, y - 3, doc.page.width - 72, 26).fill('#FAFAFA');
        }
        const stLabel = statusLabelPt(it.effectiveStatus);
        const contactLine = [it.customerPhone, it.customerEmail].filter(Boolean).join(' · ') || '-';
        const pausedTag = it.paused ? ' (Pausado)' : '';

        doc.fillColor('#0A0A0B').font(fBold).fontSize(8.5).text(formatMoneyBr(it.amount), colX.valor + 6, y + 2, { width: 70 });
        doc.fillColor('#27272A').font(fRegular).fontSize(8.5).text(stLabel, colX.status, y + 2, { width: 86 });
        doc.fillColor('#27272A').font(fRegular).fontSize(8.5).text(`${formatDateDisplayBr(it.dueDate)}${pausedTag}`, colX.venc, y + 2, { width: 66 });
        doc.fillColor('#0A0A0B').font(fBold).fontSize(8.5).text(String(it.customerName || '-'), colX.cliente, y + 2, { width: 142, ellipsis: true });
        doc.fillColor('#52525B').font(fRegular).fontSize(8).text(contactLine, colX.contato, y + 2, { width: 138, ellipsis: true });

        doc.moveTo(36, y + 23).lineTo(doc.page.width - 36, y + 23).lineWidth(0.5).strokeColor('#E4E4E7').stroke();
        y += 28;
      });
    }

    doc.end();
  });
}

function phoneVariantsBr(raw) {
  const digits = normalizeDigits(raw);
  if (!digits) return [];
  const set = new Set([digits]);
  const addLocal = (local) => {
    if (local.length === 10) {
      const with9 = `${local.slice(0, 2)}9${local.slice(2)}`;
      set.add(local);
      set.add(`55${local}`);
      set.add(with9);
      set.add(`55${with9}`);
    } else if (local.length === 11 && local[2] === '9') {
      const no9 = `${local.slice(0, 2)}${local.slice(3)}`;
      set.add(local);
      set.add(`55${local}`);
      set.add(no9);
      set.add(`55${no9}`);
    } else {
      set.add(local);
      set.add(`55${local}`);
    }
  };
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    addLocal(digits.slice(2));
  } else if (digits.length === 10 || digits.length === 11) {
    addLocal(digits);
  }
  return Array.from(set);
}

function isOpenBillingInquiryIntent(text) {
  const norm = normalizeText(text);
  if (!norm || norm.length < 4) return false;

  // Perguntas explicativas sobre o conteúdo de uma cobrança já recebida devem ir para a IA com ferramentas completas
  const isExplanatoryDetailQuestion =
    /\b(referente|do que se trata|sobre o que|sobre oq|qual servico|quais servicos|detalhe|detalhes|equipe|responsavel|observacao|observacoes|orcamento)\b/.test(
      norm
    );
  if (isExplanatoryDetailQuestion) return false;

  const isReceiptUpload =
    /\b(segue|enviei|mandei|ta ai|tá aí|acabei de pagar|ja paguei|já paguei|fiz o pix|comprovante)\b/.test(
      norm
    );
  const asksRemaining =
    /\b(tem mais algum|ainda tenho|ficou algo|esta quitado|tudo pago|outra cobranca|outro boleto)\b/.test(
      norm
    );
  if (isReceiptUpload && !asksRemaining) return false;

  const directPhrases = [
    /\b(em aberto|a dever|devendo|algo pendente|alguma pendencia|pendencias financeiras)\b/,
    /\b(tudo pago|tudo quitado|esta quitado|ja esta quitado|nada em aberto)\b/,
    /\b(segunda via|2a via|2ª via)\s*(?:do|de)?\s*(?:boleto|fatura|conta|nota|cobranca)?\b/,
    /\b(manda|mandar|envia|enviar|me passa|passa|preciso|quero)\s+(?:a|o|os|as)?\s*(?:2a via|segunda via)?\s*(?:do|da|de)?\s*(?:meu|minha|meus)?\s*(?:boleto|boletos|nota|nota fiscal|nf|fatura|cobranca)\b/,
    /\b(algum|alguma|tem|tenho|existe|consta|ha)\s+(?:boleto|cobranca|fatura|parcela|nota|conta|debito|divida)\b/,
    /\b(quanto\s+(?:eu\s+)?(?:devo|estou devendo|ta em aberto|falta pagar))\b/,
    /\b(meu|meus)\s+(?:boleto|boletos|debito|debitos|fatura|faturas|pagamentos?\s+em\s+aberto)\b/
  ];

  return directPhrases.some((re) => re.test(norm));
}

function extractCpfOrCnpjFromText(text, { allowLooseDigits = false } = {}) {
  const raw = String(text || '');
  const formattedCnpj = raw.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
  if (formattedCnpj) return normalizeDigits(formattedCnpj[1]);

  const formattedCpf = raw.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
  if (formattedCpf) return normalizeDigits(formattedCpf[1]);

  // Evita confundir números de telefone com +55 com CPF/CNPJ fora do contexto
  const cleaned = raw.replace(/\+55[\d\s()-]{8,}/g, ' ').trim();
  const tokenMatches = cleaned.match(/\b[\d.\-\/]{11,20}\b/g) || [];
  for (const tok of tokenMatches) {
    const d = normalizeDigits(tok);
    if (d.length === 14) return d;
    if (d.length === 11) {
      // Se parecer celular (ex: DD9xxxxxxxx) e não estiver aguardando CPF/CNPJ nem tiver palavra CPF, ignora
      const looksLikeMobile = /^[1-9]{2}9\d{8}$/.test(d);
      const mentionsDocKeyword = /\b(cpf|cnpj|documento)\b/i.test(raw);
      if (allowLooseDigits || mentionsDocKeyword || !looksLikeMobile) {
        return d;
      }
    }
  }
  return null;
}

/**
 * Filtra apenas cobranças RECENTES que ainda estão realmente EM ABERTO
 * (não envia cobranças antigas já pagas nem parcelas antigas históricas > 45 dias / > 35 dias futuros).
 */
function isRecentOpenBilling(doc, todayIso = getBrtNowParts().todayIso) {
  const rawStatus = String(doc?.status || 'PENDING').toUpperCase();
  if (['PAID', 'PAYMENT_REPORTED', 'DRAFT', 'ARCHIVED', 'REVIEWED'].includes(rawStatus)) {
    return false;
  }

  const refIso =
    doc?.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.dueDate)
      ? doc.dueDate
      : doc?.createdAt
      ? new Date(doc.createdAt).toISOString().slice(0, 10)
      : todayIso;

  const todayMs = new Date(`${todayIso}T12:00:00Z`).getTime();
  const refMs = new Date(`${refIso}T12:00:00Z`).getTime();
  if (!Number.isFinite(todayMs) || !Number.isFinite(refMs)) return true;

  const diffDays = Math.round((refMs - todayMs) / 86400000);
  // Janela recente: de 45 dias atrás até 35 dias à frente
  return diffDays >= -45 && diffDays <= 35;
}

/**
 * Localiza cobranças recentes em aberto para um cliente no WhatsApp:
 * - Se `documentDigits` (CPF/CNPJ) foi informado, busca por CPF/CNPJ no cadastro e nas cobranças.
 * - Caso contrário, tenta identificar primeiro pelo telefone e pelo nome salvo/público do contato.
 */
async function findRecentOpenBillingsForCustomer(
  tenantId,
  { customerPhone = '', pushName = '', documentDigits = null } = {}
) {
  const todayIso = getBrtNowParts().todayIso;
  const phoneVariants = phoneVariantsBr(customerPhone);

  const [clients, allDocs, waContact] = await Promise.all([
    prisma.client.findMany({
      where: { tenantId },
      select: {
        id: true,
        document: true,
        tradeName: true,
        legalName: true,
        representativeName: true,
        phone: true,
        linkedContactPhone: true,
        email: true
      }
    }),
    prisma.documentSubmission.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' }
    }),
    phoneVariants.length > 0
      ? prisma.whatsAppContact.findFirst({
          where: { tenantId, phone: { in: phoneVariants } },
          select: { id: true, name: true, pushName: true, phone: true }
        })
      : Promise.resolve(null)
  ]);

  let matchedClient = null;
  let matchedDocs = [];
  let identified = false;

  if (documentDigits) {
    matchedClient = clients.find((c) => normalizeDigits(c.document) === documentDigits) || null;
    matchedDocs = allDocs.filter((d) => {
      if (matchedClient && d.clientId && d.clientId === matchedClient.id) return true;
      return normalizeDigits(d.customerDocument) === documentDigits;
    });
    identified = Boolean(matchedClient || matchedDocs.length > 0);
  } else {
    // Tenta identificar pelo contato (telefone OU nome salvo na agenda / pushName)
    const candidateNames = Array.from(
      new Set(
        [waContact?.name, waContact?.pushName, pushName]
          .map((n) => normalizeText(n))
          .filter((n) => n.length >= 4)
      )
    );

    if (phoneVariants.length > 0) {
      const phoneSet = new Set(phoneVariants);
      matchedClient =
        clients.find((c) => {
          const p1 = normalizeDigits(c.linkedContactPhone);
          const p2 = normalizeDigits(c.phone);
          return (p1 && phoneSet.has(p1)) || (p2 && phoneSet.has(p2));
        }) || null;
    }

    if (!matchedClient && candidateNames.length > 0) {
      matchedClient =
        clients.find((c) => {
          const tn = normalizeText(c.tradeName);
          const ln = normalizeText(c.legalName);
          const rn = normalizeText(c.representativeName);
          return candidateNames.some(
            (cn) =>
              (tn && (tn === cn || tn.includes(cn) || cn.includes(tn))) ||
              (ln && (ln === cn || ln.includes(cn) || cn.includes(ln))) ||
              (rn && rn === cn)
          );
        }) || null;
    }

    const phoneSet = new Set(phoneVariants);
    matchedDocs = allDocs.filter((d) => {
      if (matchedClient && d.clientId && d.clientId === matchedClient.id) return true;
      if (matchedClient) {
        const cDoc = normalizeDigits(matchedClient.document);
        if (cDoc && normalizeDigits(d.customerDocument) === cDoc) return true;
      }
      const dPhone = normalizeDigits(d.customerPhone);
      if (dPhone && phoneSet.has(dPhone)) return true;
      const dName = normalizeText(d.customerName);
      if (dName && candidateNames.some((cn) => dName === cn || (cn.length >= 6 && dName.includes(cn)))) {
        return true;
      }
      return false;
    });

    identified = Boolean(matchedClient || matchedDocs.length > 0);
  }

  const openBillings = matchedDocs
    .filter((d) => isRecentOpenBilling(d, todayIso))
    .map((d) => enrichBillingRecord(d, null, todayIso))
    .sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')))
    .slice(0, 15);

  const clientDisplayName =
    matchedClient?.tradeName ||
    matchedDocs[0]?.customerName ||
    waContact?.name ||
    waContact?.pushName ||
    pushName ||
    '';

  return {
    identified,
    clientName: clientDisplayName,
    openBillings
  };
}

/**
 * Intercepta mensagens no WhatsApp onde o cliente pergunta se há algo em aberto / a dever / boleto pendente.
 * 1) Identifica primeiro pelo contato (telefone / nome salvo / pushName).
 * 2) Se não identificar, pede o CPF/CNPJ ao cliente (gravando estado na sessão por 15 min).
 * 3) Ao consultar, envia apenas cobranças recentes ainda em aberto (+ PDFs se houver) ou informa que está tudo quitado.
 */
async function tryHandleCustomerBillingInquiry({
  tenant,
  customerPhone,
  pushName = '',
  text = '',
  session = null,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null,
  transportOverride = null
}) {
  let enabledModules = [];
  if (Array.isArray(tenant?.parsedModules)) {
    enabledModules = tenant.parsedModules;
  } else if (typeof tenant?.enabledModules === 'string') {
    try {
      enabledModules = JSON.parse(tenant.enabledModules);
    } catch {
      enabledModules = [];
    }
  }
  if (!enabledModules.includes('documents')) {
    return { handled: false };
  }

  const rawText = String(text || '').trim();
  if (!rawText) return { handled: false };

  let stateDataObj = {};
  if (session?.stateData) {
    try {
      stateDataObj = typeof session.stateData === 'string' ? JSON.parse(session.stateData) : { ...session.stateData };
    } catch {
      stateDataObj = {};
    }
  }
  const awaitingState = stateDataObj.billingInquiryAwaitingDoc || null;
  const isAwaitingDoc = Boolean(awaitingState && Number(awaitingState.expiresAt || 0) > Date.now());

  const docDigits = extractCpfOrCnpjFromText(rawText, { allowLooseDigits: isAwaitingDoc });
  const hasBillingIntent = isOpenBillingInquiryIntent(rawText);

  if (isAwaitingDoc && !docDigits && !hasBillingIntent) {
    if (/^\s*(cancela|deixa|esquece|nao precisa|não precisa|obrigad[oa])\b/i.test(rawText)) {
      delete stateDataObj.billingInquiryAwaitingDoc;
      await prisma.chatSession
        .updateMany({
          where: { tenantId: tenant.id, customerPhone },
          data: { stateData: JSON.stringify(stateDataObj) }
        })
        .catch(() => {});
      const cancelReply = 'Combinado! Se precisar consultar depois, é só me chamar.';
      await sendCustomerBillingReply({
        tenant,
        customerPhone,
        text: cancelReply,
        attachments: [],
        instanceName,
        lastMessageKey,
        syncPrefs,
        overrideCfg,
        typingSession,
        transportOverride
      });
      return { handled: true, outcome: 'cancelled', text: cancelReply };
    }

    // Mudou de assunto -> limpa espera e deixa IA normal responder
    delete stateDataObj.billingInquiryAwaitingDoc;
    await prisma.chatSession
      .updateMany({
        where: { tenantId: tenant.id, customerPhone },
        data: { stateData: JSON.stringify(stateDataObj) }
      })
      .catch(() => {});
    return { handled: false };
  }

  if (!hasBillingIntent && !(isAwaitingDoc && docDigits)) {
    return { handled: false };
  }

  const lookup = await findRecentOpenBillingsForCustomer(tenant.id, {
    customerPhone,
    pushName,
    documentDigits: docDigits
  });

  if (!lookup.identified) {
    stateDataObj.billingInquiryAwaitingDoc = {
      askedAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000
    };
    await prisma.chatSession
      .updateMany({
        where: { tenantId: tenant.id, customerPhone },
        data: { stateData: JSON.stringify(stateDataObj) }
      })
      .catch(() => {});

    const askReply = humanizeWhatsAppReply(
      'Claro! Para eu verificar se há alguma cobrança em aberto por aqui, pode me informar seu *CPF ou CNPJ*?'
    );
    await sendCustomerBillingReply({
      tenant,
      customerPhone,
      text: askReply,
      attachments: [],
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession,
      transportOverride
    });
    return { handled: true, outcome: 'asked_document', text: askReply };
  }

  if (stateDataObj.billingInquiryAwaitingDoc) {
    delete stateDataObj.billingInquiryAwaitingDoc;
    await prisma.chatSession
      .updateMany({
        where: { tenantId: tenant.id, customerPhone },
        data: { stateData: JSON.stringify(stateDataObj) }
      })
      .catch(() => {});
  }

  const firstName = String(lookup.clientName || '').trim().split(/\s+/)[0];
  const greetingPart = firstName ? `, ${firstName}` : '';

  if (lookup.openBillings.length === 0) {
    const allPaidReply = humanizeWhatsAppReply(
      `Verifiquei por aqui${greetingPart} e está *tudo quitado*! Não consta nenhuma cobrança recente em aberto no momento. Se precisar de alguma segunda via ou tiver qualquer dúvida, é só chamar.`
    );
    await sendCustomerBillingReply({
      tenant,
      customerPhone,
      text: allPaidReply,
      attachments: [],
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession,
      transportOverride
    });
    return { handled: true, outcome: 'all_paid', text: allPaidReply, openBillings: [] };
  }

  const todayIso = getBrtNowParts().todayIso;
  const lines = lookup.openBillings.map((b, i) => {
    const dueDisp = formatDateDisplayBr(b.dueDate);
    const valDisp = b.amount !== null && b.amount !== undefined ? ` — *${formatMoneyBr(b.amount)}*` : '';
    const statusTxt = statusLabelPt(b.effectiveStatus || b.status);
    const dueLabel =
      b.dueDate === todayIso
        ? `vence *hoje (${dueDisp})*`
        : b.dueDate && b.dueDate < todayIso
        ? `com vencimento em *${dueDisp}*`
        : `vence em *${dueDisp}*`;
    const prefix = lookup.openBillings.length > 1 ? `${i + 1}. ` : '';
    return `${prefix}*${b.title}*${valDisp} — Status: *${statusTxt}* (${dueLabel})`;
  });

  const totalOpenAmount = lookup.openBillings.reduce((acc, b) => {
    const num = Number(b.amount);
    return Number.isFinite(num) && num > 0 ? acc + num : acc;
  }, 0);

  const attachments = [];
  for (const b of lookup.openBillings) {
    if (isPdfAsset(b.nfFileUrl, b.nfMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'NF',
        url: b.nfFileUrl,
        fileName: b.nfFileName,
        caption: 'Segue *Nota Fiscal* ☝️'
      });
    }
    if (isPdfAsset(b.boletoFileUrl, b.boletoMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'BOLETO',
        url: b.boletoFileUrl,
        fileName: b.boletoFileName,
        caption: 'Segue *Boleto* ☝️'
      });
    }
    if (attachments.length >= 6) break;
  }

  const intro =
    lookup.openBillings.length === 1
      ? `Olá${greetingPart}! Encontrei esta cobrança recente em aberto:`
      : `Olá${greetingPart}! Encontrei estas ${lookup.openBillings.length} cobranças recentes em aberto:`;
  const totalLine =
    lookup.openBillings.length > 1 && totalOpenAmount > 0
      ? `\n\nTotal em aberto: *${formatMoneyBr(totalOpenAmount)}*`
      : '';
  const mainText = humanizeWhatsAppReply(`${intro}\n\n${lines.join('\n')}${totalLine}`);
  const closingText = humanizeWhatsAppReply(buildBillingClosingBubble());
  const replyText = `${mainText}\n\n${closingText}`;

  const sentFiles = await sendCustomerBillingReply({
    tenant,
    customerPhone,
    text: mainText,
    closingText,
    attachments,
    instanceName,
    lastMessageKey,
    syncPrefs,
    overrideCfg,
    typingSession,
    transportOverride
  });

  return {
    handled: true,
    outcome: 'found_open',
    text: replyText,
    openBillings: lookup.openBillings,
    attachmentsSent: sentFiles
  };
}

async function sendCustomerBillingReply({
  tenant,
  customerPhone,
  text,
  closingText = null,
  attachments = [],
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null,
  transportOverride = null
}) {
  const typingOn = true; // Padrão global NEO: sempre exibir "digitando..."
  const typingDelayMs = 2000;

  const sendTextBubble = async (msgText, includeQuoted = false, handledBySession = false) => {
    if (transportOverride?.sendText) {
      await transportOverride.sendText({
        tenantId: tenant.id,
        phone: customerPhone,
        text: msgText,
        delayMs: typingDelayMs
      });
    } else if (instanceName) {
      const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
        ? lastMessageKey.remoteJid
        : customerPhone;
      await evolutionClient.sendTextMessage(
        instanceName,
        targetJid,
        msgText,
        includeQuoted && lastMessageKey?.id ? lastMessageKey : null,
        overrideCfg,
        handledBySession
          ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
          : typingDelayMs > 0
          ? { delay: typingDelayMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
          : {}
      );
    }
  };

  let firstBubbleHandled = false;
  if (!transportOverride && instanceName && typingOn && typingSession) {
    await typingSession.finishBeforeFirstBubble(2000);
    firstBubbleHandled = true;
  }

  await sendTextBubble(text, true, firstBubbleHandled);

  const sentFiles = await sendPdfAttachmentsWithCaptions({
    tenantId: tenant.id,
    phone: customerPhone,
    attachments: attachments.slice(0, 4),
    instanceName,
    overrideCfg,
    transportOverride,
    delayMs: 800
  });

  if (closingText) {
    if (!transportOverride && antiBanService.sleep) {
      await antiBanService.sleep(450);
    }
    await sendTextBubble(closingText, false, false);
  }

  const fullText = closingText ? `${text}\n\n${closingText}` : text;
  const attSummary = sentFiles.length > 0 ? `\n\n📎 Anexos enviados: ${sentFiles.join(', ')}` : '';
  const sentMeta = sentFiles.map((name) => {
    const matched = attachments.find((a) => a.fileName === name);
    return {
      name,
      ...(matched?.docId ? { docId: matched.docId } : {}),
      kind: matched?.kind || 'PDF'
    };
  });
  await prisma.chatMessage
    .create({
      data: {
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: `${fullText}${attSummary}`,
        ...(sentMeta.length > 0
          ? {
              mediaType: 'document',
              metadata: JSON.stringify({ attachments: sentMeta })
            }
          : {})
      }
    })
    .catch(() => {});

  realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { customerPhone });
  return sentFiles;
}

function phonesMatchLastDigitsBilling(a, b) {
  const da = normalizeDigits(a);
  const db = normalizeDigits(b);
  if (!da || !db || da.length < 8 || db.length < 8) return false;
  return da === db || da.slice(-9) === db.slice(-9) || da.slice(-8) === db.slice(-8);
}

function parseJsonSafeBilling(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function formatQuoteAddressBilling(q) {
  if (!q) return '';
  const streetPart = [q.addressStreet, q.addressNumber].filter(Boolean).join(', ');
  const cityState = [q.addressCity, q.addressState].filter(Boolean).join(' - ');
  return [
    streetPart,
    q.addressDistrict,
    cityState,
    q.addressCep ? `CEP ${q.addressCep}` : ''
  ]
    .filter((p) => String(p || '').trim() !== '')
    .join(', ');
}

function extractQuoteCodeFromBillingText(doc) {
  const text = `${doc?.title || ''}\n${doc?.notes || ''}`;
  const m = text.match(/(?:or[çc]amento|venda)\s*#?([A-Z0-9]{3,10})\b/i);
  return m ? m[1].toUpperCase() : '';
}

const QUOTE_STATUS_LABELS_PT = {
  IN_PROGRESS: 'Em andamento',
  FINALIZED: 'Finalizado',
  DRAFT: 'Rascunho'
};

const PAYMENT_METHOD_LABELS_PT = {
  TO_DEFINE: 'A definir',
  CASH: 'Dinheiro',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de Crédito',
  DEBIT_CARD: 'Cartão de Débito',
  BOLETO: 'Boleto'
};

async function attachLinkedQuotesToBillings(tenantId, billings = [], salesConfig = null) {
  if (!tenantId || !Array.isArray(billings) || billings.length === 0) return billings;

  const billingIds = billings.map((b) => b.id).filter(Boolean);
  const extractedCodes = Array.from(
    new Set(billings.map((b) => extractQuoteCodeFromBillingText(b)).filter(Boolean))
  );

  const orClauses = [];
  if (billingIds.length > 0) orClauses.push({ billingDocumentId: { in: billingIds } });
  if (extractedCodes.length > 0) {
    orClauses.push({ code: { in: extractedCodes } });
    orClauses.push({ code: { in: extractedCodes.map((c) => `#${c}`) } });
  }
  if (orClauses.length === 0) return billings.map((b) => ({ ...b, linkedQuote: null }));

  const quotes = await prisma.salesQuote.findMany({
    where: { tenantId, OR: orClauses }
  });
  if (quotes.length === 0) return billings.map((b) => ({ ...b, linkedQuote: null }));

  const profIds = Array.from(new Set(quotes.map((q) => q.professionalId).filter(Boolean)));
  const profs =
    profIds.length > 0
      ? await prisma.professional.findMany({
          where: { tenantId, id: { in: profIds } },
          select: { id: true, name: true }
        })
      : [];
  const profMap = new Map(profs.map((p) => [p.id, p.name]));
  const customFieldDefs = Array.isArray(salesConfig?.customFields) ? salesConfig.customFields : [];

  const serializeLinked = (q) => {
    const services = (Array.isArray(parseJsonSafeBilling(q.selectedServices, []))
      ? parseJsonSafeBilling(q.selectedServices, [])
      : []
    )
      .map((s) => {
        if (!s) return null;
        if (typeof s === 'string') return { name: s, price: null };
        const name = String(s.name || '').trim();
        if (!name) return null;
        const p = Number(s.price);
        return { name, price: Number.isFinite(p) && p > 0 ? p : null };
      })
      .filter(Boolean);

    const equipment = (Array.isArray(parseJsonSafeBilling(q.selectedEquipment, []))
      ? parseJsonSafeBilling(q.selectedEquipment, [])
      : []
    )
      .map((e) => (typeof e === 'string' ? e : String(e?.name || '').trim()))
      .filter(Boolean);

    const customObj = parseJsonSafeBilling(q.customFieldsData, {});
    const customFields =
      customObj && typeof customObj === 'object'
        ? Object.entries(customObj)
            .map(([k, v]) => {
              const valueStr = Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v ?? '').trim();
              if (!valueStr) return null;
              const def = customFieldDefs.find((f) => f && f.id === k);
              return { label: def?.label || k, value: valueStr };
            })
            .filter(Boolean)
        : [];

    const cleanCode = String(q.code || '').replace(/^#/, '').toUpperCase();
    const [y, m, d] = String(q.quoteDate || '').split('-');
    const quoteDateBr = d && m && y ? `${d}/${m}/${y}` : q.quoteDate || null;

    return {
      id: q.id,
      code: cleanCode,
      status: q.status,
      statusLabel: QUOTE_STATUS_LABELS_PT[q.status] || q.status,
      quoteDate: q.quoteDate || null,
      quoteDateBr,
      services,
      servicesSummary: services.map((s) => s.name).join(', ') || null,
      professionalName:
        String(q.professionalName || '').trim() ||
        (q.professionalId && profMap.get(q.professionalId)) ||
        null,
      equipment,
      linearMeters: Number(q.linearMeters) > 0 ? Number(q.linearMeters) : null,
      cubicMeters: Number(q.cubicMeters) > 0 ? Number(q.cubicMeters) : null,
      address: formatQuoteAddressBilling(q) || null,
      paymentMethod: q.paymentMethod || 'TO_DEFINE',
      paymentMethodLabel: PAYMENT_METHOD_LABELS_PT[q.paymentMethod] || q.paymentMethod || 'A definir',
      notes: q.notes ? String(q.notes).trim() : null,
      customFields
    };
  };

  return billings.map((b) => {
    const codeHint = extractQuoteCodeFromBillingText(b);
    const matched =
      quotes.find((q) => q.billingDocumentId && q.billingDocumentId === b.id) ||
      (codeHint
        ? quotes.find((q) => String(q.code || '').replace(/^#/, '').toUpperCase() === codeHint)
        : null) ||
      null;
    return {
      ...b,
      linkedQuote: matched ? serializeLinked(matched) : null
    };
  });
}

/**
 * Busca detalhada de TODAS as cobranças em aberto (sem corte de janela 35/45d) + histórico pago recente
 * para a IA responder com precisão completa e vincular automaticamente ao orçamento de origem.
 */
async function findCustomerBillingsDetailed(
  tenant,
  { customerPhone = '', pushName = '', documentDigits = null, includePaid = true, limit = 20 } = {}
) {
  const tenantId = tenant?.id;
  if (!tenantId) {
    return {
      identified: false,
      searchedDocument: documentDigits || null,
      clientName: '',
      openBillings: [],
      paidBillings: [],
      billings: []
    };
  }

  const todayIso = getBrtNowParts().todayIso;
  const phoneDigits = normalizeDigits(customerPhone);
  const phoneVariants = phoneVariantsBr(customerPhone);
  const phoneSet = new Set(phoneVariants);

  const [clients, allDocs, waContact] = await Promise.all([
    prisma.client.findMany({
      where: { tenantId },
      select: {
        id: true,
        document: true,
        tradeName: true,
        legalName: true,
        representativeName: true,
        phone: true,
        linkedContactPhone: true,
        email: true
      }
    }),
    prisma.documentSubmission.findMany({
      where: { tenantId },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }]
    }),
    phoneVariants.length > 0
      ? prisma.whatsAppContact.findFirst({
          where: { tenantId, phone: { in: phoneVariants } },
          select: { id: true, name: true, pushName: true, phone: true }
        })
      : Promise.resolve(null)
  ]);

  let matchedClient = null;
  let matchedDocs = [];
  let identified = false;

  if (documentDigits) {
    matchedClient = clients.find((c) => normalizeDigits(c.document) === documentDigits) || null;
    matchedDocs = allDocs.filter((d) => {
      if (matchedClient && d.clientId && d.clientId === matchedClient.id) return true;
      return normalizeDigits(d.customerDocument) === documentDigits;
    });
    identified = Boolean(matchedClient || matchedDocs.length > 0);
  } else {
    const candidateNames = Array.from(
      new Set(
        [waContact?.name, waContact?.pushName, pushName]
          .map((n) => normalizeText(n))
          .filter((n) => n.length >= 4)
      )
    );

    if (phoneDigits.length >= 8) {
      matchedClient =
        clients.find((c) => {
          const p1 = normalizeDigits(c.linkedContactPhone);
          const p2 = normalizeDigits(c.phone);
          return (
            (p1 && (phoneSet.has(p1) || phonesMatchLastDigitsBilling(p1, phoneDigits))) ||
            (p2 && (phoneSet.has(p2) || phonesMatchLastDigitsBilling(p2, phoneDigits)))
          );
        }) || null;
    }

    if (!matchedClient && candidateNames.length > 0) {
      matchedClient =
        clients.find((c) => {
          const tn = normalizeText(c.tradeName);
          const ln = normalizeText(c.legalName);
          const rn = normalizeText(c.representativeName);
          return candidateNames.some(
            (cn) =>
              (tn && (tn === cn || tn.includes(cn) || cn.includes(tn))) ||
              (ln && (ln === cn || ln.includes(cn) || cn.includes(ln))) ||
              (rn && rn === cn)
          );
        }) || null;
    }

    matchedDocs = allDocs.filter((d) => {
      if (matchedClient && d.clientId && d.clientId === matchedClient.id) return true;
      if (matchedClient) {
        const cDoc = normalizeDigits(matchedClient.document);
        if (cDoc && normalizeDigits(d.customerDocument) === cDoc) return true;
      }
      const dPhone = normalizeDigits(d.customerPhone);
      if (dPhone && (phoneSet.has(dPhone) || phonesMatchLastDigitsBilling(dPhone, phoneDigits))) {
        return true;
      }
      const dName = normalizeText(d.customerName);
      if (dName && candidateNames.some((cn) => dName === cn || (cn.length >= 6 && dName.includes(cn)))) {
        return true;
      }
      return false;
    });

    identified = Boolean(matchedClient || matchedDocs.length > 0);
  }

  const enrichedAll = matchedDocs
    .filter((d) => !['DRAFT', 'ARCHIVED'].includes(String(d.status || '').toUpperCase()))
    .map((d) => enrichBillingRecord(d, null, todayIso));

  const openRaw = enrichedAll
    .filter((d) => !['PAID', 'REVIEWED'].includes(String(d.effectiveStatus || d.status || '').toUpperCase()))
    .sort((a, b) => String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31')))
    .slice(0, limit);

  const paidRaw = includePaid
    ? enrichedAll
        .filter((d) => ['PAID', 'REVIEWED'].includes(String(d.effectiveStatus || d.status || '').toUpperCase()))
        .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
        .slice(0, 5)
    : [];

  const salesConfig = tenant?.parsedSettings?.salesQuoteConfig || null;
  const combinedWithQuotes = await attachLinkedQuotesToBillings(tenantId, [...openRaw, ...paidRaw], salesConfig);
  const openBillings = combinedWithQuotes.slice(0, openRaw.length);
  const paidBillings = combinedWithQuotes.slice(openRaw.length);

  const clientDisplayName =
    matchedClient?.tradeName ||
    matchedClient?.legalName ||
    matchedDocs[0]?.customerName ||
    waContact?.name ||
    waContact?.pushName ||
    pushName ||
    '';

  return {
    identified,
    searchedDocument: documentDigits || null,
    clientName: clientDisplayName,
    openBillings,
    paidBillings,
    billings: [...openBillings, ...paidBillings]
  };
}

/**
 * Monta resumo detalhado das cobranças deste cliente (em aberto + pagas recentes + orçamento vinculado)
 * para o contexto da IA, sem jamais afirmar "TUDO QUITADO" quando existe qualquer pendência aberta.
 */
async function buildCustomerBillingContext(tenant, customerPhone, pushName = '') {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('documents')) return '';

  const lookup = await findCustomerBillingsDetailed(tenant, {
    customerPhone,
    pushName,
    includePaid: true,
    limit: 6
  });

  if (!lookup.identified) {
    return [
      '=== MÓDULO DE COBRANÇAS / BOLETOS (ATIVO) ===',
      'Se o cliente perguntar sobre boleto, cobrança em aberto, fatura ou nota fiscal, peça educadamente o CPF ou CNPJ para localizar o cadastro.'
    ].join('\n');
  }

  const todayIso = getBrtNowParts().todayIso;
  const formatBillingLine = (b) => {
    const dueDisp = formatDateDisplayBr(b.dueDate);
    const valDisp = b.amount !== null && b.amount !== undefined ? formatMoneyBr(b.amount) : 'valor a confirmar';
    const eff = String(b.effectiveStatus || b.status || '').toUpperCase();
    const statusTxt =
      eff === 'PAID'
        ? 'pago'
        : eff === 'PAYMENT_REPORTED'
        ? 'informou pagamento'
        : b.dueDate === todayIso
        ? 'vence hoje'
        : b.dueDate && b.dueDate < todayIso
        ? 'vencido'
        : 'a vencer';
    const hasFiles = [
      isPdfAsset(b.nfFileUrl, b.nfMimeType) ? 'NF PDF' : null,
      isPdfAsset(b.boletoFileUrl, b.boletoMimeType) ? 'Boleto PDF' : null
    ]
      .filter(Boolean)
      .join(' + ');

    const extras = [];
    if (b.notes) extras.push(`Obs.: ${String(b.notes).replace(/\s+/g, ' ').trim()}`);
    if (b.aiSummary) extras.push(`Resumo: ${String(b.aiSummary).replace(/\s+/g, ' ').trim()}`);
    if (b.linkedQuote) {
      const lq = b.linkedQuote;
      const qParts = [`Orçamento vinculado #${lq.code}`];
      if (lq.servicesSummary) qParts.push(`Serviços: ${lq.servicesSummary}`);
      if (lq.professionalName) qParts.push(`Equipe/Resp.: ${lq.professionalName}`);
      if (lq.equipment?.length) qParts.push(`Equip.: ${lq.equipment.join(', ')}`);
      if (lq.address) qParts.push(`End.: ${lq.address}`);
      if (lq.notes) qParts.push(`Obs. orç.: ${lq.notes.replace(/\s+/g, ' ')}`);
      extras.push(qParts.join(' | '));
    }
    return `- [ID: ${b.id}] ${b.title} | Valor: ${valDisp} | Vencimento: ${dueDisp} (${statusTxt})${hasFiles ? ` | Anexos disponíveis: ${hasFiles}` : ' | Sem PDF NF/Boleto anexado'}${extras.length ? ` | ${extras.join(' | ')}` : ''}`;
  };

  if (lookup.openBillings.length === 0) {
    const paidLines = lookup.paidBillings.slice(0, 3).map(formatBillingLine);
    return [
      `=== COBRANÇAS DESTE CLIENTE (${lookup.clientName || 'Cliente'}) ===`,
      'Status financeiro atual: TUDO QUITADO (nenhuma cobrança em aberto no momento).',
      ...(paidLines.length > 0 ? ['Últimas cobranças pagas:', ...paidLines] : []),
      'Se o cliente perguntar sobre cobranças/boletos, informe que está tudo quitado (e use o histórico pago acima se perguntar de alguma cobrança específica).'
    ].join('\n');
  }

  const openLines = lookup.openBillings.map(formatBillingLine);
  const paidLines = lookup.paidBillings.slice(0, 2).map(formatBillingLine);

  return [
    `=== COBRANÇAS EM ABERTO DESTE CLIENTE (${lookup.clientName || 'Cliente'}) ===`,
    ...openLines,
    ...(paidLines.length > 0 ? ['Cobranças pagas recentemente (para referência caso pergunte):', ...paidLines] : []),
    'Se o cliente perguntar do que se refere uma cobrança, qual serviço, equipe/responsável, endereço ou observações, responda diretamente com os dados exatos acima (ou chame `consultar_cobrancas_e_orcamentos`).',
    'Se o cliente quiser o boleto/NF ou segunda via, chame `enviar_documentos_cobranca` (se não houver PDF de NF/Boleto e houver orçamento vinculado, chame `enviar_orcamento_pdf`).'
  ].join('\n');
}

/**
 * Envia anexos PDF (NF/Boleto) ou e-mail de cobrança pertencente EXCLUSIVAMENTE a este cliente e tenant.
 */
async function sendOwnedBillingAttachmentsForCustomer(
  tenant,
  customerPhone,
  { billingId = '', query = '', amount = null, cpfCnpj = '', channel = 'whatsapp', pushName = '', instanceName = null, overrideCfg = null } = {}
) {
  if (Array.isArray(tenant?.parsedModules) && !tenant.parsedModules.includes('documents')) {
    return { sent: false, reason: 'module_disabled' };
  }
  const rawDocDigits = normalizeDigits(cpfCnpj);
  const documentDigits = rawDocDigits.length === 11 || rawDocDigits.length === 14 ? rawDocDigits : null;

  const lookup = await findCustomerBillingsDetailed(tenant, {
    customerPhone,
    pushName,
    documentDigits,
    includePaid: true,
    limit: 20
  });
  if (!lookup.identified || lookup.billings.length === 0) {
    return { sent: false, reason: 'not_found' };
  }

  const parsedAmount =
    amount !== null && amount !== undefined && amount !== ''
      ? Number(String(amount).replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'))
      : null;
  const hasAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const normQuery = normalizeText(query || '');

  let targets = [];
  if (billingId) {
    const found = lookup.billings.find((b) => b.id === String(billingId).trim());
    if (!found) return { sent: false, reason: 'not_found_or_unauthorized' };
    targets = [found];
  } else if (normQuery) {
    targets = lookup.billings.filter((b) => {
      const hay = normalizeText(`${b.title || ''} ${b.notes || ''} ${b.linkedQuote?.code || ''} ${b.linkedQuote?.servicesSummary || ''}`);
      return hay.includes(normQuery);
    });
  } else if (hasAmount) {
    targets = lookup.billings.filter((b) => {
      const ba = Number(b.amount);
      return Number.isFinite(ba) && Math.abs(ba - parsedAmount) <= 0.05;
    });
    if (targets.length > 1) {
      const openOnly = targets.filter((b) => !['PAID', 'REVIEWED'].includes(String(b.effectiveStatus || b.status).toUpperCase()));
      if (openOnly.length > 0) targets = openOnly;
    }
  } else {
    targets = lookup.openBillings.length > 0 ? lookup.openBillings : [lookup.billings[0]];
  }

  if (targets.length === 0) {
    return { sent: false, reason: 'not_found' };
  }

  const normalizedChannel = String(channel || 'whatsapp').trim().toLowerCase();
  if (normalizedChannel === 'email') {
    const primary = targets[0];
    try {
      const emailRes = await sendBillingReminderEmail(tenant, primary.id);
      return {
        sent: Boolean(emailRes?.sentEmail),
        channel: 'email',
        email: emailRes?.email || '',
        billingId: primary.id,
        attachmentsSent: emailRes?.attachmentsSent || []
      };
    } catch (err) {
      return {
        sent: false,
        channel: 'email',
        reason: 'email_failed',
        error: err.message,
        billingId: primary.id,
        linkedQuoteId: primary.linkedQuote?.id || null,
        linkedQuoteCode: primary.linkedQuote?.code || null
      };
    }
  }

  const attachments = [];
  for (const b of targets) {
    if (isPdfAsset(b.nfFileUrl, b.nfMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'NF',
        url: b.nfFileUrl,
        fileName: b.nfFileName,
        caption: 'Segue *Nota Fiscal* ☝️'
      });
    }
    if (isPdfAsset(b.boletoFileUrl, b.boletoMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'BOLETO',
        url: b.boletoFileUrl,
        fileName: b.boletoFileName,
        caption: 'Segue *Boleto* ☝️'
      });
    }
    if (attachments.length >= 4) break;
  }

  if (attachments.length === 0) {
    const first = targets[0];
    return {
      sent: false,
      reason: 'no_billing_pdfs',
      billingId: first.id,
      title: first.title,
      linkedQuoteId: first.linkedQuote?.id || null,
      linkedQuoteCode: first.linkedQuote?.code || null
    };
  }

  let sentFiles = [];
  if (instanceName) {
    const override = overrideCfg || whatsappSyncService.getOverrideCfg(tenant);
    sentFiles = await sendPdfAttachmentsWithCaptions({
      tenantId: tenant.id,
      phone: customerPhone,
      attachments,
      instanceName,
      overrideCfg: override,
      delayMs: 900
    });

    if (sentFiles.length > 0) {
      const sentMeta = sentFiles.map((name) => {
        const matched = attachments.find((a) => a.fileName === name);
        return { name, docId: matched?.docId || null, kind: matched?.kind || 'PDF' };
      });
      await prisma.chatMessage
        .create({
          data: {
            tenantId: tenant.id,
            customerPhone,
            role: 'model',
            content: `📎 Documentos enviados: ${sentFiles.join(', ')}`,
            mediaType: 'document',
            metadata: JSON.stringify({ attachments: sentMeta })
          }
        })
        .catch(() => {});
      realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { customerPhone });
    }
  } else {
    sentFiles = attachments.map((a) => a.fileName);
  }

  return {
    sent: Boolean(instanceName) ? sentFiles.length > 0 : true,
    prepared: true,
    channel: 'whatsapp',
    billingIds: targets.map((t) => t.id),
    sentFiles
  };
}

/**
 * Dispara os PDFs (NF/Boleto) das cobranças em aberto deste cliente quando a IA emitir [SEND_BILLING_FILES].
 */
async function sendOpenBillingAttachmentsForCustomer(
  tenant,
  customerPhone,
  { pushName = '', instanceName = null, overrideCfg = null } = {}
) {
  if (Array.isArray(tenant?.parsedModules) && !tenant.parsedModules.includes('documents')) {
    return { sentFiles: [] };
  }
  const lookup = await findRecentOpenBillingsForCustomer(tenant.id, {
    customerPhone,
    pushName
  });
  if (!lookup.identified || lookup.openBillings.length === 0) {
    return { sentFiles: [] };
  }

  const attachments = [];
  for (const b of lookup.openBillings) {
    if (isPdfAsset(b.nfFileUrl, b.nfMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'NF',
        url: b.nfFileUrl,
        fileName: b.nfFileName,
        caption: 'Segue *Nota Fiscal* ☝️'
      });
    }
    if (isPdfAsset(b.boletoFileUrl, b.boletoMimeType)) {
      attachments.push({
        docId: b.id,
        kind: 'BOLETO',
        url: b.boletoFileUrl,
        fileName: b.boletoFileName,
        caption: 'Segue *Boleto* ☝️'
      });
    }
  }

  if (attachments.length === 0 || !instanceName) {
    return { sentFiles: [] };
  }

  const sentFiles = await sendPdfAttachmentsWithCaptions({
    tenantId: tenant.id,
    phone: customerPhone,
    attachments,
    instanceName,
    overrideCfg,
    delayMs: 850
  });

  if (sentFiles.length > 0) {
    const sentMeta = sentFiles.map((name) => {
      const matched = attachments.find((a) => a.fileName === name);
      return {
        name,
        ...(matched?.docId ? { docId: matched.docId } : {}),
        kind: matched?.kind || 'PDF'
      };
    });
    await prisma.chatMessage
      .create({
        data: {
          tenantId: tenant.id,
          customerPhone,
          role: 'model',
          content: `📎 Anexos enviados: ${sentFiles.join(', ')}`,
          mediaType: 'document',
          metadata: JSON.stringify({ attachments: sentMeta })
        }
      })
      .catch(() => {});
    realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { customerPhone });
  }

  return { sentFiles };
}

/**
 * Concilia automaticamente comprovante PIX/boleto enviado pelo cliente no WhatsApp:
 * - Se existir cobrança recente em aberto para este cliente (por valor aproximado ou cobrança única),
 *   atualiza o status para PAYMENT_REPORTED e gera alerta no Sino.
 * - Caso contrário, cria um novo registro DocumentSubmission com o resumo e anexo.
 */
async function reconcileCustomerPaymentReceipt(
  tenantId,
  customerPhone,
  { docExtract, customerName = '', mediaUrl = null, fallbackSummary = '' } = {}
) {
  if (!tenantId || !docExtract) return null;

  const docType = String(docExtract.docType || 'COMPROVANTE').toUpperCase();
  const isPaymentReceipt = ['PIX', 'COMPROVANTE', 'RECIBO'].includes(docType);
  const extractedAmount =
    docExtract.amount !== undefined && docExtract.amount !== null && Number.isFinite(Number(docExtract.amount))
      ? Number(docExtract.amount)
      : null;
  const summaryText = String(docExtract.summary || fallbackSummary || '').trim().slice(0, 300);

  if (isPaymentReceipt) {
    const lookup = await findRecentOpenBillingsForCustomer(tenantId, {
      customerPhone,
      pushName: customerName
    }).catch(() => ({ identified: false, openBillings: [] }));

    if (lookup.identified && Array.isArray(lookup.openBillings) && lookup.openBillings.length > 0) {
      let target = null;
      if (extractedAmount !== null && extractedAmount > 0) {
        target =
          lookup.openBillings.find(
            (b) => b.amount !== null && b.amount !== undefined && Math.abs(Number(b.amount) - extractedAmount) <= 1.5
          ) || null;
      }
      if (!target && lookup.openBillings.length === 1) {
        target = lookup.openBillings[0];
      }

      if (target) {
        const noteAppend = `[WhatsApp] Comprovante ${docType} recebido${
          extractedAmount !== null ? ` (${formatMoneyBr(extractedAmount)})` : ''
        }${summaryText ? `: ${summaryText}` : ''}`;
        const updatedNotes = [target.notes, noteAppend].filter(Boolean).join('\n').slice(0, 1200);
        const updated = await prisma.documentSubmission.update({
          where: { id: target.id },
          data: {
            status: 'PAYMENT_REPORTED',
            aiSummary: summaryText || target.aiSummary || noteAppend,
            notes: updatedNotes,
            ...(mediaUrl && !target.fileUrl ? { fileUrl: mediaUrl } : {})
          }
        });

        await prisma.systemNotification
          .create({
            data: {
              title: `💸 Comprovante recebido: ${updated.customerName || customerName || customerPhone}`,
              message: `${updated.customerName || customerName || customerPhone} enviou comprovante para "${updated.title}"${
                extractedAmount !== null ? ` (${formatMoneyBr(extractedAmount)})` : ''
              }. Confira em Cobranças para dar baixa.`,
              category: 'ALERT',
              targetTenantId: tenantId,
              adminOnly: false,
              linkTab: 'documents',
              active: true
            }
          })
          .catch(() => {});

        realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'billing', id: updated.id });
        return { ...updated, reconciledExistingBilling: true };
      }
    }
  }

  const savedDoc = await prisma.documentSubmission.create({
    data: {
      tenantId,
      customerPhone,
      customerName: customerName || customerPhone,
      docType,
      title: docExtract.title || 'Documento recebido via WhatsApp',
      amount: extractedAmount,
      dueDate: docExtract.dueDate || null,
      fileUrl: mediaUrl || null,
      status: isPaymentReceipt ? 'PAYMENT_REPORTED' : 'PENDING',
      aiSummary: summaryText
    }
  });

  if (isPaymentReceipt) {
    await prisma.systemNotification
      .create({
        data: {
          title: `📎 Comprovante recebido: ${savedDoc.customerName}`,
          message: `${savedDoc.customerName} enviou ${savedDoc.title}${
            extractedAmount !== null ? ` (${formatMoneyBr(extractedAmount)})` : ''
          } via WhatsApp.`,
          category: 'INFO',
          targetTenantId: tenantId,
          adminOnly: false,
          linkTab: 'documents',
          active: true
        }
      })
      .catch(() => {});
  }

  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'billing', id: savedDoc.id });
  return { ...savedDoc, reconciledExistingBilling: false };
}

module.exports = {
  getBrtNowParts,
  computeEffectiveStatus,
  statusLabelPt,
  enrichBillingRecord,
  findMatchingClient,
  uploadAndExtractDocument,
  listBillings,
  createOrUpdateBilling,
  patchBilling,
  bulkBillingAction,
  deleteBilling,
  buildInformativeDueMessages,
  buildInformativeDueMessage,
  dispatchBillingReminder,
  sendBillingReminderEmail,
  runDueDateCheck,
  startDueDateScheduler,
  downloadSingleFile,
  buildDownloadZip,
  exportBillingsPdf,
  isOpenBillingInquiryIntent,
  extractCpfOrCnpjFromText,
  findRecentOpenBillingsForCustomer,
  findCustomerBillingsDetailed,
  buildCustomerBillingContext,
  sendOpenBillingAttachmentsForCustomer,
  sendOwnedBillingAttachmentsForCustomer,
  tryHandleCustomerBillingInquiry,
  reconcileCustomerPaymentReceipt
};
