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
const emailService = require('../notifications/emailService');
const {
  resolveTenantContactEmail,
  resolveTenantPublicLogoUrl,
  renderTenantEmailTemplate
} = require('../notifications/emailTemplate');

const UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

const VALID_QUOTE_STATUSES = new Set(['IN_PROGRESS', 'FINALIZED', 'DRAFT']);
const VALID_PAYMENT_METHODS = new Set(['TO_DEFINE', 'CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BOLETO']);
const VALID_FIELD_WIDTHS = new Set(['full', 'two_thirds', 'half', 'third']);
const CORE_LOCKED_FIELDS = new Set(['customerName', 'totalAmount']);
const DEFAULT_PAYMENT_METHOD_OPTIONS = ['A definir', 'Dinheiro', 'PIX', 'Cartão de Crédito', 'Cartão de Débito', 'Boleto'];
const DEFAULT_REFERRAL_SOURCE_OPTIONS = ['Facebook', 'Instagram', 'Google', 'Cartão/Panfleto', 'Indicação'];

const PAYMENT_LABEL_TO_ENUM = new Map([
  ['a definir', 'TO_DEFINE'],
  ['dinheiro', 'CASH'],
  ['pix', 'PIX'],
  ['cartão de crédito', 'CREDIT_CARD'],
  ['cartao de credito', 'CREDIT_CARD'],
  ['cartão de débito', 'DEBIT_CARD'],
  ['cartao de debito', 'DEBIT_CARD'],
  ['boleto', 'BOLETO']
]);

const DEFAULT_SALES_QUOTE_CONFIG = {
  includePhotoAttachmentsInPdf: true,
  fields: {
    customerName: { enabled: true, required: true, label: 'Nome do cliente / empresa', order: 1, width: 'two_thirds', aiQuestion: '' },
    quoteDate: { enabled: true, required: false, label: 'Data', order: 2, width: 'third', aiQuestion: '' },
    customerPhone: { enabled: true, required: false, label: 'Telefone WhatsApp', order: 3, width: 'third', aiQuestion: '' },
    cpfCnpj: { enabled: true, required: false, label: 'CPF/CNPJ', order: 10, width: 'third', aiQuestion: '' },
    email: { enabled: true, required: false, label: 'E-mail', order: 20, width: 'third', aiQuestion: '' },
    address: { enabled: true, required: false, label: 'Endereço completo', order: 30, width: 'full', aiQuestion: '' },
    servicesChecklist: { enabled: true, required: false, label: 'Serviços', order: 10, width: 'full', aiQuestion: '' },
    linearMeters: { enabled: true, required: false, label: 'Total de metros lineares', order: 20, width: 'half', aiQuestion: '' },
    cubicMeters: { enabled: true, required: false, label: 'Total de metros cúbicos', order: 30, width: 'half', aiQuestion: '' },
    equipment: { enabled: true, required: false, label: 'Equipamentos utilizados', order: 40, width: 'full', aiQuestion: '' },
    notes: { enabled: true, required: false, label: 'Observações', order: 50, width: 'full', aiQuestion: '' },
    totalAmount: { enabled: true, required: true, label: 'Valor Total (R$)', order: 1, width: 'half', aiQuestion: '' },
    professional: { enabled: true, required: false, label: 'Profissional', order: 10, width: 'half', aiQuestion: '' },
    paymentMethod: {
      enabled: true,
      required: false,
      label: 'Forma de pagamento',
      order: 20,
      width: 'full',
      options: [...DEFAULT_PAYMENT_METHOD_OPTIONS],
      aiQuestion: ''
    },
    pixQrCode: { enabled: true, required: false, label: 'QR Code & Chave PIX', order: 30, width: 'full', aiQuestion: '' },
    clientSignature: { enabled: true, required: false, label: 'Assinatura do contratante', order: 40, width: 'full', aiQuestion: '' },
    referralSource: {
      enabled: true,
      required: false,
      label: 'Como você nos encontrou?',
      order: 50,
      width: 'full',
      options: [...DEFAULT_REFERRAL_SOURCE_OPTIONS],
      aiQuestion: ''
    },
    attachments: { enabled: true, required: false, label: 'Anexos', order: 10, width: 'full', aiQuestion: '' }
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

function normalizeFieldOptions(rawOptions, fallbackOptions = null) {
  if (Array.isArray(rawOptions)) {
    const cleaned = rawOptions
      .map((o) => String(o || '').trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 30);
    if (cleaned.length > 0) return cleaned;
  }
  return Array.isArray(fallbackOptions) ? [...fallbackOptions] : undefined;
}

function normalizeSalesQuoteConfig(rawCfg = {}) {
  const cfg = rawCfg && typeof rawCfg === 'object' ? rawCfg : {};
  const rawFields = cfg.fields && typeof cfg.fields === 'object' ? cfg.fields : {};
  const fields = {};

  for (const [key, def] of Object.entries(DEFAULT_SALES_QUOTE_CONFIG.fields)) {
    const incoming = rawFields[key] && typeof rawFields[key] === 'object' ? rawFields[key] : {};
    const parsedOrder = Number(incoming.order);
    const isCoreLocked = CORE_LOCKED_FIELDS.has(key);
    const normalizedField = {
      enabled: isCoreLocked ? true : incoming.enabled === undefined ? def.enabled : Boolean(incoming.enabled),
      required: isCoreLocked ? true : incoming.required === undefined ? def.required : Boolean(incoming.required),
      label: String(incoming.label || def.label).trim().slice(0, 80) || def.label,
      order: incoming.order !== undefined && Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : def.order,
      width: VALID_FIELD_WIDTHS.has(incoming.width) ? incoming.width : def.width,
      aiQuestion: String(incoming.aiQuestion || '').trim().slice(0, 240)
    };
    const options = normalizeFieldOptions(incoming.options, def.options || null);
    if (options !== undefined) {
      normalizedField.options = options;
    }
    fields[key] = normalizedField;
  }

  const validTabs = new Set(['client', 'service', 'payment']);
  const validTypes = new Set(['text', 'number', 'textarea', 'select', 'checkbox']);
  const customFields = Array.isArray(cfg.customFields)
    ? cfg.customFields
        .filter((f) => f && typeof f === 'object' && String(f.label || '').trim())
        .slice(0, 30)
        .map((f, idx) => {
          const type = validTypes.has(f.type) ? f.type : 'text';
          const parsedOrder = Number(f.order);
          const defaultWidth = type === 'textarea' || type === 'checkbox' ? 'full' : 'half';
          return {
            id: String(f.id || `cf_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `cf_${idx + 1}`,
            label: String(f.label).trim().slice(0, 80),
            tab: validTabs.has(f.tab) ? f.tab : 'service',
            type,
            enabled: f.enabled !== false,
            order: f.order !== undefined && Number.isFinite(parsedOrder) ? Math.round(parsedOrder) : (idx + 1) * 10,
            width: VALID_FIELD_WIDTHS.has(f.width) ? f.width : defaultWidth,
            placeholder: String(f.placeholder || '').trim().slice(0, 120),
            options: Array.isArray(f.options)
              ? f.options.map((o) => String(o || '').trim().slice(0, 80)).filter(Boolean).slice(0, 30)
              : [],
            required: Boolean(f.required),
            showInPdf: f.showInPdf !== false,
            aiQuestion: String(f.aiQuestion || '').trim().slice(0, 240)
          };
        })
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

function buildAiQuotePromptGuidance(tenant) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('sales')) return '';

  const toolGovernanceService = require('../ai/toolGovernanceService');
  if (toolGovernanceService.getEffectiveModeForToolKey(tenant, 'create_quote') === 'OFF') {
    return '';
  }

  const cfg = getSalesQuoteConfig(tenant);
  const items = [];
  let seq = 0;

  for (const [key, field] of Object.entries(cfg.fields || {})) {
    if (!field || field.enabled === false) continue;
    const aiQuestion = String(field.aiQuestion || '').trim();
    if (!aiQuestion) continue;
    items.push({
      seq: seq++,
      order: Number.isFinite(Number(field.order)) ? Number(field.order) : 999,
      label: String(field.label || key).trim(),
      required: Boolean(field.required),
      aiQuestion,
      options: Array.isArray(field.options)
        ? field.options.map((o) => String(o || '').trim()).filter(Boolean)
        : []
    });
  }

  for (const cf of Array.isArray(cfg.customFields) ? cfg.customFields : []) {
    if (!cf || cf.enabled === false) continue;
    const aiQuestion = String(cf.aiQuestion || '').trim();
    if (!aiQuestion) continue;
    items.push({
      seq: seq++,
      order: Number.isFinite(Number(cf.order)) ? Number(cf.order) : 999,
      label: String(cf.label || cf.id).trim(),
      required: Boolean(cf.required),
      aiQuestion,
      options: Array.isArray(cf.options)
        ? cf.options.map((o) => String(o || '').trim()).filter(Boolean)
        : []
    });
  }

  if (items.length === 0) return '';

  items.sort((a, b) => a.order - b.order || a.seq - b.seq);

  const lines = items.map((item) => {
    const reqTag = item.required ? ' [Obrigatório]' : '';
    const optTag = item.options.length > 0 ? ` (Opções: ${item.options.join(', ')})` : '';
    return `- ${item.label}${reqTag}: ${item.aiQuestion}${optTag}`;
  });

  return [
    '# PERGUNTAS PARA COLETA DE ORÇAMENTO (CAMPOS ATIVOS)',
    'Antes de acionar `criar_orcamento`, colete naturalmente com o cliente os seguintes campos configurados para esta empresa:',
    ...lines
  ].join('\n');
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
    if (f.cpfCnpj?.enabled !== false && f.cpfCnpj?.required && !String(payload.customerDocument || '').trim()) {
      missingRequired = true;
    }
    if (f.email?.enabled !== false && f.email?.required && !String(payload.customerEmail || '').trim()) {
      missingRequired = true;
    }
    if (f.address?.enabled !== false && f.address?.required && !String(payload.addressStreet || '').trim()) {
      missingRequired = true;
    }
    if (
      f.servicesChecklist?.enabled !== false &&
      f.servicesChecklist?.required &&
      (!Array.isArray(payload.selectedServices) || payload.selectedServices.length === 0)
    ) {
      missingRequired = true;
    }
    if (f.linearMeters?.enabled !== false && f.linearMeters?.required) {
      const lm = toNullableFloat(payload.linearMeters);
      if (lm === null || lm <= 0) {
        missingRequired = true;
      }
    }
    if (f.cubicMeters?.enabled !== false && f.cubicMeters?.required) {
      const cm = toNullableFloat(payload.cubicMeters);
      if (cm === null || cm <= 0) {
        missingRequired = true;
      }
    }
    if (
      f.equipment?.enabled !== false &&
      f.equipment?.required &&
      (!Array.isArray(payload.selectedEquipment) || payload.selectedEquipment.length === 0)
    ) {
      missingRequired = true;
    }
    if (f.notes?.enabled !== false && f.notes?.required && !String(payload.notes || '').trim()) {
      missingRequired = true;
    }
    if (f.professional?.enabled !== false && f.professional?.required && !String(payload.professionalName || '').trim()) {
      missingRequired = true;
    }
    if (f.paymentMethod?.enabled !== false && f.paymentMethod?.required) {
      const pm = String(payload.paymentMethod || '').trim();
      if (!pm || pm.toUpperCase() === 'TO_DEFINE' || pm.toLowerCase() === 'a definir') {
        missingRequired = true;
      }
    }
    if (
      f.clientSignature?.enabled !== false &&
      f.clientSignature?.required &&
      !String(payload.signatureUrl || payload.signatureDataUrl || '').trim()
    ) {
      missingRequired = true;
    }
    if (f.referralSource?.enabled !== false && f.referralSource?.required && !String(payload.referralSource || '').trim()) {
      missingRequired = true;
    }
    if (
      f.attachments?.enabled !== false &&
      f.attachments?.required &&
      (!Array.isArray(payload.attachments) || payload.attachments.length === 0)
    ) {
      missingRequired = true;
    }
  }

  if (!missingRequired && Array.isArray(salesConfig?.customFields)) {
    const cfData = payload.customFieldsData && typeof payload.customFieldsData === 'object' ? payload.customFieldsData : {};
    for (const cf of salesConfig.customFields) {
      if (cf && cf.enabled !== false && cf.required) {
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

function normalizePaymentMethod(rawValue, salesConfig) {
  const raw = String(rawValue || '').trim();
  if (!raw) return 'TO_DEFINE';

  const upper = raw.toUpperCase();
  if (VALID_PAYMENT_METHODS.has(upper)) return upper;

  const lower = raw.toLowerCase();
  if (PAYMENT_LABEL_TO_ENUM.has(lower)) {
    return PAYMENT_LABEL_TO_ENUM.get(lower);
  }

  const configuredOptions = Array.isArray(salesConfig?.fields?.paymentMethod?.options)
    ? salesConfig.fields.paymentMethod.options
    : [];
  for (const opt of configuredOptions) {
    const cleanOpt = String(opt || '').trim().slice(0, 60);
    if (cleanOpt && cleanOpt.toLowerCase() === lower) {
      return cleanOpt;
    }
  }

  return 'TO_DEFINE';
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
  const paymentMethod = normalizePaymentMethod(data.paymentMethod, salesConfig);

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

  const amountStr =
    Number.isFinite(Number(quote.totalAmount)) && Number(quote.totalAmount) > 0
      ? Number(quote.totalAmount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : '';

  const subject = `Orçamento ${quote.code} — ${tenant.name}`;

  if (!emailService.isEmailConfigured()) {
    return {
      sent: false,
      fallbackMailto: true,
      email,
      subject,
      fileName,
      body: `Olá, ${quote.customerName}!\n\nSegue em anexo o orçamento ${quote.code}${amountStr ? ` no valor de ${amountStr}` : ''}.\n\nQualquer dúvida, estamos à disposição.\n${tenant.name}`
    };
  }

  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const companyEmail = await resolveTenantContactEmail(tenant);
  const publicLogoUrl = resolveTenantPublicLogoUrl(tenant);

  const servicesList = Array.isArray(quote.selectedServices)
    ? quote.selectedServices.map((s) => s?.name).filter(Boolean)
    : [];
  const servicesSummary =
    servicesList.length > 0
      ? servicesList.length > 2
        ? `${servicesList.slice(0, 2).join(', ')} +${servicesList.length - 2}`
        : servicesList.join(', ')
      : '';

  const quoteDateBr = String(quote.quoteDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
    ? String(quote.quoteDate).replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$3/$2/$1')
    : '';

  const companyPhones = Array.isArray(storeInfo.contactPhones) && storeInfo.contactPhones.length > 0
    ? storeInfo.contactPhones
    : storeInfo.phone
    ? [storeInfo.phone]
    : [];

  const runtimeEmailCfg = emailService.getRuntimeConfig();

  const { html, text } = renderTenantEmailTemplate({
    tenant,
    customerName: quote.customerName,
    badgeText: `ORÇAMENTO ${quote.code}`,
    title: 'Seu orçamento está pronto',
    introText: `Segue em anexo o PDF completo do seu orçamento ${quote.code}, preparado pela equipe da ${tenant.name}.`,
    summaryRows: [
      { label: 'Código', value: quote.code },
      { label: 'Data', value: quoteDateBr },
      { label: 'Serviços', value: servicesSummary },
      { label: 'Valor total', value: amountStr || 'Sob consulta', highlight: true }
    ],
    attachmentLabel: fileName,
    companyEmail,
    companyPhones,
    companyAddress: storeInfo.address || '',
    logoUrl: publicLogoUrl,
    senderEmail: runtimeEmailCfg.senderAddress
  });

  // Envia somente o PDF real como anexo (logo carregada por URL HTTPS sem virar chip de anexo no Gmail)
  const attachments = [
    {
      filename: fileName,
      content: buffer,
      contentType: 'application/pdf'
    }
  ];

  await emailService.sendEmail({
    to: email,
    fromName: tenant.name,
    replyTo: companyEmail,
    subject,
    html,
    text,
    attachments
  });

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

function formatQuoteAddress(q) {
  if (!q) return '';
  const streetPart = [q.addressStreet, q.addressNumber].filter(Boolean).join(', ');
  const cityState = [q.addressCity, q.addressState].filter(Boolean).join(' - ');
  const parts = [
    streetPart,
    q.addressDistrict,
    cityState,
    q.addressCep ? `CEP ${q.addressCep}` : ''
  ].filter((p) => String(p || '').trim() !== '');
  return parts.join(', ');
}

function phonesMatchLastDigits(a, b) {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db || da.length < 8 || db.length < 8) return false;
  return da === db || da.slice(-9) === db.slice(-9) || da.slice(-8) === db.slice(-8);
}

function serializeQuoteForAi(quote, { linkedBilling = null, professionalMap = new Map(), salesConfig = null } = {}) {
  if (!quote) return null;
  const q = typeof quote.selectedServices === 'string' ? formatQuoteRecord(quote) : quote;
  const services = (Array.isArray(q.selectedServices) ? q.selectedServices : [])
    .map((s) => {
      if (!s) return null;
      if (typeof s === 'string') return { name: s, price: null };
      const name = String(s.name || '').trim();
      if (!name) return null;
      const p = Number(s.price);
      return { name, price: Number.isFinite(p) && p > 0 ? p : null };
    })
    .filter(Boolean);

  const equipment = (Array.isArray(q.selectedEquipment) ? q.selectedEquipment : [])
    .map((e) => (typeof e === 'string' ? e : String(e?.name || '').trim()))
    .filter(Boolean);

  const profName =
    String(q.professionalName || '').trim() ||
    (q.professionalId && professionalMap.get(q.professionalId)) ||
    null;

  const customFieldDefs = Array.isArray(salesConfig?.customFields) ? salesConfig.customFields : [];
  const customData = q.customFieldsData && typeof q.customFieldsData === 'object' ? q.customFieldsData : {};
  const customFields = Object.entries(customData)
    .map(([key, val]) => {
      const valueStr = Array.isArray(val) ? val.filter(Boolean).join(', ') : String(val ?? '').trim();
      if (!valueStr) return null;
      const def = customFieldDefs.find((f) => f && f.id === key);
      return { label: def?.label || key, value: valueStr };
    })
    .filter(Boolean);

  const attachments = Array.isArray(q.attachments) ? q.attachments : [];
  const attachmentNames = attachments.map((a) => String(a?.fileName || a?.name || '').trim()).filter(Boolean);

  const [y, m, d] = String(q.quoteDate || '').split('-');
  const quoteDateBr = d && m && y ? `${d}/${m}/${y}` : q.quoteDate || null;
  const amountNum = Number(q.totalAmount);
  const hasAmount = Number.isFinite(amountNum) && amountNum > 0;
  const totalAmountFormatted = hasAmount
    ? amountNum.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    : 'Sob consulta';
  const emailClean = String(q.customerEmail || '').trim();
  const hasEmail = Boolean(emailClean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean));

  return {
    id: q.id,
    code: String(q.code || '').replace(/^#/, ''),
    status: q.status,
    statusLabel: QUOTE_STATUS_LABELS[q.status] || q.status,
    quoteDate: q.quoteDate || null,
    quoteDateBr,
    totalAmount: hasAmount ? amountNum : null,
    totalAmountFormatted,
    paymentMethod: q.paymentMethod || 'TO_DEFINE',
    paymentMethodLabel: PAYMENT_METHOD_LABELS[q.paymentMethod] || q.paymentMethod || 'A definir',
    services,
    servicesSummary: services.map((s) => s.name).join(', ') || 'Serviços',
    professionalName: profName,
    equipment,
    linearMeters: Number(q.linearMeters) > 0 ? Number(q.linearMeters) : null,
    cubicMeters: Number(q.cubicMeters) > 0 ? Number(q.cubicMeters) : null,
    address: formatQuoteAddress(q) || null,
    notes: q.notes ? String(q.notes).trim() : null,
    customFields,
    attachmentsCount: attachments.length,
    attachmentNames,
    hasEmail,
    billingDocumentId: q.billingDocumentId || linkedBilling?.id || null,
    linkedBilling: linkedBilling
      ? {
          id: linkedBilling.id,
          title: linkedBilling.title,
          status: linkedBilling.effectiveStatus || linkedBilling.status,
          dueDate: linkedBilling.dueDate || null,
          amount: linkedBilling.amount ?? null
        }
      : null
  };
}

async function findCustomerOwnedQuotes(tenantId, customerPhone, { documentDigits = null, limit = 15 } = {}) {
  const cleanDocDigits = normalizePhoneDigits(documentDigits);
  const hasDocFilter = cleanDocDigits.length === 11 || cleanDocDigits.length === 14;
  const digits = normalizePhoneDigits(customerPhone);
  if (!tenantId || (!hasDocFilter && digits.length < 8)) return [];
  const variants = phoneVariantsBr(customerPhone);
  const variantSet = new Set(variants);

  const [allClients, allQuotes] = await Promise.all([
    prisma.client.findMany({
      where: { tenantId },
      select: { id: true, phone: true, linkedContactPhone: true, document: true }
    }),
    prisma.salesQuote.findMany({
      where: {
        tenantId,
        status: { not: 'DRAFT' }
      },
      orderBy: [{ quoteDate: 'desc' }, { createdAt: 'desc' }],
      take: 100
    })
  ]);

  if (hasDocFilter) {
    const docClientIds = new Set(
      allClients
        .filter((c) => normalizePhoneDigits(c.document) === cleanDocDigits)
        .map((c) => c.id)
    );
    const matchedByDoc = allQuotes.filter((q) => {
      if (q.clientId && docClientIds.has(q.clientId)) return true;
      return normalizePhoneDigits(q.customerDocument) === cleanDocDigits;
    });
    return matchedByDoc.slice(0, limit).map(formatQuoteRecord);
  }

  const clientIds = new Set(
    allClients
      .filter((c) => {
        const p1 = normalizePhoneDigits(c.linkedContactPhone);
        const p2 = normalizePhoneDigits(c.phone);
        return (
          (p1 && (variantSet.has(p1) || phonesMatchLastDigits(p1, digits))) ||
          (p2 && (variantSet.has(p2) || phonesMatchLastDigits(p2, digits)))
        );
      })
      .map((c) => c.id)
  );

  const matchedQuotes = allQuotes.filter((q) => {
    if (q.clientId && clientIds.has(q.clientId)) return true;
    const qp = normalizePhoneDigits(q.customerPhone);
    return Boolean(qp && (variantSet.has(qp) || phonesMatchLastDigits(qp, digits)));
  });

  return matchedQuotes.slice(0, limit).map(formatQuoteRecord);
}

/**
 * Monta resumo detalhado dos orçamentos/vendas reais deste cliente para o contexto da IA.
 */
async function buildCustomerQuotesContext(tenant, customerPhone) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('sales')) return '';

  const quotes = await findCustomerOwnedQuotes(tenant.id, customerPhone, { limit: 6 });
  if (quotes.length === 0) return '';

  const salesConfig = getSalesQuoteConfig(tenant);
  const profIds = Array.from(new Set(quotes.map((q) => q.professionalId).filter(Boolean)));
  const billingIds = Array.from(new Set(quotes.map((q) => q.billingDocumentId).filter(Boolean)));

  const [profs, billings] = await Promise.all([
    profIds.length > 0
      ? prisma.professional.findMany({
          where: { tenantId: tenant.id, id: { in: profIds } },
          select: { id: true, name: true }
        })
      : Promise.resolve([]),
    billingIds.length > 0
      ? prisma.documentSubmission.findMany({
          where: { tenantId: tenant.id, id: { in: billingIds } },
          select: { id: true, title: true, status: true, dueDate: true, amount: true }
        })
      : Promise.resolve([])
  ]);

  const profMap = new Map(profs.map((p) => [p.id, p.name]));
  const billingMap = new Map(billings.map((b) => [b.id, b]));

  const lines = quotes.map((raw) => {
    const q = serializeQuoteForAi(raw, {
      linkedBilling: raw.billingDocumentId ? billingMap.get(raw.billingDocumentId) || null : null,
      professionalMap: profMap,
      salesConfig
    });
    const extras = [];
    if (q.professionalName) extras.push(`Equipe/Resp.: ${q.professionalName}`);
    if (q.equipment.length > 0) extras.push(`Equip.: ${q.equipment.join(', ')}`);
    if (q.linearMeters) extras.push(`${q.linearMeters}m lineares`);
    if (q.cubicMeters) extras.push(`${q.cubicMeters}m³`);
    if (q.address) extras.push(`End.: ${q.address}`);
    if (q.notes) extras.push(`Obs.: ${q.notes.replace(/\s+/g, ' ')}`);
    if (q.customFields.length > 0) {
      extras.push(q.customFields.map((cf) => `${cf.label}: ${cf.value}`).join(' | '));
    }
    if (q.linkedBilling) {
      const bDue = q.linkedBilling.dueDate ? ` venc. ${q.linkedBilling.dueDate.replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$3/$2/$1')}` : '';
      extras.push(`Cobrança vinculada: ${q.linkedBilling.title}${bDue} (${q.linkedBilling.status})`);
    }
    return `- [ID: ${q.id}] Orçamento #${q.code} | Data: ${q.quoteDateBr || '-'} | Status: ${q.statusLabel} | Valor: ${q.totalAmountFormatted} | Pagamento: ${q.paymentMethodLabel} | Serviços: ${q.servicesSummary}${extras.length ? ` | ${extras.join(' | ')}` : ''}`;
  });

  return [
    '=== ORÇAMENTOS / VENDAS REAIS DESTE CLIENTE ===',
    ...lines,
    'Se o cliente perguntar sobre status, valor, serviço, equipe, equipamentos, endereço ou observações de um orçamento, responda diretamente com os dados exatos (ou chame `consultar_cobrancas_e_orcamentos`).',
    'Se o cliente pedir para receber ou reenviar o PDF de um orçamento, chame a ferramenta `enviar_orcamento_pdf` (com `code`, `quoteId` ou `amount`). Caso a ferramenta não esteja disponível nesta chamada, emita obrigatoriamente no final a tag oculta `[SEND_QUOTE_PDF:{"quoteId":"ID_EXATO","code":"CODIGO"}]`.'
  ].join('\n');
}

/**
 * Envia o PDF de um orçamento pertencente EXCLUSIVAMENTE a este cliente e tenant (Multi-Tenant + Anti-IDOR).
 * Suporta envio via WhatsApp (padrão) ou E-mail e desambiguação por quoteId, code ou amount.
 */
async function sendOwnedSalesQuotePdfForCustomer(
  tenant,
  customerPhone,
  { quoteId = '', code = '', amount = null, cpfCnpj = '', channel = 'whatsapp', instanceName = null, overrideCfg = null } = {}
) {
  const rawDocDigits = normalizePhoneDigits(cpfCnpj);
  const documentDigits = rawDocDigits.length === 11 || rawDocDigits.length === 14 ? rawDocDigits : null;
  const owned = await findCustomerOwnedQuotes(tenant.id, customerPhone, { documentDigits, limit: 15 });
  if (owned.length === 0) {
    return { sent: false, reason: 'not_found' };
  }

  const cleanCode = String(code || '').replace(/^#/, '').trim().toUpperCase();
  const parsedAmount =
    amount !== null && amount !== undefined && amount !== ''
      ? Number(String(amount).replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.'))
      : null;
  const hasAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;

  let target = null;
  if (quoteId) {
    target = owned.find((q) => q.id === String(quoteId).trim()) || null;
  }
  if (!target && cleanCode) {
    target = owned.find((q) => String(q.code || '').replace(/^#/, '').toUpperCase() === cleanCode) || null;
  }
  if (!target && hasAmount) {
    const amountMatches = owned.filter((q) => {
      const qa = Number(q.totalAmount);
      return Number.isFinite(qa) && Math.abs(qa - parsedAmount) <= 0.05;
    });
    if (amountMatches.length === 1) {
      target = amountMatches[0];
    } else if (amountMatches.length > 1) {
      // Prefere orçamento em andamento quando há duplicidade de valor (ex: um já finalizado/pago e outro em andamento)
      const openOnes = amountMatches.filter((q) => q.status === 'IN_PROGRESS');
      if (openOnes.length === 1) {
        target = openOnes[0];
      } else {
        return {
          sent: false,
          reason: 'ambiguous',
          candidates: amountMatches.map((q) => ({
            id: q.id,
            code: q.code,
            status: QUOTE_STATUS_LABELS[q.status] || q.status,
            quoteDate: q.quoteDate,
            totalAmount: q.totalAmount
          }))
        };
      }
    }
  }
  if (!target && !quoteId && !cleanCode && !hasAmount && owned.length === 1) {
    target = owned[0];
  }
  if (!target && owned.length > 1 && !quoteId && !cleanCode) {
    return {
      sent: false,
      reason: 'ambiguous',
      candidates: owned.slice(0, 5).map((q) => ({
        id: q.id,
        code: q.code,
        status: QUOTE_STATUS_LABELS[q.status] || q.status,
        quoteDate: q.quoteDate,
        totalAmount: q.totalAmount
      }))
    };
  }
  if (!target) {
    return { sent: false, reason: 'ambiguous_or_unauthorized' };
  }

  const normalizedChannel = String(channel || 'whatsapp').trim().toLowerCase();
  if (normalizedChannel === 'email') {
    const emailRes = await sendSalesQuoteViaEmail(tenant, target.id);
    if (emailRes?.fallbackMailto) {
      return {
        sent: false,
        reason: 'smtp_not_configured',
        quoteId: target.id,
        quoteCode: target.code,
        channel: 'email'
      };
    }
    return {
      sent: Boolean(emailRes?.sent),
      channel: 'email',
      email: emailRes?.email || '',
      quoteId: target.id,
      quoteCode: target.code,
      fileName: emailRes?.fileName || ''
    };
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
    channel: 'whatsapp',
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
  buildAiQuotePromptGuidance,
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
  findCustomerOwnedQuotes,
  serializeQuoteForAi,
  buildCustomerQuotesContext,
  sendOwnedSalesQuotePdfForCustomer
};
