/**
 * Suíte Automatizada de Testes — Módulo de Vendas (Orçamentos), Equipamentos, PIX & Lookups (NEO)
 * Valida:
 *  1. CRUD de Equipamentos (Equipe -> Equipamentos) + Isolamento Multi-Tenant (Anti-IDOR)
 *  2. Criação de Orçamentos com numeração sequencial por empresa (#0001, #0002...)
 *  3. Regra de "Rascunho" (sem valor ou campos obrigatórios faltando) e exclusão do Total financeiro
 *  4. Cálculo financeiro: Em Andamento + Finalizados = Total (sem Rascunhos)
 *  5. Persistência segura da assinatura PNG do contratante em MediaAsset
 *  6. Geração de payload PIX EMV (CRC16-CCITT) + QR Code
 *  7. Geração de PDF individual de Orçamento (layout A4 + Página 2 opcional de anexos) e Relatório PDF
 *  8. Duplicação de orçamento e conversão "Gerar cobrança" (BillingDocument)
 *  9. Validação de CNPJ/CEP (rejeição determinística de entradas inválidas / Anti-SSRF)
 * 10. Personalização modular do formulário (Admin salesQuoteConfig) + Anti-IDOR entre tenants
 */
const assert = require('assert');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');
const tenantService = require('../src/modules/tenants/tenantService');
const businessModuleService = require('../src/modules/business/businessModuleService');
const salesService = require('../src/modules/business/salesService');
const salesPdfGenerator = require('../src/modules/business/salesPdfGenerator');
const pixPayload = require('../src/modules/business/pixPayload');
const lookupService = require('../src/modules/business/lookupService');

const createdQuoteIds = [];
const createdEquipIds = [];
const createdBillingIds = [];
const createdAssetFilenames = [];

// PNG 1x1 válido em base64 para testar assinatura e anexo fotográfico no PDF
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;

function pass(label) {
  console.log(`  ✅ ${label}`);
}

async function cleanup() {
  if (createdQuoteIds.length > 0) {
    await prisma.salesQuote.deleteMany({ where: { id: { in: createdQuoteIds } } }).catch(() => {});
  }
  if (createdBillingIds.length > 0) {
    await prisma.documentSubmission
      .deleteMany({ where: { id: { in: createdBillingIds } } })
      .catch(() => {});
  }
  if (createdEquipIds.length > 0) {
    await prisma.equipment.deleteMany({ where: { id: { in: createdEquipIds } } }).catch(() => {});
  }
  if (createdAssetFilenames.length > 0) {
    await prisma.mediaAsset
      .deleteMany({ where: { filename: { in: createdAssetFilenames } } })
      .catch(() => {});
  }
}

async function main() {
  console.log('\n🏪 Iniciando Suíte de Testes — Módulo de Vendas & Equipamentos NEO...\n');
  await ensureDatabaseReady();

  const tenant = await tenantService.getTenantBySlug('desentupidora-guri');
  const otherTenant = await tenantService.getTenantBySlug('petshop-demo');
  assert(tenant, 'Tenant desentupidora-guri deve existir');
  assert(otherTenant, 'Tenant petshop-demo deve existir para teste Anti-IDOR');

  const originalSettings = tenant.settings;

  try {
    // 1. Equipamentos CRUD + Anti-IDOR
    const initialEquip = await businessModuleService.listEquipment(tenant.id);
    assert(initialEquip.length >= 1, 'Desentupidora Guri deve possuir equipamentos iniciais');

    const createdEquip = await businessModuleService.createOrUpdateEquipment(tenant.id, {
      name: 'Caminhão Teste QA 99',
      category: 'Veículo',
      notes: 'Equipamento de teste automatizado'
    });
    createdEquipIds.push(createdEquip.id);
    assert.strictEqual(createdEquip.name, 'Caminhão Teste QA 99');

    // Anti-IDOR: outro tenant não pode excluir equipamento do tenant 1
    let idorEquipBlocked = false;
    try {
      await businessModuleService.deleteEquipment(otherTenant.id, createdEquip.id);
    } catch {
      idorEquipBlocked = true;
    }
    assert(idorEquipBlocked, 'Anti-IDOR deve bloquear exclusão de equipamento de outro tenant');
    pass('CRUD de Equipamentos + Anti-IDOR validados');

    // 2. Criação de Orçamento RASCUNHO (sem valor total -> DRAFT)
    const beforeList = await salesService.listSalesQuotes(tenant.id);
    const baselineInProgress = Number(beforeList.summary.inProgressAmount || 0);
    const baselineFinalized = Number(beforeList.summary.finalizedAmount || 0);
    const baselineDrafts = Number(beforeList.summary.counts.draft || 0);

    const draftQuote = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
      customerName: 'Cliente Rascunho QA',
      quoteDate: '2026-12-19',
      totalAmount: null,
      selectedServices: ['Fossa Séptica'],
      selectedEquipment: ['Caminhão 1']
    });
    createdQuoteIds.push(draftQuote.id);
    assert.strictEqual(draftQuote.status, 'DRAFT', 'Orçamento sem valor total deve ser salvo como DRAFT');
    assert(/^[A-Z0-9]{4}$/.test(draftQuote.code), `Código alfanumérico 4 dígitos inválido: ${draftQuote.code}`);

    // 3. Criação de Orçamento EM ANDAMENTO com assinatura PNG + anexo com legenda
    const photoFilename = `qa_photo_${Date.now()}.png`;
    await prisma.mediaAsset.create({
      data: {
        tenantId: tenant.id,
        filename: photoFilename,
        mimeType: 'image/png',
        sizeBytes: Buffer.from(TINY_PNG_BASE64, 'base64').length,
        data: Buffer.from(TINY_PNG_BASE64, 'base64')
      }
    });
    createdAssetFilenames.push(photoFilename);

    const activeQuote = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
      customerName: 'Restaurante Sabor QA Ltda',
      customerDocument: '20.070.556/0001-61',
      quoteDate: '2026-12-19',
      addressCep: '95600-000',
      addressCity: 'Taquara',
      addressState: 'RS',
      addressStreet: 'Rua Julio de Castilhos',
      addressNumber: '120',
      addressNeighborhood: 'Centro',
      customerPhone: '5551991325265',
      customerEmail: 'financeiro@saborqa.com.br',
      selectedServices: ['Caixa de Gordura', 'Hidrojateamento'],
      linearMeters: 12.5,
      cubicMeters: 3.2,
      selectedEquipment: ['Caminhão 1', 'Máquina desentupidora'],
      notes: 'Acesso pelos fundos',
      totalAmount: 850.5,
      paymentMethod: 'PIX',
      professionalName: 'Equipe A',
      signatureDataUrl: TINY_PNG_DATA_URL,
      referralSource: 'GOOGLE',
      attachments: [
        {
          id: 'att-1',
          url: `/uploads/${photoFilename}`,
          fileName: 'caixa-gordura.png',
          mimeType: 'image/png',
          mediaType: 'image',
          caption: 'Caixa de gordura antes da limpeza'
        }
      ],
      customFieldsData: { turno_atendimento: 'Manhã' }
    });
    createdQuoteIds.push(activeQuote.id);
    if (activeQuote.signatureUrl) {
      createdAssetFilenames.push(String(activeQuote.signatureUrl).split('/').pop());
    }
    assert.strictEqual(activeQuote.status, 'IN_PROGRESS', 'Orçamento completo deve iniciar como IN_PROGRESS');
    assert(/^[A-Z0-9]{4}$/.test(activeQuote.code), `Código alfanumérico inválido: ${activeQuote.code}`);
    assert(
      activeQuote.code !== draftQuote.code,
      `Códigos devem ser únicos (${draftQuote.code} vs ${activeQuote.code})`
    );
    assert(
      activeQuote.signatureUrl && activeQuote.signatureUrl.startsWith('/uploads/'),
      'Assinatura PNG deve ser persistida em /uploads/'
    );
    pass(`Código alfanumérico único (${draftQuote.code} / ${activeQuote.code}), regra Rascunho e assinatura PNG validados`);

    // 4. Segundo orçamento FINALIZADO + verificação da regra financeira (Rascunho fora do Total)
    const finalizedQuote = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
      customerName: 'Padaria Central QA',
      quoteDate: '2026-12-19',
      totalAmount: 420.0,
      paymentMethod: 'CASH',
      selectedServices: ['Desentupimento em Geral'],
      status: 'FINALIZED'
    });
    createdQuoteIds.push(finalizedQuote.id);
    assert.strictEqual(finalizedQuote.status, 'FINALIZED');

    const afterList = await salesService.listSalesQuotes(tenant.id);
    const deltaInProgress = Number((afterList.summary.inProgressAmount - baselineInProgress).toFixed(2));
    const deltaFinalized = Number((afterList.summary.finalizedAmount - baselineFinalized).toFixed(2));
    const deltaTotal = Number(
      (afterList.summary.totalAmount - (baselineInProgress + baselineFinalized)).toFixed(2)
    );
    assert.strictEqual(deltaInProgress, 850.5);
    assert.strictEqual(deltaFinalized, 420.0);
    assert.strictEqual(
      deltaTotal,
      1270.5,
      'Total deve ser exatamente Em andamento + Finalizados (sem Rascunho)'
    );
    assert.strictEqual(afterList.summary.counts.draft, baselineDrafts + 1);
    pass('Resumo financeiro Em Andamento + Finalizados = Total (excluindo Rascunhos) validado');

    // 5. PIX EMV (CRC16-CCITT) + QR Code
    const { brCode, qrDataUrl } = await pixPayload.generatePixQrDataUrl({
      pixKey: '20.070.556/0001-61',
      pixKeyType: 'CNPJ',
      merchantName: 'DESENTUPIDORA GURI',
      merchantCity: 'TAQUARA',
      amount: 850.5,
      txid: 'ORC0002'
    });
    assert(brCode.startsWith('000201'), 'BR Code PIX deve iniciar com 000201');
    assert(/6304[0-9A-F]{4}$/.test(brCode), 'BR Code PIX deve terminar com CRC16-CCITT de 4 hex');
    assert(qrDataUrl.startsWith('data:image/png;base64,'), 'QR Code PIX deve gerar PNG dataURL');
    pass('Geração de payload PIX EMV (CRC16-CCITT) e QR Code validados');

    // 6. Geração de PDF do Orçamento (incluindo Página 2 de anexos) e Relatório Geral PDF
    const fullQuote = await salesService.getSalesQuoteById(tenant.id, activeQuote.id);
    const pdfBuffer = await salesPdfGenerator.generateSalesQuotePdf({
      tenant,
      quote: fullQuote,
      allServices: [{ name: 'Caixa de Gordura' }, { name: 'Hidrojateamento' }, { name: 'Fossa Séptica' }],
      allEquipment: [{ name: 'Caminhão 1' }, { name: 'Máquina desentupidora' }],
      salesConfig: {
        ...salesService.DEFAULT_SALES_QUOTE_CONFIG,
        includePhotoAttachmentsInPdf: true
      }
    });
    assert(Buffer.isBuffer(pdfBuffer) && pdfBuffer.length > 2000, 'PDF de orçamento deve ser gerado');
    assert.strictEqual(pdfBuffer.slice(0, 5).toString('utf8'), '%PDF-', 'Buffer deve iniciar com assinatura %PDF-');

    const reportBuffer = await salesPdfGenerator.generateSalesSummaryReportPdf({
      tenant,
      quotes: [draftQuote, activeQuote, finalizedQuote],
      summary: afterList.summary,
      periodLabel: 'Dezembro/2026'
    });
    assert(Buffer.isBuffer(reportBuffer) && reportBuffer.length > 1500, 'Relatório PDF de Vendas deve ser gerado');
    assert.strictEqual(reportBuffer.slice(0, 5).toString('utf8'), '%PDF-');
    pass(`PDF individual (${pdfBuffer.length} bytes) e Relatório PDF (${reportBuffer.length} bytes) validados`);

    // 7. Duplicar orçamento
    const dupQuote = await salesService.duplicateSalesQuote(tenant.id, tenant, activeQuote.id);
    createdQuoteIds.push(dupQuote.id);
    assert(/^[A-Z0-9]{4}$/.test(dupQuote.code) && dupQuote.code !== activeQuote.code, 'Orçamento duplicado deve receber novo código único de 4 dígitos');
    assert.strictEqual(dupQuote.signatureUrl, null, 'Orçamento duplicado não deve copiar assinatura do cliente');
    assert.strictEqual(dupQuote.status, 'IN_PROGRESS');
    pass(`Duplicação de orçamento validada (${activeQuote.code} -> ${dupQuote.code})`);

    // 8. Converter em Cobrança ("Gerar cobrança")
    const billingRes = await salesService.convertQuoteToBilling(tenant.id, activeQuote.id);
    assert(billingRes.billing && billingRes.billing.id, 'Deve criar cobrança vinculada ao orçamento');
    createdBillingIds.push(billingRes.billing.id);
    const linkedQuote = await salesService.getSalesQuoteById(tenant.id, activeQuote.id);
    assert.strictEqual(linkedQuote.billingDocumentId, billingRes.billing.id);
    pass('Conversão Orçamento -> Cobrança validada');

    // 9. Anti-IDOR entre tenants em SalesQuotes
    let idorQuoteBlocked = false;
    try {
      await salesService.deleteSalesQuote(otherTenant.id, activeQuote.id);
    } catch {
      idorQuoteBlocked = true;
    }
    assert(idorQuoteBlocked, 'Outro tenant não pode excluir orçamento do tenant 1');
    const crossRead = await salesService.getSalesQuoteById(otherTenant.id, activeQuote.id);
    assert.strictEqual(crossRead, null, 'Outro tenant não pode ler orçamento do tenant 1');
    pass('Isolamento Multi-Tenant (Anti-IDOR) em Vendas validado');

    // 10. Validação determinística de CNPJ e CEP (Anti-SSRF / Input Sanitization)
    let badCnpjRejected = false;
    try {
      await lookupService.lookupCnpj('11111111111111');
    } catch {
      badCnpjRejected = true;
    }
    assert(badCnpjRejected, 'CNPJ com dígitos inválidos deve ser rejeitado');

    let badCepRejected = false;
    try {
      await lookupService.lookupCep('1234');
    } catch {
      badCepRejected = true;
    }
    assert(badCepRejected, 'CEP com menos de 8 dígitos deve ser rejeitado');
    pass('Validação estrita de CNPJ/CEP (Anti-SSRF) validada');

    // 11. Personalização modular pelo Admin (salesQuoteConfig)
    const updatedRes = await tenantService.updateTenantSalesConfig(tenant.slug, {
      ...salesService.DEFAULT_SALES_QUOTE_CONFIG,
      includePhotoAttachmentsInPdf: true,
      customFields: [
        {
          id: 'cf-placa',
          label: 'Placa do imóvel / bloco',
          type: 'text',
          tab: 'client',
          required: false,
          options: []
        }
      ]
    });
    const savedCfg = salesService.getSalesQuoteConfig(updatedRes.tenant);
    assert(
      updatedRes.salesQuoteConfig.includePhotoAttachmentsInPdf === true &&
        savedCfg.includePhotoAttachmentsInPdf === true &&
        savedCfg.customFields.length === 1 &&
        savedCfg.customFields[0].label === 'Placa do imóvel / bloco',
      'salesQuoteConfig deve persistir campos personalizados e opções de PDF'
    );
    pass('Personalização modular de orçamento (Admin salesQuoteConfig) validada');

    console.log('\n🎉 TODOS OS 11 BLOCOS DE TESTE DE VENDAS & EQUIPAMENTOS PASSARAM COM SUCESSO!\n');
  } finally {
    await cleanup();
    // Restaura settings originais do tenant
    await prisma.tenant
      .update({
        where: { id: tenant.id },
        data: { settings: originalSettings }
      })
      .catch(() => {});
    tenantService.invalidateTenantCache(tenant.slug);
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n❌ FALHA NA SUÍTE DE TESTES DE VENDAS:', err);
  process.exit(1);
});
