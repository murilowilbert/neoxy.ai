/**
 * Suíte Automatizada de Testes — Módulo de Cobranças & Contatos (NEO)
 * Valida:
 *  1. Extração determinística de NF-e XML (CNPJ, nome, e-mail, telefone, valor, vencimento)
 *  2. Proteção Anti-XXE e Anti-XSS em XML + validação de magic bytes em PDF
 *  3. Nomenclatura organizada de arquivos (Nota Fiscal / Boleto sem hashes aleatórios)
 *  4. Matching automático de cliente por CPF/CNPJ e sugestão de cadastro para desconhecido
 *  5. Disparo automático no vencimento (09:00 BRT) e "Cobrar agora" para telefone cadastrado,
 *     enviando texto informativo humanizado + PDF NF + PDF Boleto com nomes limpos,
 *     sem duplicar e respeitando cobranças pausadas (`paused: true`)
 *  6. Geração de ZIP em lote (somente registros com arquivos) e Relatório PDF NEO
 *  7. Isolamento Multi-Tenant (Anti-IDOR entre tenants)
 */
const assert = require('assert');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');
const tenantService = require('../src/modules/tenants/tenantService');
const billingService = require('../src/modules/business/billingService');
const billingExtractor = require('../src/modules/business/billingExtractor');
const crmExtensions = require('../src/modules/business/crmExtensionsService');

const createdDocIds = [];
const createdClientIds = [];
const createdAssetUrls = [];
const testPhones = ['5551988881111', '5551988882222', '5551988883333', '5551988884444'];

function pass(label) {
  console.log(`  ✅ ${label}`);
}

function buildMinimalPdfBuffer(label = 'DOCUMENTO TESTE') {
  const safe = String(label).replace(/[()\\]/g, '');
  const stream = `BT /F1 12 Tf 40 720 Td (${safe}) Tj ET`;
  const pdf =
    `%PDF-1.4\n` +
    `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n` +
    `2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n` +
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >> endobj\n` +
    `4 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n` +
    `trailer << /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function cleanup(tenantId) {
  if (createdDocIds.length > 0) {
    await prisma.documentSubmission.deleteMany({ where: { id: { in: createdDocIds } } }).catch(() => {});
  }
  if (createdClientIds.length > 0) {
    await prisma.client.deleteMany({ where: { id: { in: createdClientIds } } }).catch(() => {});
  }
  for (const url of createdAssetUrls) {
    const filename = String(url).split('/').pop();
    if (filename) {
      await prisma.mediaAsset.deleteMany({ where: { filename } }).catch(() => {});
    }
  }
  if (tenantId) {
    await prisma.chatMessage
      .deleteMany({ where: { tenantId, customerPhone: { in: testPhones } } })
      .catch(() => {});
    await prisma.chatSession
      .deleteMany({ where: { tenantId, customerPhone: { in: testPhones } } })
      .catch(() => {});
  }
}

async function main() {
  console.log('\n🧾 Iniciando Suíte de Testes — Módulo de Cobranças NEO...\n');
  await ensureDatabaseReady();

  const tenant = await tenantService.getTenantBySlug('desentupidora-guri');
  const otherTenant = await tenantService.getTenantBySlug('petshop-demo');
  assert(tenant, 'Tenant desentupidora-guri deve existir');
  assert(otherTenant, 'Tenant petshop-demo deve existir para teste Anti-IDOR');

  // Garante que o módulo documents está ativo no tenant de teste
  const origModules = Array.isArray(tenant.parsedModules) ? [...tenant.parsedModules] : [];
  const modSet = new Set(origModules);
  let restoredModules = false;
  if (!modSet.has('documents')) {
    modSet.add('documents');
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: { enabledModules: JSON.stringify(Array.from(modSet)) }
    });
    tenantService.invalidateTenantCache(tenant.slug);
    restoredModules = true;
  }

  try {
    // 1. Parser determinístico XML NF-e
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc>
  <NFe>
    <infNFe>
      <ide><nNF>4589</nNF><dhEmi>2026-12-16T10:00:00-03:00</dhEmi></ide>
      <dest>
        <CNPJ>12345678000195</CNPJ>
        <xNome>METALURGICA HORIZONTE LTDA</xNome>
        <email>financeiro@horizonte.com.br</email>
        <enderDest>
          <xLgr>AV BRASIL</xLgr>
          <nro>850</nro>
          <xBairro>CENTRO</xBairro>
          <xMun>TAQUARA</xMun>
          <UF>RS</UF>
          <CEP>95600000</CEP>
          <fone>51991234567</fone>
        </enderDest>
      </dest>
      <total><ICMSTot><vNF>1450.75</vNF></ICMSTot></total>
      <cobr><dup><dVenc>2026-12-28</dVenc><vDup>1450.75</vDup></dup></cobr>
    </infNFe>
  </NFe>
</nfeProc>`;

    const xmlUpload = await billingService.uploadAndExtractDocument(tenant, {
      fileBase64: `data:application/xml;base64,${Buffer.from(sampleXml, 'utf8').toString('base64')}`,
      mimeType: 'application/xml',
      originalName: 'nfe-4589.xml'
    });
    createdAssetUrls.push(xmlUpload.fileUrl);

    assert.strictEqual(xmlUpload.docRole, 'NF');
    assert.strictEqual(xmlUpload.extracted.customerName, 'Metalurgica Horizonte Ltda');
    assert.strictEqual(
      billingExtractor.formatBrazilianTitleCase('MUNICIPIO DE IGREJINHA'),
      'Municipio de Igrejinha'
    );
    assert.strictEqual(
      billingExtractor.formatBrazilianTitleCase('FIRENZE MOVEIS LTDA'),
      'Firenze Moveis Ltda'
    );
    assert.strictEqual(
      billingExtractor.formatBrazilianTitleCase('AV ILDO MENEGHETTI, 750', { isAddress: true }),
      'Av. Ildo Meneghetti, 750'
    );
    assert.strictEqual(
      xmlUpload.extracted.customerAddress,
      'Av. Brasil, 850, Centro, Taquara - RS, CEP 95600-000'
    );
    assert.strictEqual(xmlUpload.extracted.customerDocument, '12.345.678/0001-95');
    assert.strictEqual(xmlUpload.extracted.amount, 1450.75);
    assert.strictEqual(xmlUpload.extracted.dueDate, '2026-12-28');
    assert.strictEqual(xmlUpload.extracted.customerEmail, 'financeiro@horizonte.com.br');
    assert.strictEqual(xmlUpload.extracted.customerPhone, '5551991234567');
    assert(xmlUpload.suggestedNewClient, 'Cliente desconhecido deve retornar sugestão para auto-cadastro');
    assert(
      xmlUpload.suggestedNewClient.address.includes('CEP 95600-000') &&
        xmlUpload.suggestedNewClient.address.includes('Taquara - RS'),
      'Sugestão de cliente deve incluir Cidade, UF e CEP formatado'
    );
    const agendaService = require('../src/modules/business/agendaService');
    assert.strictEqual(agendaService.classifyYesNo('opa, tudo certo?'), null, 'Perguntas não podem confirmar rascunho da agenda');
    assert.strictEqual(agendaService.classifyYesNo('oi'), null, 'Saudações não podem confirmar rascunho da agenda');
    assert.strictEqual(
      xmlUpload.fileName,
      'Nota Fiscal - Metalurgica Horizonte Ltda - 28-12-2026.xml',
      'Nome do arquivo XML deve ser limpo e organizado'
    );
    pass('1. Extração de XML NF-e + sugestão de cadastro para cliente desconhecido + nome organizado');

    // 2. Anti-XXE em XML e Magic Bytes em PDF falso
    const xxeXml = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><NFe><dest><xNome>&xxe;</xNome></dest></NFe>`;
    let xxeBlocked = false;
    try {
      await billingService.uploadAndExtractDocument(tenant, {
        fileBase64: `data:application/xml;base64,${Buffer.from(xxeXml, 'utf8').toString('base64')}`,
        mimeType: 'application/xml',
        originalName: 'xxe.xml'
      });
    } catch (err) {
      xxeBlocked = /segurança|XXE/i.test(err.message);
    }
    assert(xxeBlocked, 'XML com <!DOCTYPE/<!ENTITY deve ser bloqueado por política Anti-XXE');

    let fakePdfBlocked = false;
    try {
      await billingService.uploadAndExtractDocument(tenant, {
        fileBase64: `data:application/pdf;base64,${Buffer.from('<script>alert(1)</script>', 'utf8').toString('base64')}`,
        mimeType: 'application/pdf',
        originalName: 'falso.pdf'
      });
    } catch {
      fakePdfBlocked = true;
    }
    assert(fakePdfBlocked, 'PDF falso sem magic bytes %PDF- deve ser rejeitado');
    pass('2. Bloqueio Anti-XXE em XML e validação estrita de magic bytes em PDF');

    // 3. Auto-matching de cliente cadastrado + prioridade dos dados cadastrados sobre dados crus da NF
    const savedClient = await prisma.client.create({
      data: {
        tenantId: tenant.id,
        document: '12.345.678/0001-95',
        tradeName: 'Horizonte Metalurgica (Cadastro)',
        phone: '5551988887777',
        email: 'corrigido@horizonte.com.br',
        address: 'Rua Corrigida, 999, Igrejinha - RS'
      }
    });
    createdClientIds.push(savedClient.id);

    const matchRes = await billingService.findMatchingClient(tenant.id, {
      customerDocument: '12345678000195',
      customerName: 'Metalurgica Horizonte Ltda'
    });
    assert(matchRes.matchedClient && matchRes.matchedClient.id === savedClient.id);
    assert.strictEqual(matchRes.suggestedNewClient, null);

    const prioritizedUpload = await billingService.uploadAndExtractDocument(tenant, {
      fileBase64: `data:application/xml;base64,${Buffer.from(sampleXml, 'utf8').toString('base64')}`,
      mimeType: 'application/xml',
      originalName: 'nfe-4589-cadastrado.xml'
    });
    createdAssetUrls.push(prioritizedUpload.fileUrl);
    assert.strictEqual(prioritizedUpload.matchedClient?.id, savedClient.id);
    assert.strictEqual(prioritizedUpload.extracted.customerName, 'Horizonte Metalurgica (Cadastro)');
    assert.strictEqual(prioritizedUpload.extracted.customerPhone, '5551988887777');
    assert.strictEqual(prioritizedUpload.extracted.customerEmail, 'corrigido@horizonte.com.br');
    assert.strictEqual(prioritizedUpload.extracted.customerAddress, 'Rua Corrigida, 999, Igrejinha - RS');
    assert.strictEqual(prioritizedUpload.suggestedNewClient, null);
    pass('3. Matching automático por CNPJ encontra o cliente cadastrado e prioriza dados do cadastro sobre a NF');

    // 4. Upload de NF PDF + Boleto PDF + disparo real simulado no vencimento (09:00 BRT) e manual
    const { todayIso } = billingService.getBrtNowParts();
    const nfPdf = await billingExtractor.persistBillingAsset({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      buffer: buildMinimalPdfBuffer('NOTA FISCAL HORIZONTE'),
      mimeType: 'application/pdf',
      ext: 'pdf'
    });
    const boletoPdf = await billingExtractor.persistBillingAsset({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      buffer: buildMinimalPdfBuffer('BOLETO HORIZONTE'),
      mimeType: 'application/pdf',
      ext: 'pdf'
    });
    createdAssetUrls.push(nfPdf.fileUrl, boletoPdf.fileUrl);

    const dueTodayDoc = await billingService.createOrUpdateBilling(tenant.id, {
      clientId: savedClient.id,
      title: 'NF-e 4589 - Limpeza Industrial',
      customerName: 'Metalurgica Horizonte Ltda',
      customerDocument: '12.345.678/0001-95',
      customerPhone: testPhones[0],
      customerEmail: 'financeiro@horizonte.com.br',
      amount: 1450.75,
      dueDate: todayIso,
      status: 'PENDING',
      paused: false,
      nfFileUrl: nfPdf.fileUrl,
      nfMimeType: 'application/pdf',
      boletoFileUrl: boletoPdf.fileUrl,
      boletoMimeType: 'application/pdf'
    });
    createdDocIds.push(dueTodayDoc.id);

    const pausedDoc = await billingService.createOrUpdateBilling(tenant.id, {
      title: 'Parcela Pausada Teste',
      customerName: 'Cliente Pausado Teste',
      customerPhone: testPhones[1],
      amount: 320.0,
      dueDate: todayIso,
      status: 'PENDING',
      paused: true
    });
    createdDocIds.push(pausedDoc.id);

    // Captura ordem e conteúdo exato dos envios no transportOverride
    const eventsLog = [];
    const sentTexts = [];
    const sentDocs = [];
    const transportSpy = {
      async sendText(payload) {
        eventsLog.push({ type: 'text', ...payload });
        sentTexts.push(payload);
      },
      async sendDocument(payload) {
        eventsLog.push({ type: 'doc', ...payload });
        sentDocs.push(payload);
      }
    };

    // Testa guarda de horário antes das 09:00 BRT
    const brt0830Utc = new Date(`${todayIso}T11:30:00.000Z`); // 08:30 BRT
    const before9 = await billingService.runDueDateCheck({
      now: brt0830Utc,
      transportOverride: transportSpy
    });
    assert.strictEqual(before9.skippedBeforeHour, true, 'Antes das 09:00 BRT não deve disparar automaticamente');

    // Executa após 09:00 BRT
    const brt0905Utc = new Date(`${todayIso}T12:05:00.000Z`); // 09:05 BRT
    const at9 = await billingService.runDueDateCheck({
      now: brt0905Utc,
      transportOverride: transportSpy
    });
    assert(at9.dispatched >= 1, 'Às 09:05 BRT deve disparar a cobrança com vencimento hoje');

    // Verifica que apenas testPhones[0] recebeu e testPhones[1] (pausada) NÃO recebeu
    const textsForTarget = sentTexts.filter((t) => t.phone === testPhones[0]);
    const textsForPaused = sentTexts.filter((t) => t.phone === testPhones[1]);
    assert.strictEqual(textsForTarget.length, 3, 'Deve enviar 3 balões separados (saudação + aviso + encerramento)');
    assert.strictEqual(textsForPaused.length, 0, 'Cobrança pausada NÃO pode receber disparo automático');
    assert(
      textsForTarget[0].text.includes('Bom dia, Metalurgica! Tudo bem?'),
      `Saudação esperada no balão 1, recebido: ${textsForTarget[0].text}`
    );
    assert(
      textsForTarget[1].text.includes('valor em aberto no valor de'),
      `Aviso de valor esperado no balão 2, recebido: ${textsForTarget[1].text}`
    );
    assert(
      textsForTarget[2].text.toLowerCase().includes('desconsiderar'),
      'Balão final deve conter aviso cordial de pagamento'
    );

    const targetTimeline = eventsLog.filter((e) => e.phone === testPhones[0]).map((e) => e.type);
    assert.deepStrictEqual(
      targetTimeline,
      ['text', 'text', 'doc', 'doc', 'text'],
      `Ordem dos balões incorreta: esperado [text, text, doc, doc, text], recebido: ${targetTimeline.join(',')}`
    );

    const docsForTarget = sentDocs.filter((d) => d.phone === testPhones[0]);
    assert.strictEqual(docsForTarget.length, 2, 'Deve enviar ambos os PDFs (NF + Boleto) em mensagens separadas no WhatsApp');
    const nfDocSent = docsForTarget.find((d) => d.kind === 'NF');
    const boletoDocSent = docsForTarget.find((d) => d.kind === 'BOLETO');
    assert(nfDocSent && nfDocSent.caption === 'Segue *Nota Fiscal* ☝️', 'Legenda da NF deve ser "Segue *Nota Fiscal* ☝️"');
    assert(boletoDocSent && boletoDocSent.caption === 'Segue *Boleto* ☝️', 'Legenda do Boleto deve ser "Segue *Boleto* ☝️"');
    const sentNames = docsForTarget.map((d) => d.fileName);
    const [dd, mm, yyyy] = [todayIso.slice(8, 10), todayIso.slice(5, 7), todayIso.slice(0, 4)];
    assert(
      sentNames.includes(`Nota Fiscal - Metalurgica Horizonte Ltda - ${dd}-${mm}-${yyyy}.pdf`),
      `Nome limpo da NF esperado nos anexos, recebido: ${sentNames.join(', ')}`
    );
    assert(
      sentNames.includes(`Boleto - Metalurgica Horizonte Ltda - ${dd}-${mm}-${yyyy}.pdf`),
      `Nome limpo do Boleto esperado nos anexos, recebido: ${sentNames.join(', ')}`
    );

    // Re-executa runDueDateCheck para garantir 0 duplicidades
    const countBeforeRepeat = sentTexts.length;
    await billingService.runDueDateCheck({ now: brt0905Utc, transportOverride: transportSpy });
    assert.strictEqual(sentTexts.length, countBeforeRepeat, 'Não deve reenviar aviso automático no mesmo dia');

    // Testa cobrança SEM arquivos anexados (pula etapa de documentos e vai direto para balão final)
    const noFilesDoc = await billingService.createOrUpdateBilling(tenant.id, {
      title: 'Cobranca Sem Anexos',
      customerName: 'Cliente Sem PDF Teste',
      customerPhone: testPhones[1],
      amount: 190.0,
      dueDate: todayIso,
      status: 'OPEN',
      paused: false
    });
    createdDocIds.push(noFilesDoc.id);
    await billingService.dispatchBillingReminder(tenant, noFilesDoc.id, {
      isAutomatic: false,
      transportOverride: transportSpy,
      now: brt0905Utc
    });
    const noFileEvents = eventsLog.filter((e) => e.phone === testPhones[1]);
    assert.deepStrictEqual(
      noFileEvents.map((e) => e.type),
      ['text', 'text', 'text'],
      'Sem NF nem Boleto deve pular etapa de arquivos e enviar apenas os 3 balões de texto'
    );

    // Testa "Cobrar agora" manual
    const manualRes = await billingService.dispatchBillingReminder(tenant, dueTodayDoc.id, {
      isAutomatic: false,
      transportOverride: transportSpy,
      now: brt0905Utc
    });
    assert.strictEqual(manualRes.sentWhatsApp, true);
    assert.strictEqual(manualRes.phone, testPhones[0]);
    assert.strictEqual(manualRes.attachmentsSent.length, 2);
    assert.strictEqual(manualRes.bubbles.length, 3);
    pass('4. Disparo 09:00 BRT + "Cobrar agora" entregam balões separados + NF/Boleto com legendas próprias (pulando se não houver PDF)');

    // 5. ZIP em lote + PDF report export
    const zipRes = await billingService.buildDownloadZip(tenant.id, {
      ids: [dueTodayDoc.id, pausedDoc.id],
      kind: 'both'
    });
    assert.strictEqual(zipRes.includedCount, 2, 'ZIP deve incluir apenas arquivos existentes das cobranças selecionadas');
    assert.strictEqual(zipRes.buffer.subarray(0, 2).toString('ascii'), 'PK', 'ZIP deve iniciar com assinatura PK');

    const pdfRes = await billingService.exportBillingsPdf(tenant, {
      ids: [dueTodayDoc.id, pausedDoc.id],
      monthLabel: 'Dezembro',
      statusLabel: 'Todos'
    });
    assert.strictEqual(pdfRes.buffer.subarray(0, 5).toString('ascii'), '%PDF-', 'Relatório PDF exportado deve iniciar com %PDF-');
    pass('5. Geração de ZIP para seleção múltipla (PK) e Exportação de Relatório PDF (%PDF-)');

    // 6. Isolamento Multi-Tenant (Anti-IDOR)
    let idorPatchBlocked = false;
    try {
      await billingService.patchBilling(otherTenant.id, dueTodayDoc.id, { status: 'PAID' });
    } catch {
      idorPatchBlocked = true;
    }
    assert(idorPatchBlocked, 'Outro tenant não pode alterar status de cobrança alheia');

    let idorZipBlocked = false;
    try {
      await billingService.buildDownloadZip(otherTenant.id, { ids: [dueTodayDoc.id], kind: 'both' });
    } catch {
      idorZipBlocked = true;
    }
    assert(idorZipBlocked, 'Outro tenant não pode baixar ZIP de cobrança alheia');

    const idorDelete = await billingService.deleteBilling(otherTenant.id, dueTodayDoc.id);
    assert.strictEqual(idorDelete.count, 0, 'Outro tenant não pode excluir cobrança alheia');
    pass('6. Isolamento Multi-Tenant (Anti-IDOR) validado para patch, ZIP, download e exclusão');

    // 7. Consulta Inteligente de Cobranças em Aberto via WhatsApp IA (contato OU CPF/CNPJ)
    const oldDate = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const oldOpenDoc = await billingService.createOrUpdateBilling(tenant.id, {
      clientId: savedClient.id,
      title: 'Parcela Antiga Historica',
      customerName: 'Metalurgica Horizonte Ltda',
      customerDocument: '12.345.678/0001-95',
      customerPhone: testPhones[0],
      amount: 199.0,
      dueDate: oldDate,
      status: 'PENDING'
    });
    const paidDoc = await billingService.createOrUpdateBilling(tenant.id, {
      clientId: savedClient.id,
      title: 'Parcela Ja Paga',
      customerName: 'Metalurgica Horizonte Ltda',
      customerDocument: '12.345.678/0001-95',
      customerPhone: testPhones[0],
      amount: 500.0,
      dueDate: todayIso,
      status: 'PAID'
    });
    createdDocIds.push(oldOpenDoc.id, paidDoc.id);

    // 7A. Cliente identificado pelo telefone/contato pede boleto em aberto -> recebe APENAS a recente em aberto (+ PDFs separados com legenda)
    const inquirySentDocs = [];
    const inquirySentTexts = [];
    const inquirySpy = {
      async sendText(t) {
        inquirySentTexts.push(t);
      },
      async sendDocument(p) {
        inquirySentDocs.push(p);
      }
    };
    const byContactRes = await billingService.tryHandleCustomerBillingInquiry({
      tenant,
      customerPhone: testPhones[0],
      text: 'Pode mandar meu boleto em aberto?',
      transportOverride: inquirySpy
    });
    assert.strictEqual(byContactRes.handled, true);
    assert.strictEqual(byContactRes.outcome, 'found_open');
    assert.strictEqual(byContactRes.openBillings.length, 1, 'Deve listar apenas a cobrança recente em aberto (sem antiga nem paga)');
    assert.strictEqual(byContactRes.openBillings[0].id, dueTodayDoc.id);
    assert.strictEqual(inquirySentDocs.length, 2, 'Deve anexar NF PDF e Boleto PDF organizados na consulta');
    assert(inquirySentDocs.some((d) => d.caption === 'Segue *Nota Fiscal* ☝️'));
    assert(inquirySentDocs.some((d) => d.caption === 'Segue *Boleto* ☝️'));
    assert(inquirySentTexts.length >= 2, 'Deve enviar resumo + balão de encerramento após anexos');

    // 7B. Contato desconhecido pergunta se tem algo a dever -> IA pede CPF/CNPJ -> cliente responde CNPJ -> IA retorna apenas a recente em aberto
    const unknownPhone = testPhones[2];
    const sessUnknown = await prisma.chatSession.create({
      data: { tenantId: tenant.id, customerPhone: unknownPhone, state: 'IDLE' }
    });
    const askDocRes = await billingService.tryHandleCustomerBillingInquiry({
      tenant,
      customerPhone: unknownPhone,
      text: 'Bom dia, tem alguma coisa em aberto no meu nome?',
      session: sessUnknown,
      transportOverride: inquirySpy
    });
    assert.strictEqual(askDocRes.handled, true);
    assert.strictEqual(askDocRes.outcome, 'asked_document', 'Contato não identificado deve receber pedido de CPF/CNPJ');

    const sessAfterAsk = await prisma.chatSession.findUnique({
      where: { tenantId_customerPhone: { tenantId: tenant.id, customerPhone: unknownPhone } }
    });
    const replyCnpjRes = await billingService.tryHandleCustomerBillingInquiry({
      tenant,
      customerPhone: unknownPhone,
      text: 'Meu CNPJ é 12.345.678/0001-95',
      session: sessAfterAsk,
      transportOverride: inquirySpy
    });
    assert.strictEqual(replyCnpjRes.handled, true);
    assert.strictEqual(replyCnpjRes.outcome, 'found_open', 'Após informar CNPJ deve localizar cobrança recente em aberto');
    assert.strictEqual(replyCnpjRes.openBillings.length, 1);

    // 7C. Cliente sem pendências (tudo quitado) -> IA confirma que está tudo quitado
    const quitadoClient = await prisma.client.create({
      data: {
        tenantId: tenant.id,
        document: '98.765.432/0001-10',
        tradeName: 'Cliente Tudo Quitado Ltda',
        phone: testPhones[3]
      }
    });
    createdClientIds.push(quitadoClient.id);
    const quitadoBilling = await billingService.createOrUpdateBilling(tenant.id, {
      clientId: quitadoClient.id,
      title: 'Servico Anterior Quitado',
      customerName: 'Cliente Tudo Quitado Ltda',
      customerDocument: '98.765.432/0001-10',
      customerPhone: testPhones[3],
      amount: 420.0,
      dueDate: todayIso,
      status: 'PAID'
    });
    createdDocIds.push(quitadoBilling.id);

    const allPaidRes = await billingService.tryHandleCustomerBillingInquiry({
      tenant,
      customerPhone: testPhones[3],
      text: 'Estou devendo alguma coisa ainda?',
      transportOverride: inquirySpy
    });
    assert.strictEqual(allPaidRes.handled, true);
    assert.strictEqual(allPaidRes.outcome, 'all_paid');
    assert(allPaidRes.text.toLowerCase().includes('quitado'), 'Deve confirmar claramente que está tudo quitado');

    // 7D. Isolamento Multi-Tenant na consulta por CNPJ
    const otherTenantAsk = await billingService.tryHandleCustomerBillingInquiry({
      tenant: otherTenant,
      customerPhone: unknownPhone,
      text: 'Tem algum boleto em aberto para 12.345.678/0001-95?',
      transportOverride: inquirySpy
    });
    assert(!otherTenantAsk.handled || otherTenantAsk.outcome !== 'found_open', 'Outro tenant jamais pode expor cobrança de Tenant A');
    pass('7. Consulta IA de cobranças em aberto (por contato, pedido de CPF/CNPJ, filtro de recentes, aviso de quitado e isolamento multi-tenant)');

    console.log('\n🎉 Todos os testes do Módulo de Cobranças passaram com 100% de sucesso!\n');
  } finally {
    await cleanup(tenant.id);
    if (restoredModules) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: { enabledModules: JSON.stringify(origModules) }
      });
      tenantService.invalidateTenantCache(tenant.slug);
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n❌ Erro na suíte de testes de Cobranças:', err);
  process.exit(1);
});
