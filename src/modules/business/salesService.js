const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const prisma = require('../../database/prisma');
const { logger, leadNotifications } = require('../../config');
const realtimeBus = require('../realtime/realtimeBus');
const evolutionClient = require('../whatsapp/evolutionClient');
const whatsappSyncService = require('../whatsapp/whatsappSyncService');
const { humanizeWhatsAppReply } = require('../ai/humanizerFilter');
const billingService = require('./billingService');
const { generatePixQrDataUrl } = require('./pixPayload');
const { generateSalesQuotePdf, generateSalesSummaryReportPdf } = require('./salesPdfGenerator');

const UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

const VALID_QUOTE_STATUSES = new Set(['IN_PROGRESS', 'FINALIZED', 'DRAFT']);
const VALID_PAYMENT_METHODS = new Set(['TO_DEFINE', 'CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO']);

const DEFAULT_SALES_QUOTE_CONFIG = {
  includePhotoAttachmentsInPdf: true,
  fields: {
    cpfCnpj: { enabled: true, required: false, label: 'CPF/CNPJ' },
    address: { enabled: true, required: false, label: 'Endereço completo' },
    email: { enabled: true, required: false, label: 'E-mail' },
    servicesChecklist: { enabled: true, required: false, label: 'Serviços' },
    linearMeters: { enabled: true, required: false, label: 'Total de metros lineares' },
    cubicMeters: { enabled: true, required: false, label: 'Total de metros cúbicos' },
    equipment: { enabled: true, required: false, label: 'Equipamentos utilizados' },
    notes: { enabled: true, required: false, label: 'Observações' },
    paymentMethod: { enabled: true, required: false, label: 'Forma de pagamento' },
    pixQrCode: { enabled: true, required: false, label: 'QR Code & Chave PIX' },
    professional: { enabled: true, required: false, label: 'Profissional' },
    clientSignature: { enabled: true, required: false, label: 'Assinatura do contratante' },
    referralSource: { enabled: true, required: false, label: 'Como você nos encontrou?' },
    attachments: { enabled: true, required: false, label: 'Anexos' }
  },
  customFields: []
};

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getTodayIsoBrt() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function toNullableFloat(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const cleaned = String(v)
    .replace(/[R$\s]/g, '')
    .replace(/\.(?=\d{3}(?:,|$))/g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizePhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

function sanitizeFileSlug(raw) {
  return String(raw || 'cliente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'cliente';
}

function normalizeSalesQuoteConfig(rawCfg = {}) {
  const cfg = rawCfg && typeof rawCfg === 'object' ? rawCfg : {};
  const rawFields = cfg.fields && typeof cfg.fields === 'object' ? cfg.fields : {};
  const fields = {};

  for (const [key, def] of Object.entries(DEFAULT_SALES_QUOTE_CONFIG.fields)) {
    const incoming = rawFields[key] && typeof rawFields[key] === 'object' ? rawFields[key] : {};
    fields[key] = {
      enabled: incoming.enabled === undefined ? def.enabled : Boolean(incoming.enabled),
      required: incoming.required === undefined ? def.required : Boolean(incoming.required),
      label: String(incoming.label || def.label).trim().slice(0, 80) || def.label
    };
  }

  const validTabs = new Set(['client', 'service', 'payment']);
  const validTypes = new Set(['text', 'number', 'textarea', 'select', 'checkbox']);
  const customFields = Array.isArray(cfg.customFields)
    ? cfg.customFields
        .filter((f) => f && typeof f === 'object' && String(f.label || '').trim())
        .slice(0, 30)
        .map((f, idx) => ({
          id: String(f.id || `cf_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `cf_${idx + 1}`,
          label: String(f.label).trim().slice(0, 80),
          tab: validTabs.has(f.tab) ? f.tab : 'service',
          type: validTypes.has(f.type) ? f.type : 'text',
          placeholder: String(f.placeholder || '').trim().slice(0, 120),
          options: Array.isArray(f.options)
            ? f.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 20)
            : [],
          required: Boolean(f.required),
          showInPdf: f.showInPdf !== false
        }))
    : [];

  return {
    includePhotoAttachmentsInPdf:
      cfg.includePhotoAttachmentsInPdf === undefined
        ? DEFAULT_SALES_QUOTE_CONFIG.includePhotoAttachmentsInPdf
        : Boolean(cfg.includePhotoAttachmentsInPdf),
    fields,
    customFields
  };
}

function getSalesQuoteConfig(tenant) {
  const raw = tenant?.parsedSettings?.salesQuoteConfig || {};
  return normalizeSalesQuoteConfig(raw);
}

const ALPHANUM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ALPHANUM_DIGITS = '123456789';
const ALPHANUM_ALL = `${ALPHANUM_LETTERS}${ALPHANUM_DIGITS}`;

function generateRandomQuoteCode() {
  // Garante 4 caracteres alfanuméricos sem ambiguidade (0/O/I) e com pelo menos 1 letra e 1 número (ex: 9X1T)
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let out = '';
    for (let i = 0; i < 4; i += 1) {
      out += ALPHANUM_ALL[crypto.randomInt(0, ALPHANUM_ALL.length)];
    }
    if (/[A-Z]/.test(out) && /[1-9]/.test(out)) return out;
  }
  return (
    ALPHANUM_DIGITS[crypto.randomInt(0, ALPHANUM_DIGITS.length)] +
    ALPHANUM_LETTERS[crypto.randomInt(0, ALPHANUM_LETTERS.length)] +
    ALPHANUM_DIGITS[crypto.randomInt(0, ALPHANUM_DIGITS.length)] +
    ALPHANUM_LETTERS[crypto.randomInt(0, ALPHANUM_LETTERS.length)]
  );
}

function formatQuoteRecord(q) {
  if (!q) return q;
  return {
    ...q,
    code: String(q.code || '').replace(/^#/, ''),
    selectedServices: parseJsonSafe(q.selectedServices, []),
    selectedEquipment: parseJsonSafe(q.selectedEquipment, []),
    attachments: parseJsonSafe(q.attachments, []),
    customFieldsData: parseJsonSafe(q.customFieldsData, {})
  };
}

/**
 * Regra de Rascunho:
 * Orçamentos salvos sem valor total (> 0) ou sem os campos obrigatórios preenchidos
 * são classificados como DRAFT (Rascunho) e NÃO entram na soma Total.
 */
function resolveQuoteStatus(requestedStatus, payload, salesConfig) {
  const reqSt = String(requestedStatus || '').toUpperCase();
  const hasName = Boolean(String(payload.customerName || '').trim());
  const amount = toNullableFloat(payload.totalAmount);
  const hasValidAmount = amount !== null && amount > 0;

  let missingRequired = !hasName || !hasValidAmount;

  if (!missingRequired && salesConfig?.fields) {
    const f = salesConfig.fields;
    if (f.cpfCnpj?.enabled && f.cpfCnpj?.required && !String(payload.customerDocument || '').trim()) {
      missingRequired = true;
    }
    if (f.email?.enabled && f.email?.required && !String(payload.customerEmail || '').trim()) {
      missingRequired = true;
    }
    if (f.address?.enabled && f.address?.required && !String(payload.addressStreet || '').trim()) {
      missingRequired = true;
    }
    if (
      f.servicesChecklist?.enabled &&
      f.servicesChecklist?.required &&
      (!Array.isArray(payload.selectedServices) || payload.selectedServices.length === 0)
    ) {
      missingRequired = true;
    }
    if (f.professional?.enabled && f.professional?.required && !String(payload.professionalName || '').trim()) {
      missingRequired = true;
    }
  }

  if (!missingRequired && Array.isArray(salesConfig?.customFields)) {
    const cfData = payload.customFieldsData && typeof payload.customFieldsData === 'object' ? payload.customFieldsData : {};
    for (const cf of salesConfig.customFields) {
      if (cf.required) {
        const val = cfData[cf.id];
        if (val === undefined || val === null || String(val).trim() === '' || val === false) {
          missingRequired = true;
          break;
        }
      }
    }
  }

  if (reqSt === 'DRAFT') return 'DRAFT';
  if (missingRequired) return 'DRAFT';
  if (reqSt === 'FINALIZED') return 'FINALIZED';
  return 'IN_PROGRESS';
}

async function persistSignatureDataUrl(tenantId, tenantSlug, dataUrl) {
  const str = String(dataUrl || '').trim();
  if (!str) return null;
  if (str.startsWith('/uploads/') && !str.includes('..') && !str.includes('\\')) {
    return str;
  }
  const match = str.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!match) {
    throw new Error('Formato de assinatura inválido. Use PNG ou JPEG.');
  }
  const mime = `image/${match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()}`;
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length < 32 || buffer.length > 3 * 1024 * 1024) {
    throw new Error('Tamanho da assinatura inválido (máximo 3 MB).');
  }
  // Validação de magic bytes PNG/JPEG/WEBP
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
  if (!isPng && !isJpg && !isWebp) {
    throw new Error('Conteúdo de assinatura inválido.');
  }

  const ext = isPng ? '.png' : isWebp ? '.webp' : '.jpg';
  const filename = `${tenantSlug}-sig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`;

  await prisma.mediaAsset.create({
    data: {
      tenantId,
      filename,
      mimeType: mime,
      sizeBytes: buffer.length,
      data: buffer
    }
  });

  try {
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  } catch {
    // persistido no banco MediaAsset
  }

  return `/uploads/${filename}`;
}

async function listSalesQuotes(tenantId) {
  const rows = await prisma.salesQuote.findMany({
    where: { tenantId },
    orderBy: [{ codeNumber: 'desc' }, { createdAt: 'desc' }]
  });
  const quotes = rows.map(formatQuoteRecord);

  let inProgressAmount = 0;
  let finalizedAmount = 0;
  let inProgressCount = 0;
  let finalizedCount = 0;
  let draftCount = 0;

  for (const q of quotes) {
    const val = Number(q.totalAmount) || 0;
    if (q.status === 'FINALIZED') {
      finalizedAmount += val;
      finalizedCount += 1;
    } else if (q.status === 'DRAFT') {
      draftCount += 1;
    } else {
      inProgressAmount += val;
      inProgressCount += 1;
    }
  }

  return {
    quotes,
    summary: {
      inProgressAmount,
      finalizedAmount,
      totalAmount: inProgressAmount + finalizedAmount, // Rascunho NÃO entra no Total
      counts: {
        all: quotes.length,
        inProgress: inProgressCount,
        finalized: finalizedCount,
        draft: draftCount
      }
    }
  };
}

async function getSalesQuoteById(tenantId, quoteId) {
  const row = await prisma.salesQuote.findFirst({
    where: { id: String(quoteId), tenantId }
  });
  if (!row) return null;
  return formatQuoteRecord(row);
}

async function createOrUpdateSalesQuote(tenantId, tenant, data) {
  const salesConfig = getSalesQuoteConfig(tenant);

  // Valida pertencimento de clientId e professionalId ao mesmo tenant (Anti-IDOR)
  let verifiedClientId = null;
  if (data.clientId) {
    const c = await prisma.client.findFirst({
      where: { id: String(data.clientId), tenantId },
      select: { id: true }
    });
    if (!c) throw new Error('Cliente informado não pertence a este estabelecimento.');
    verifiedClientId = c.id;
  }

  let verifiedProfessionalId = null;
  let resolvedProfessionalName = data.professionalName ? String(data.professionalName).trim() : null;
  if (data.professionalId) {
    const p = await prisma.professional.findFirst({
      where: { id: String(data.professionalId), tenantId },
      select: { id: true, name: true }
    });
    if (!p) throw new Error('Profissional informado não pertence a este estabelecimento.');
    verifiedProfessionalId = p.id;
    resolvedProfessionalName = p.name;
  }

  const cleanServices = Array.isArray(data.selectedServices)
    ? data.selectedServices
        .map((s) =>
          typeof s === 'string'
            ? { name: s.trim() }
            : { id: s?.id || null, name: String(s?.name || '').trim(), price: toNullableFloat(s?.price) }
        )
        .filter((s) => s.name)
    : [];

  const cleanEquipment = Array.isArray(data.selectedEquipment)
    ? data.selectedEquipment
        .map((e) =>
          typeof e === 'string'
            ? { name: e.trim() }
            : { id: e?.id || null, name: String(e?.name || '').trim() }
        )
        .filter((e) => e.name)
    : [];

  const cleanAttachments = Array.isArray(data.attachments)
    ? data.attachments
        .filter((a) => a && typeof a === 'object' && typeof a.url === 'string' && a.url.startsWith('/uploads/'))
        .slice(0, 30)
        .map((a, idx) => ({
          id: String(a.id || `att-${idx + 1}`),
          url: a.url,
          fileName: String(a.fileName || 'anexo').slice(0, 140),
          mimeType: String(a.mimeType || 'application/octet-stream').slice(0, 100),
          mediaType: a.mediaType === 'image' ? 'image' : 'document',
          sizeBytes: Number(a.sizeBytes || 0),
          caption: String(a.caption || '').trim().slice(0, 300)
        }))
    : [];

  const cleanCustomFields =
    data.customFieldsData && typeof data.customFieldsData === 'object' && !Array.isArray(data.customFieldsData)
      ? data.customFieldsData
      : {};

  let signatureUrl = null;
  if (data.signatureDataUrl) {
    signatureUrl = await persistSignatureDataUrl(tenantId, tenant.slug, data.signatureDataUrl);
  } else if (data.signatureUrl && String(data.signatureUrl).startsWith('/uploads/')) {
    signatureUrl = String(data.signatureUrl);
  }

  const totalAmount = toNullableFloat(data.totalAmount);
  const paymentMethod = VALID_PAYMENT_METHODS.has(String(data.paymentMethod || '').toUpperCase())
    ? String(data.paymentMethod).toUpperCase()
    : 'TO_DEFINE';

  const quoteDate =
    data.quoteDate && /^\d{4}-\d{2}-\d{2}$/.test(String(data.quoteDate).trim())
      ? String(data.quoteDate).trim()
      : getTodayIsoBrt();

  const normalizedPayload = {
    customerName: String(data.customerName || '').trim() || 'Rascunho sem cliente',
    customerDocument: data.customerDocument ? String(data.customerDocument).trim() : null,
    customerPhone: data.customerPhone ? String(data.customerPhone).trim() : null,
    customerEmail: data.customerEmail ? String(data.customerEmail).trim().toLowerCase() : null,
    addressCep: data.addressCep ? String(data.addressCep).trim() : null,
    addressCity: data.addressCity ? String(data.addressCity).trim() : null,
    addressState: data.addressState ? String(data.addressState).trim().toUpperCase().slice(0, 2) : null,
    addressStreet: data.addressStreet ? String(data.addressStreet).trim() : null,
    addressNumber: data.addressNumber ? String(data.addressNumber).trim() : null,
    addressDistrict: data.addressDistrict ? String(data.addressDistrict).trim() : null,
    selectedServices: cleanServices,
    linearMeters: toNullableFloat(data.linearMeters),
    cubicMeters: toNullableFloat(data.cubicMeters),
    selectedEquipment: cleanEquipment,
    notes: data.notes ? String(data.notes).trim() : null,
    totalAmount,
    paymentMethod,
    professionalId: verifiedProfessionalId,
    professionalName: resolvedProfessionalName,
    signatureUrl,
    referralSource: data.referralSource ? String(data.referralSource).trim() : null,
    attachments: cleanAttachments,
    customFieldsData: cleanCustomFields
  };

  const finalStatus = resolveQuoteStatus(
    data.status,
    { ...normalizedPayload, customerName: String(data.customerName || '').trim() },
    salesConfig
  );

  const dbPayload = {
    status: finalStatus,
    quoteDate,
    clientId: verifiedClientId,
    customerName: normalizedPayload.customerName,
    customerDocument: normalizedPayload.customerDocument,
    customerPhone: normalizedPayload.customerPhone,
    customerEmail: normalizedPayload.customerEmail,
    addressCep: normalizedPayload.addressCep,
    addressCity: normalizedPayload.addressCity,
    addressState: normalizedPayload.addressState,
    addressStreet: normalizedPayload.addressStreet,
    addressNumber: normalizedPayload.addressNumber,
    addressDistrict: normalizedPayload.addressDistrict,
    selectedServices: JSON.stringify(normalizedPayload.selectedServices),
    linearMeters: normalizedPayload.linearMeters,
    cubicMeters: normalizedPayload.cubicMeters,
    selectedEquipment: JSON.stringify(normalizedPayload.selectedEquipment),
    notes: normalizedPayload.notes,
    totalAmount: normalizedPayload.totalAmount,
    paymentMethod: normalizedPayload.paymentMethod,
    professionalId: normalizedPayload.professionalId,
    professionalName: normalizedPayload.professionalName,
    signatureUrl: normalizedPayload.signatureUrl,
    referralSource: normalizedPayload.referralSource,
    attachments: JSON.stringify(normalizedPayload.attachments),
    customFieldsData: JSON.stringify(normalizedPayload.customFieldsData)
  };

  if (data.id) {
    const owned = await prisma.salesQuote.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true, status: true, billingDocumentId: true }
    });
    if (!owned) {
      throw new Error('Orçamento não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.salesQuote.update({
      where: { id: owned.id },
      data: dbPayload
    });
    if (owned.billingDocumentId && owned.status !== finalStatus) {
      await syncLinkedBillingForQuote(tenantId, owned.billingDocumentId, finalStatus);
    }
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
    return formatQuoteRecord(updated);
  }

  // Geração de código alfanumérico único de 4 dígitos por empresa (ex: 9X1T, sem '#')
  const created = await prisma.$transaction(async (tx) => {
    const last = await tx.salesQuote.findFirst({
      where: { tenantId },
      orderBy: { codeNumber: 'desc' },
      select: { codeNumber: true }
    });
    const nextNum = (last?.codeNumber || 0) + 1;

    let code = generateRandomQuoteCode();
    for (let attempt = 0; attempt < 35; attempt += 1) {
      const exists = await tx.salesQuote.findFirst({
        where: { tenantId, code },
        select: { id: true }
      });
      if (!exists) break;
      code = generateRandomQuoteCode();
    }

    return tx.salesQuote.create({
      data: {
        tenantId,
        codeNumber: nextNum,
        code,
        ...dbPayload
      }
    });
  });

  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
  return formatQuoteRecord(created);
}

async function syncLinkedBillingForQuote(tenantId, billingDocumentId, nextQuoteStatus) {
  if (!billingDocumentId) return;
  const st = String(nextQuoteStatus || '').toUpperCase();
  if (st === 'FINALIZED') {
    const res = await prisma.documentSubmission.updateMany({
      where: { id: String(billingDocumentId), tenantId, status: { not: 'PAID' } },
      data: { status: 'PAID' }
    });
    if (res.count > 0) {
      realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    }
  } else if (st === 'IN_PROGRESS') {
    const res = await prisma.documentSubmission.updateMany({
      where: { id: String(billingDocumentId), tenantId, status: { in: ['PAID', 'REVIEWED'] } },
      data: { status: 'OPEN' }
    });
    if (res.count > 0) {
      realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
    }
  }
}

async function updateSalesQuoteStatus(tenantId, quoteId, status) {
  const nextStatus = String(status || '').toUpperCase();
  if (!VALID_QUOTE_STATUSES.has(nextStatus)) {
    throw new Error('Status inválido. Use Em andamento, Finalizados ou Rascunho.');
  }
  const owned = await prisma.salesQuote.findFirst({
    where: { id: String(quoteId), tenantId }
  });
  if (!owned) {
    throw new Error('Orçamento não encontrado ou sem permissão.');
  }
  const updated = await prisma.salesQuote.update({
    where: { id: owned.id },
    data: { status: nextStatus }
  });
  if (owned.billingDocumentId) {
    await syncLinkedBillingForQuote(tenantId, owned.billingDocumentId, nextStatus);
  }
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
  return formatQuoteRecord(updated);
}

async function duplicateSalesQuote(tenantId, tenant, quoteId) {
  const original = await prisma.salesQuote.findFirst({
    where: { id: String(quoteId), tenantId }
  });
  if (!original) {
    throw new Error('Orçamento não encontrado ou sem permissão.');
  }

  const parsed = formatQuoteRecord(original);
  return createOrUpdateSalesQuote(tenantId, tenant, {
    ...parsed,
    id: undefined,
    quoteDate: getTodayIsoBrt(),
    status: parsed.status === 'DRAFT' ? 'DRAFT' : 'IN_PROGRESS',
    signatureUrl: null, // Nova venda exige nova assinatura do contratante
    signatureDataUrl: null
  });
}

async function deleteSalesQuote(tenantId, quoteId) {
  const res = await prisma.salesQuote.deleteMany({
    where: { id: String(quoteId), tenantId }
  });
  if (res.count === 0) {
    throw new Error('Orçamento não encontrado ou sem permissão.');
  }
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
  return { deleted: true };
}

async function buildQuotePdfBuffer(tenant, quoteId) {
  const quote = await getSalesQuoteById(tenant.id, quoteId);
  if (!quote) {
    throw new Error('Orçamento não encontrado ou sem permissão.');
  }

  const [allServices, allEquipment] = await Promise.all([
    prisma.serviceItem.findMany({ where: { tenantId: tenant.id, active: true }, orderBy: { name: 'asc' } }),
    prisma.equipment.findMany({ where: { tenantId: tenant.id, active: true }, orderBy: { name: 'asc' } })
  ]);

  const salesConfig = getSalesQuoteConfig(tenant);
  const buffer = await generateSalesQuotePdf({
    tenant,
    quote,
    allServices,
    allEquipment,
    salesConfig
  });

  const codeClean = String(quote.code || '0000').replace('#', '');
  const fileName = `Orcamento_${codeClean}_${sanitizeFileSlug(quote.customerName)}.pdf`;
  return { quote, buffer, fileName };
}

function sanitizeUploadFileUrl(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  if (str.startsWith('/uploads/') && !str.includes('..') && !str.includes('\\')) {
    return str;
  }
  return null;
}

async function convertQuoteToBilling(tenantId, quoteId, options = {}) {
  const quote = await getSalesQuoteById(tenantId, quoteId);
  if (!quote) {
    throw new Error('Orçamento não encontrado ou sem permissão.');
  }

  let resolvedDueDate;
  if (options.dueDate === undefined) {
    resolvedDueDate = quote.quoteDate || getTodayIsoBrt();
  } else if (options.dueDate === null || String(options.dueDate).trim() === '') {
    resolvedDueDate = null;
  } else {
    const cleanDate = String(options.dueDate).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      throw new Error('Data de vencimento inválida. Use o formato YYYY-MM-DD.');
    }
    resolvedDueDate = cleanDate;
  }

  const nfFileUrl = sanitizeUploadFileUrl(options.nfFileUrl);
  const nfFileName = nfFileUrl && options.nfFileName ? String(options.nfFileName).trim().slice(0, 180) : null;
  const nfMimeType = nfFileUrl && options.nfMimeType ? String(options.nfMimeType).trim().slice(0, 120) : null;

  const boletoFileUrl = sanitizeUploadFileUrl(options.boletoFileUrl);
  const boletoFileName =
    boletoFileUrl && options.boletoFileName ? String(options.boletoFileName).trim().slice(0, 180) : null;
  const boletoMimeType =
    boletoFileUrl && options.boletoMimeType ? String(options.boletoMimeType).trim().slice(0, 120) : null;

  const docType =
    nfFileUrl && boletoFileUrl
      ? 'NF_BOLETO'
      : nfFileUrl
      ? 'NF'
      : boletoFileUrl
      ? 'BOLETO'
      : 'OUTRO';

  const serviceSummary =
    Array.isArray(quote.selectedServices) && quote.selectedServices.length > 0
      ? quote.selectedServices.map((s) => s.name || s).join(', ')
      : 'Serviços';

  const title = `Orçamento ${quote.code} — ${serviceSummary}`.slice(0, 140);
  const createdBilling = await billingService.createOrUpdateBilling(tenantId, {
    clientId: quote.clientId || null,
    title,
    customerName: quote.customerName,
    customerDocument: quote.customerDocument || null,
    customerPhone: quote.customerPhone || '',
    customerEmail: quote.customerEmail || null,
    amount: quote.totalAmount ?? null,
    dueDate: resolvedDueDate,
    docType,
    nfFileUrl,
    nfFileName,
    nfMimeType,
    boletoFileUrl,
    boletoFileName,
    boletoMimeType,
    status: quote.totalAmount && quote.totalAmount > 0 ? 'OPEN' : 'DRAFT',
    notes: [
      `Gerado a partir da venda ${quote.code}.`,
      quote.notes ? `Obs: ${quote.notes}` : ''
    ]
      .filter(Boolean)
      .join('\n')
  });

  await prisma.salesQuote.update({
    where: { id: quote.id },
    data: { billingDocumentId: createdBilling.id }
  });

  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'sales' });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'document' });
  return { billing: createdBilling, quoteCode: quote.code };
}

async function sendSalesQuoteViaWhatsApp(tenant, quoteId) {
  const { quote, buffer, fileName } = await buildQuotePdfBuffer(tenant, quoteId);
  const phone = normalizePhoneDigits(quote.customerPhone);
  if (!phone || phone.length < 12) {
    throw new Error('Este orçamento não possui um telefone WhatsApp válido.');
  }

  const session = await prisma.tenantWhatsAppSession.findFirst({
    where: { tenantId: tenant.id, status: 'CONNECTED' },
    orderBy: { updatedAt: 'desc' }
  });

  const overrideCfg = whatsappSyncService.getTenantEvolutionConfig(tenant);
  const instanceName = session?.instanceName || whatsappSyncService.getDefaultInstanceName(tenant);
  if (!instanceName) {
    throw new Error('WhatsApp da empresa não está conectado. Conecte em Configurações → Sincronização.');
  }

  const amountStr =
    Number.isFinite(Number(quote.totalAmount)) && Number(quote.totalAmount) > 0
      ? Number(quote.totalAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '';

  const rawCaption = amountStr
    ? `Olá, ${quote.customerName}! Segue o orçamento ${quote.code} no valor de ${amountStr}. Qualquer dúvida, é só chamar por aqui.`
    : `Olá, ${quote.customerName}! Segue o orçamento ${quote.code}. Qualquer dúvida, é só chamar por aqui.`;
  const caption = humanizeWhatsAppReply(rawCaption);
  const dataUri = `data:application/pdf;base64,${buffer.toString('base64')}`;

  await evolutionClient.sendMediaMessage(instanceName, phone, dataUri, caption, 'document', overrideCfg, {
    isBase64: true,
    mimetype: 'application/pdf',
    fileName
  });

  await prisma.salesQuote.update({
    where: { id: quote.id },
    data: { sentWhatsAppAt: new Date() }
  });
  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'sales' });

  return { sent: true, phone, fileName };
}

async function sendSalesQuoteViaEmail(tenant, quoteId) {
  const { quote, buffer, fileName } = await buildQuotePdfBuffer(tenant, quoteId);
  const email = String(quote.customerEmail || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Este orçamento não possui um e-mail válido preenchido.');
  }

  const apiKey = String(process.env.RESEND_API_KEY || leadNotifications?.resendApiKey || '').trim();
  const amountStr =
    Number.isFinite(Number(quote.totalAmount)) && Number(quote.totalAmount) > 0
      ? Number(quote.totalAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '';

  const subject = `Orçamento ${quote.code} — ${tenant.name}`;

  if (!apiKey) {
    return {
      sent: false,
      fallbackMailto: true,
      email,
      subject,
      fileName,
      body: `Olá, ${quote.customerName}!\n\nSegue em anexo o orçamento ${quote.code}${amountStr ? ` no valor de ${amountStr}` : ''}.\n\nQualquer dúvida, estamos à disposição.\n${tenant.name}`
    };
  }

  const from = String(process.env.NEO_EMAIL_FROM || leadNotifications?.emailFrom || 'NEO <contato@useneo.tech>').trim();
  const html = `
    <div style="font-family: Arial, sans-serif; color: #18181b; max-width: 560px; margin: 0 auto; line-height: 1.5;">
      <h2 style="margin-bottom: 8px;">${tenant.name}</h2>
      <p>Olá, <strong>${quote.customerName}</strong>!</p>
      <p>Segue em anexo o PDF do seu orçamento <strong>${quote.code}</strong>${amountStr ? ` no valor total de <strong>${amountStr}</strong>` : ''}.</p>
      <p style="color: #52525b; font-size: 13px;">Qualquer dúvida ou ajuste, é só responder por aqui ou falar com nossa equipe.</p>
    </div>
  `;

  await axios.post(
    'https://api.resend.com/emails',
    {
      from,
      to: [email],
      subject,
      html,
      attachments: [
        {
          filename: fileName,
          content: buffer.toString('base64')
        }
      ]
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      timeout: 15000
    }
  );

  await prisma.salesQuote.update({
    where: { id: quote.id },
    data: { sentEmailAt: new Date() }
  });
  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'sales' });

  return { sent: true, fallbackMailto: false, email, fileName };
}

async function generateTenantPixQr(tenant, { amount = null, code = '' } = {}) {
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const pixKey = String(storeInfo.pixKey || '').trim();
  if (!pixKey) {
    return {
      configured: false,
      pixKey: '',
      pixKeyType: '',
      brCode: '',
      qrDataUrl: '',
      merchantName: tenant.name
    };
  }

  const merchantName = storeInfo.pixMerchantName || tenant.name || 'EMPRESA';
  const merchantCity = storeInfo.pixMerchantCity || storeInfo.locations?.[0]?.city || 'BRASIL';
  const txid = code ? `ORC${String(code).replace(/[^A-Za-z0-9]/g, '')}` : '***';

  const { brCode, qrDataUrl } = await generatePixQrDataUrl({
    pixKey,
    pixKeyType: storeInfo.pixKeyType || '',
    merchantName,
    merchantCity,
    amount: toNullableFloat(amount),
    txid
  });

  return {
    configured: true,
    pixKey,
    pixKeyType: storeInfo.pixKeyType || '',
    merchantName,
    merchantCity,
    brCode,
    qrDataUrl
  };
}

function phoneVariantsBr(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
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

const QUOTE_STATUS_LABELS = {
  IN_PROGRESS: 'Em andamento',
  FINALIZED: 'Finalizado',
  DRAFT: 'Rascunho'
};

const PAYMENT_METHOD_LABELS = {
  TO_DEFINE: 'A definir',
  CASH: 'Dinheiro',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de Crédito',
  DEBIT_CARD: 'Cartão de Débito',
  BOLETO: 'Boleto'
};

async function findCustomerOwnedQuotes(tenantId, customerPhone, { limit = 5 } = {}) {
  const variants = phoneVariantsBr(customerPhone);
  if (!tenantId || variants.length === 0) return [];

  const matchedClients = await prisma.client.findMany({
    where: {
      tenantId,
      OR: [{ linkedContactPhone: { in: variants } }, { phone: { in: variants } }]
    },
    select: { id: true }
  });
  const clientIds = matchedClients.map((c) => c.id);

  const rawQuotes = await prisma.salesQuote.findMany({
    where: {
      tenantId,
      status: { not: 'DRAFT' },
      OR: [
        { customerPhone: { in: variants } },
        ...(clientIds.length > 0 ? [{ clientId: { in: clientIds } }] : [])
      ]
    },
    orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }],
    take: limit
  });

  return rawQuotes.map(formatQuoteRecord);
}

/**
 * Monta resumo enxuto dos orçamentos/vendas reais deste cliente para o contexto da IA.
 */
async function buildCustomerQuotesContext(tenant, customerPhone) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('sales')) return '';

  const quotes = await findCustomerOwnedQuotes(tenant.id, customerPhone, { limit: 4 });
  if (quotes.length === 0) return '';

  const lines = quotes.map((q) => {
    const services = Array.isArray(q.selectedServices) && q.selectedServices.length > 0
      ? q.selectedServices.map((s) => s.name || s).filter(Boolean).join(', ')
      : 'Serviços';
    const amountStr =
      Number.isFinite(Number(q.totalAmount)) && Number(q.totalAmount) > 0
        ? Number(q.totalAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        : 'valor a confirmar';
    const statusLabel = QUOTE_STATUS_LABELS[q.status] || q.status;
    const payLabel = PAYMENT_METHOD_LABELS[q.paymentMethod] || q.paymentMethod || 'A definir';
    const [y, m, d] = String(q.quoteDate || '').split('-');
    const brDate = d && m && y ? `${d}/${m}/${y}` : q.quoteDate;
    return `- [ID: ${q.id}] Orçamento #${q.code} | Data: ${brDate} | Status: ${statusLabel} | Valor: ${amountStr} | Pagamento: ${payLabel} | Itens: ${services}`;
  });

  return [
    '=== ORÇAMENTOS / VENDAS REAIS DESTE CLIENTE ===',
    ...lines,
    'Se o cliente perguntar sobre status, valor ou itens de um orçamento acima, responda diretamente com os dados exatos.',
    'Se o cliente pedir para receber ou reenviar o PDF de um orçamento acima, confirme o envio com simpatia e adicione no final a tag oculta: [SEND_QUOTE_PDF:{"quoteId":"ID_EXATO"}]'
  ].join('\n');
}

/**
 * Envia o PDF de um orçamento pertencente EXCLUSIVAMENTE a este cliente e tenant (Multi-Tenant + Anti-IDOR).
 */
async function sendOwnedSalesQuotePdfForCustomer(
  tenant,
  customerPhone,
  { quoteId = '', code = '', instanceName = null, overrideCfg = null } = {}
) {
  const owned = await findCustomerOwnedQuotes(tenant.id, customerPhone, { limit: 10 });
  if (owned.length === 0) {
    return { sent: false, reason: 'not_found' };
  }

  const cleanCode = String(code || '').replace(/^#/, '').trim().toUpperCase();
  let target = null;
  if (quoteId) {
    target = owned.find((q) => q.id === String(quoteId).trim()) || null;
  }
  if (!target && cleanCode) {
    target = owned.find((q) => String(q.code || '').replace(/^#/, '').toUpperCase() === cleanCode) || null;
  }
  if (!target && owned.length === 1) {
    target = owned[0];
  }
  if (!target) {
    return { sent: false, reason: 'ambiguous_or_unauthorized' };
  }

  const { quote, buffer, fileName } = await buildQuotePdfBuffer(tenant, target.id);
  const amountStr =
    Number.isFinite(Number(quote.totalAmount)) && Number(quote.totalAmount) > 0
      ? Number(quote.totalAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '';
  const caption = amountStr
    ? `Segue o PDF do orçamento *#${quote.code}* (${amountStr}) ☝️`
    : `Segue o PDF do orçamento *#${quote.code}* ☝️`;

  if (instanceName) {
    const targetPhone = normalizePhoneDigits(customerPhone);
    const dataUri = `data:application/pdf;base64,${buffer.toString('base64')}`;
    await evolutionClient.sendMediaMessage(instanceName, targetPhone, dataUri, caption, 'document', overrideCfg, {
      isBase64: true,
      mimetype: 'application/pdf',
      fileName
    });

    await prisma.salesQuote.update({
      where: { id: quote.id },
      data: { sentWhatsAppAt: new Date() }
    });
    await prisma.chatMessage
      .create({
        data: {
          tenantId: tenant.id,
          customerPhone: targetPhone,
          role: 'model',
          content: `📎 Orçamento enviado: ${fileName}`,
          mediaType: 'document',
          metadata: JSON.stringify({ quoteId: quote.id, quoteCode: quote.code, fileName })
        }
      })
      .catch(() => {});
    realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'sales' });
    realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { customerPhone: targetPhone });
  }

  return {
    sent: Boolean(instanceName),
    prepared: true,
    quoteId: quote.id,
    quoteCode: quote.code,
    fileName,
    pdfBytes: buffer.length
  };
}

module.exports = {
  DEFAULT_SALES_QUOTE_CONFIG,
  normalizeSalesQuoteConfig,
  getSalesQuoteConfig,
  listSalesQuotes,
  getSalesQuoteById,
  createOrUpdateSalesQuote,
  updateSalesQuoteStatus,
  duplicateSalesQuote,
  deleteSalesQuote,
  buildQuotePdfBuffer,
  generateSalesSummaryReportPdf,
  convertQuoteToBilling,
  sendSalesQuoteViaWhatsApp,
  sendSalesQuoteViaEmail,
  generateTenantPixQr,
  buildCustomerQuotesContext,
  sendOwnedSalesQuotePdfForCustomer
};
