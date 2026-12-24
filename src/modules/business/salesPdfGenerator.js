const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const prisma = require('../../database/prisma');

const FONTS_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const FONT_REGULAR = path.join(FONTS_DIR, 'IBMPlexSans-Regular.ttf');
const FONT_BOLD = path.join(FONTS_DIR, 'IBMPlexSans-Bold.ttf');
const UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');
const TENANT_ASSETS_DIR = path.join(__dirname, '..', '..', 'assets', 'tenants');
const NEO_LOGO_PATH = path.join(__dirname, '..', '..', '..', 'web', 'src', 'assets', 'brand', 'neo_cubo_logo.png');

const PAYMENT_LABELS = {
  TO_DEFINE: 'A definir',
  CASH: 'Dinheiro',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de Crédito',
  DEBIT_CARD: 'Cartão de Débito',
  BOLETO: 'Boleto'
};

const REFERRAL_OPTIONS = ['Facebook', 'Instagram', 'Google', 'Cartão/Panfleto', 'Indicação'];

function cleanQuoteCode(raw) {
  return String(raw || '').trim().replace(/^#/, '');
}

function formatPhoneBr(raw) {
  const s = String(raw || '').trim();
  if (!s) return '—';
  let digits = s.replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return s;
}

function formatDateBr(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || '____/____/________';
}

function formatMoneyBr(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatMoneyBrWithDash(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatStatusPt(status) {
  switch (String(status || '').toUpperCase()) {
    case 'FINALIZED':
      return 'Finalizado';
    case 'DRAFT':
      return 'Rascunho';
    case 'IN_PROGRESS':
    default:
      return 'Em andamento';
  }
}

async function loadUploadBuffer(tenantId, url) {
  const raw = String(url || '').trim();
  if (!raw || !raw.startsWith('/uploads/')) return null;
  const filename = path.basename(raw);
  if (!filename || filename.includes('..')) return null;

  try {
    const asset = await prisma.mediaAsset.findFirst({
      where: { filename, tenantId },
      select: { data: true, mimeType: true }
    });
    if (asset && asset.data) {
      return { buffer: Buffer.from(asset.data), mimeType: asset.mimeType };
    }
  } catch {
    // fallback para disco abaixo
  }

  try {
    const full = path.join(UPLOADS_DIR, filename);
    if (fs.existsSync(full)) {
      const ext = path.extname(filename).toLowerCase();
      const mimeType =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { buffer: fs.readFileSync(full), mimeType };
    }
  } catch {
    return null;
  }
  return null;
}

async function loadTenantLogoBuffer(tenant, storeInfo) {
  if (storeInfo?.logoUrl) {
    const fromUpload = await loadUploadBuffer(tenant.id, storeInfo.logoUrl);
    if (fromUpload) return fromUpload;
  }
  const slug = String(tenant?.slug || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (slug) {
    const localLogo = path.join(TENANT_ASSETS_DIR, slug, 'logo.png');
    if (fs.existsSync(localLogo)) {
      try {
        return { buffer: fs.readFileSync(localLogo), mimeType: 'image/png' };
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isPdfKitImageSupported(mimeType = '', buffer = null) {
  const m = String(mimeType || '').toLowerCase();
  if (m === 'image/png' || m === 'image/jpeg' || m === 'image/jpg') return true;
  if (buffer && buffer.length >= 4) {
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return isPng || isJpg;
  }
  return false;
}

function drawCheckBadge(doc, x, y, checked, size = 8.5) {
  doc.save();
  if (checked) {
    doc.fillColor('#0A0A0B').roundedRect(x, y, size, size, 2).fill();
    doc
      .strokeColor('#FFFFFF')
      .lineWidth(1.1)
      .lineCap('round')
      .lineJoin('round')
      .moveTo(x + 2, y + size * 0.52)
      .lineTo(x + size * 0.42, y + size * 0.74)
      .lineTo(x + size - 1.8, y + size * 0.28)
      .stroke();
  } else {
    doc.lineWidth(0.75).strokeColor('#CBD5E1').roundedRect(x, y, size, size, 2).stroke();
  }
  doc.restore();
}

/**
 * Ícones vetoriais minimalistas para Formas de Pagamento (9x9 pt)
 */
function drawPaymentIcon(doc, key, x, y, active) {
  const color = active ? '#0A0A0B' : '#94A3B8';
  doc.save();
  doc.strokeColor(color).fillColor(color).lineWidth(0.85).lineCap('round').lineJoin('round');

  switch (key) {
    case 'CASH': {
      // Nota / cédula
      doc.roundedRect(x, y + 1.5, 9.5, 6.2, 1.2).stroke();
      doc.circle(x + 4.75, y + 4.6, 1.4).stroke();
      break;
    }
    case 'PIX': {
      // Losango PIX minimalista
      const cx = x + 4.75;
      const cy = y + 4.6;
      doc
        .moveTo(cx, cy - 3.6)
        .lineTo(cx + 3.6, cy)
        .lineTo(cx, cy + 3.6)
        .lineTo(cx - 3.6, cy)
        .closePath()
        .stroke();
      doc.circle(cx, cy, 1.1).fill();
      break;
    }
    case 'CREDIT_CARD':
    case 'DEBIT_CARD': {
      // Cartão com tarja
      doc.roundedRect(x, y + 1.4, 9.5, 6.5, 1.2).stroke();
      doc.moveTo(x, y + 3.6).lineTo(x + 9.5, y + 3.6).stroke();
      if (key === 'DEBIT_CARD') {
        doc.rect(x + 1.6, y + 5.2, 2.4, 1.3).fill();
      } else {
        doc.circle(x + 7.2, y + 5.8, 0.9).fill();
      }
      break;
    }
    case 'BOLETO': {
      // Código de barras
      const bars = [0.6, 2.4, 4.0, 5.8, 7.6, 8.9];
      bars.forEach((bx, idx) => {
        doc.lineWidth(idx % 2 === 0 ? 1.1 : 0.65);
        doc.moveTo(x + bx, y + 1.4).lineTo(x + bx, y + 7.8).stroke();
      });
      break;
    }
    case 'TO_DEFINE':
    default: {
      // Relógio minimalista
      doc.circle(x + 4.75, y + 4.6, 3.8).stroke();
      doc.moveTo(x + 4.75, y + 2.4).lineTo(x + 4.75, y + 4.8).lineTo(x + 6.4, y + 5.6).stroke();
      break;
    }
  }
  doc.restore();
}

/**
 * Ícones vetoriais minimalistas para "Como você nos encontrou?" (9.5x9.5 pt)
 */
function drawReferralIcon(doc, opt, x, y, active, fBold) {
  const lower = String(opt || '').toLowerCase();
  doc.save();
  if (lower.includes('facebook')) {
    doc.fillColor(active ? '#1877F2' : '#CBD5E1').circle(x + 4.6, y + 4.5, 4.4).fill();
    doc.font(fBold).fontSize(6.5).fillColor('#FFFFFF').text('f', x + 3.1, y + 1.2, { lineBreak: false });
  } else if (lower.includes('instagram')) {
    doc.strokeColor(active ? '#E1306C' : '#94A3B8').lineWidth(0.95).roundedRect(x + 0.4, y + 0.4, 8.4, 8.4, 2.2).stroke();
    doc.circle(x + 4.6, y + 4.6, 2.0).stroke();
    doc.fillColor(active ? '#E1306C' : '#94A3B8').circle(x + 6.8, y + 2.3, 0.7).fill();
  } else if (lower.includes('google')) {
    doc.fillColor(active ? '#EA4335' : '#CBD5E1').circle(x + 4.6, y + 4.5, 4.4).fill();
    doc.font(fBold).fontSize(6.2).fillColor('#FFFFFF').text('G', x + 2.4, y + 1.3, { lineBreak: false });
  } else if (lower.includes('cart')) {
    doc.strokeColor(active ? '#0A0A0B' : '#94A3B8').lineWidth(0.85).roundedRect(x + 0.4, y + 1.2, 8.4, 6.6, 1.2).stroke();
    doc.moveTo(x + 2.2, y + 3.4).lineTo(x + 6.8, y + 3.4).stroke();
    doc.moveTo(x + 2.2, y + 5.4).lineTo(x + 5.4, y + 5.4).stroke();
  } else {
    // Indicação (pessoa minimalista)
    doc.strokeColor(active ? '#0A0A0B' : '#94A3B8').lineWidth(0.85);
    doc.circle(x + 4.6, y + 2.9, 1.8).stroke();
    doc.moveTo(x + 1.5, y + 8.0).quadraticCurveTo(x + 4.6, y + 5.2, x + 7.7, y + 8.0).stroke();
  }
  doc.restore();
}

/**
 * Selo discreto no rodapé inferior ("Feito com NEO")
 */
function drawNeoBottomStamp(doc, fReg, fBold, pageW, pageH) {
  const stampY = pageH - 28;
  const label = 'Feito com NEO';
  doc.save();
  doc.font(fReg).fontSize(7.5);
  const textW = doc.widthOfString(label);
  const hasNeoLogo = fs.existsSync(NEO_LOGO_PATH);
  const logoSize = hasNeoLogo ? 10 : 0;
  const gap = hasNeoLogo ? 5 : 0;
  const totalW = logoSize + gap + textW;
  const startX = (pageW - totalW) / 2;

  if (hasNeoLogo) {
    try {
      doc.opacity(0.65).image(NEO_LOGO_PATH, startX, stampY - 1, {
        fit: [logoSize, logoSize],
        align: 'center',
        valign: 'center'
      });
    } catch {
      // silencioso
    }
  }
  doc
    .opacity(1)
    .font(fReg)
    .fontSize(7.5)
    .fillColor('#9CA3AF')
    .text('Feito com ', startX + logoSize + gap, stampY, { continued: true, lineBreak: false });
  doc.font(fBold).fillColor('#6B7280').text('NEO', { lineBreak: false });
  doc.restore();
}

/**
 * Gera PDF A4 minimalista e de fácil leitura para o orçamento.
 */
async function generateSalesQuotePdf({
  tenant,
  quote,
  allServices = [],
  allEquipment = [],
  salesConfig
}) {
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const fieldsCfg = salesConfig?.fields || {};
  const isFieldEnabled = (key) => fieldsCfg[key]?.enabled !== false;
  const fieldLabel = (key, fallback) => String(fieldsCfg[key]?.label || fallback).trim();
  const displayCode = cleanQuoteCode(quote.code);

  const [logoAsset, signatureAsset] = await Promise.all([
    loadTenantLogoBuffer(tenant, storeInfo),
    quote.signatureUrl ? loadUploadBuffer(tenant.id, quote.signatureUrl) : Promise.resolve(null)
  ]);

  // Fotos anexadas para Página 2 opcional
  const rawAttachments = Array.isArray(quote.attachments) ? quote.attachments : [];
  const photoAttachments = [];
  if (salesConfig?.includePhotoAttachmentsInPdf !== false && rawAttachments.length > 0) {
    for (const att of rawAttachments) {
      if (att.mediaType === 'image' || String(att.mimeType || '').startsWith('image/')) {
        const loaded = await loadUploadBuffer(tenant.id, att.url);
        if (loaded && isPdfKitImageSupported(loaded.mimeType, loaded.buffer)) {
          photoAttachments.push({ ...att, buffer: loaded.buffer });
        }
      }
    }
  }

  const doc = new PDFDocument({
    size: 'A4',
    margin: 36,
    info: {
      Title: `Orçamento ${displayCode} - ${quote.customerName || tenant.name}`,
      Author: tenant.name || 'Neoxy.ai'
    }
  });

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const hasCustomFont = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD);
  if (hasCustomFont) {
    doc.registerFont('Regular', FONT_REGULAR);
    doc.registerFont('Bold', FONT_BOLD);
  }
  const fReg = hasCustomFont ? 'Regular' : 'Helvetica';
  const fBold = hasCustomFont ? 'Bold' : 'Helvetica-Bold';

  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const marginX = 38;
  const contentW = pageW - marginX * 2;
  const ink = '#0A0A0B';
  const bodyInk = '#27272A';
  const mutedInk = '#71717A';
  const subtleLine = '#E4E4E7';
  const softBg = '#FAFAFA';

  // =========================================================================
  // 1. CABEÇALHO MINIMALISTA (Logo à esquerda | ORÇAMENTO + Código + Data à direita)
  // =========================================================================
  let cursorY = 30;
  if (logoAsset && isPdfKitImageSupported(logoAsset.mimeType, logoAsset.buffer)) {
    try {
      doc.image(logoAsset.buffer, marginX, cursorY, { fit: [155, 56] });
    } catch {
      doc.font(fBold).fontSize(16).fillColor(ink).text(tenant.name || 'Empresa', marginX, cursorY + 12, { width: 200 });
    }
  } else {
    doc.font(fBold).fontSize(16).fillColor(ink).text(tenant.name || 'Empresa', marginX, cursorY + 10, { width: 220 });
    if (tenant.segment) {
      doc
        .font(fReg)
        .fontSize(8)
        .fillColor(mutedInk)
        .text(String(tenant.segment).slice(0, 56), marginX, cursorY + 30, { width: 220 });
    }
  }

  // Bloco direito: ORÇAMENTO + Código + Data
  const metaW = 180;
  const metaX = pageW - marginX - metaW;
  doc
    .font(fBold)
    .fontSize(15)
    .fillColor(ink)
    .text('ORÇAMENTO', metaX, cursorY + 4, { width: metaW, align: 'right', characterSpacing: 0.8 });

  const metaSub = `Código ${displayCode || '—'}  ·  ${formatDateBr(quote.quoteDate)}`;
  doc
    .font(fReg)
    .fontSize(8.8)
    .fillColor(mutedInk)
    .text(metaSub, metaX, cursorY + 25, { width: metaW, align: 'right' });

  const statusText = formatStatusPt(quote.status);
  doc
    .font(fBold)
    .fontSize(7.8)
    .fillColor('#52525B')
    .text(statusText, metaX, cursorY + 40, { width: metaW, align: 'right' });

  cursorY = 96;
  doc.save().strokeColor(subtleLine).lineWidth(0.8).moveTo(marginX, cursorY).lineTo(marginX + contentW, cursorY).stroke().restore();
  cursorY += 14;

  // =========================================================================
  // 2. DADOS DO CLIENTE (Card unificado — padrão visual NEO)
  // =========================================================================
  const drawSectionKicker = (title, y) => {
    doc
      .font(fBold)
      .fontSize(7.4)
      .fillColor(mutedInk)
      .text(String(title || '').toUpperCase(), marginX + 2, y, { characterSpacing: 0.7 });
    return y + 13;
  };

  cursorY = drawSectionKicker('Dados do cliente', cursorY);

  const clientRows = [
    [
      { label: 'Cliente', value: quote.customerName || '—', ratio: 0.64 },
      ...(isFieldEnabled('cpfCnpj') ? [{ label: 'CPF / CNPJ', value: quote.customerDocument || '—', ratio: 0.36 }] : [])
    ]
  ];
  if (isFieldEnabled('address')) {
    const streetWithNum = [quote.addressStreet, quote.addressNumber ? `Nº ${quote.addressNumber}` : '']
      .filter(Boolean)
      .join(', ');
    const cityUf = [quote.addressCity, quote.addressState].filter(Boolean).join(' - ');
    clientRows.push([
      { label: 'Endereço', value: streetWithNum || '—', ratio: 0.64 },
      { label: 'Bairro', value: quote.addressDistrict || quote.addressNeighborhood || '—', ratio: 0.36 }
    ]);
    clientRows.push([
      { label: 'Cidade / UF', value: cityUf || '—', ratio: 0.64 },
      { label: 'CEP', value: quote.addressCep || '—', ratio: 0.36 }
    ]);
  }
  clientRows.push([
    { label: 'Telefone', value: formatPhoneBr(quote.customerPhone), ratio: isFieldEnabled('email') ? 0.42 : 1 },
    ...(isFieldEnabled('email') ? [{ label: 'E-mail', value: quote.customerEmail || '—', ratio: 0.58 }] : [])
  ]);

  const rowBlockH = 27;
  const clientBoxH = clientRows.length * rowBlockH + 14;
  doc.save().fillColor(softBg).strokeColor(subtleLine).lineWidth(0.75).roundedRect(marginX, cursorY, contentW, clientBoxH, 8).fillAndStroke().restore();

  let cy = cursorY + 10;
  for (let r = 0; r < clientRows.length; r += 1) {
    const cols = clientRows[r];
    let cx = marginX + 14;
    const availW = contentW - 28;
    for (let c = 0; c < cols.length; c += 1) {
      const col = cols[c];
      const cw = cols.length === 1 ? availW : Math.floor(availW * col.ratio) - 6;
      doc.font(fReg).fontSize(7.1).fillColor(mutedInk).text(col.label, cx, cy, { width: cw, lineBreak: false });
      doc
        .font(fBold)
        .fontSize(8.9)
        .fillColor(ink)
        .text(String(col.value || '—'), cx, cy + 9.5, { width: cw, ellipsis: true, lineBreak: false });
      cx += cw + 12;
    }
    if (r < clientRows.length - 1) {
      doc
        .save()
        .strokeColor('#EFEFF1')
        .lineWidth(0.55)
        .moveTo(marginX + 14, cy + rowBlockH - 3)
        .lineTo(marginX + contentW - 14, cy + rowBlockH - 3)
        .stroke()
        .restore();
    }
    cy += rowBlockH;
  }

  cursorY += clientBoxH + 16;

  // =========================================================================
  // 3. ESCOPO DO SERVIÇO (Card único coeso: Serviços + Equipamentos + Metragens + Observações)
  // =========================================================================
  cursorY = drawSectionKicker('Escopo do serviço', cursorY);

  // Coleta apenas os serviços efetivamente selecionados (zero poluição de checklist vazio)
  const rawSelectedServices = Array.isArray(quote.selectedServices) ? quote.selectedServices : [];
  const serviceMapById = new Map(allServices.map((s) => [String(s.id || ''), s.name]));
  const selectedServiceNames = [];
  const seenSvc = new Set();
  for (const s of rawSelectedServices) {
    const resolvedName = String(s?.name || (s?.id ? serviceMapById.get(String(s.id)) : '') || s || '').trim();
    const key = resolvedName.toLowerCase();
    if (resolvedName && !seenSvc.has(key)) {
      seenSvc.add(key);
      selectedServiceNames.push(resolvedName);
    }
  }

  // Coleta apenas os equipamentos efetivamente selecionados
  const rawSelectedEq = Array.isArray(quote.selectedEquipment) ? quote.selectedEquipment : [];
  const eqMapById = new Map(allEquipment.map((e) => [String(e.id || ''), e.name]));
  const selectedEqNames = [];
  const seenEq = new Set();
  for (const e of rawSelectedEq) {
    const resolvedName = String(e?.name || (e?.id ? eqMapById.get(String(e.id)) : '') || e || '').trim();
    const key = resolvedName.toLowerCase();
    if (resolvedName && !seenEq.has(key)) {
      seenEq.add(key);
      selectedEqNames.push(resolvedName);
    }
  }

  const innerPadX = 14;
  const innerW = contentW - innerPadX * 2;

  // Helper para calcular layout de chips com quebra limpa dentro da largura disponível
  const layoutChips = (items, maxW, fontSize = 8.1, chipH = 17, gapX = 6, gapY = 5) => {
    doc.font(fBold).fontSize(fontSize);
    const placed = [];
    let x = 0;
    let y = 0;
    for (const text of items) {
      const textW = Math.min(maxW - 22, doc.widthOfString(text));
      const chipW = Math.min(maxW, Math.ceil(textW + 22));
      if (x > 0 && x + chipW > maxW) {
        x = 0;
        y += chipH + gapY;
      }
      placed.push({ text, x, y, w: chipW, h: chipH });
      x += chipW + gapX;
    }
    const totalH = placed.length > 0 ? y + chipH : 15;
    return { placed, totalH };
  };

  const showServices = isFieldEnabled('servicesChecklist');
  const showEquipment = isFieldEnabled('equipment');
  const showLinear = isFieldEnabled('linearMeters');
  const showCubic = isFieldEnabled('cubicMeters');
  const showNotes = isFieldEnabled('notes');

  const customFieldsDef = Array.isArray(salesConfig?.customFields)
    ? [...salesConfig.customFields].sort((a, b) => (Number(a?.order) || 999) - (Number(b?.order) || 999))
    : [];
  const customData = quote.customFieldsData && typeof quote.customFieldsData === 'object' ? quote.customFieldsData : {};
  const printableCustom = customFieldsDef.filter((cf) => {
    if (cf.enabled === false || cf.showInPdf === false) return false;
    const val = customData[cf.id];
    return val !== undefined && val !== null && String(val).trim() !== '' && val !== false;
  });

  // Medição prévia das sub-seções para desenhar o card único com altura exata
  const svcLayout = showServices ? layoutChips(selectedServiceNames, innerW, 8.2, 18, 6, 6) : null;
  const svcBlockH = showServices ? 13 + svcLayout.totalH + 10 : 0;

  const hasRowEquipMeters = showEquipment || showLinear || showCubic;
  const metersCount = (showLinear ? 1 : 0) + (showCubic ? 1 : 0);
  const meterColW = metersCount > 0 ? 96 : 0;
  const equipColW = showEquipment ? innerW - metersCount * (meterColW + 12) : 0;
  const eqLayout = showEquipment ? layoutChips(selectedEqNames, Math.max(120, equipColW), 8.0, 17, 5, 5) : null;
  const equipMetersContentH = Math.max(
    eqLayout ? 13 + eqLayout.totalH : 0,
    metersCount > 0 ? 30 : 0
  );
  const equipMetersBlockH = hasRowEquipMeters ? equipMetersContentH + 10 : 0;

  const notesText = String(quote.notes || '').trim();
  doc.font(fReg).fontSize(8.5);
  const notesTextH = notesText
    ? Math.min(54, Math.max(14, doc.heightOfString(notesText, { width: innerW })))
    : 14;
  const notesBlockH = showNotes ? 12 + notesTextH + 10 : 0;

  const customRowsCount = Math.ceil(Math.min(printableCustom.length, 6) / 2);
  const customBlockH = customRowsCount > 0 ? customRowsCount * 24 + 8 : 0;

  const scopeSectionsCount =
    (showServices ? 1 : 0) +
    (hasRowEquipMeters ? 1 : 0) +
    (showNotes ? 1 : 0) +
    (customRowsCount > 0 ? 1 : 0);
  const scopeBoxH = Math.max(
    44,
    12 + svcBlockH + equipMetersBlockH + notesBlockH + customBlockH + Math.max(0, scopeSectionsCount - 1) * 8 + 4
  );

  doc
    .save()
    .fillColor(softBg)
    .strokeColor(subtleLine)
    .lineWidth(0.75)
    .roundedRect(marginX, cursorY, contentW, scopeBoxH, 8)
    .fillAndStroke()
    .restore();

  let sy = cursorY + 11;
  let renderedScopeSection = false;
  const drawScopeDivider = () => {
    if (!renderedScopeSection) {
      renderedScopeSection = true;
      return;
    }
    doc
      .save()
      .strokeColor('#EFEFF1')
      .lineWidth(0.55)
      .moveTo(marginX + innerPadX, sy)
      .lineTo(marginX + contentW - innerPadX, sy)
      .stroke()
      .restore();
    sy += 9;
  };

  // 3A. Serviços selecionados (pills limpos com check preenchido, sem truncamento)
  if (showServices) {
    drawScopeDivider();
    doc
      .font(fReg)
      .fontSize(7.1)
      .fillColor(mutedInk)
      .text(fieldLabel('servicesChecklist', 'Serviços'), marginX + innerPadX, sy, { lineBreak: false });
    sy += 12;

    if (svcLayout.placed.length === 0) {
      doc.font(fReg).fontSize(8.4).fillColor('#A1A1AA').text('Nenhum serviço selecionado.', marginX + innerPadX, sy);
    } else {
      for (const chip of svcLayout.placed) {
        const cx = marginX + innerPadX + chip.x;
        const cTop = sy + chip.y;
        doc
          .save()
          .fillColor('#FFFFFF')
          .strokeColor('#D4D4D8')
          .lineWidth(0.7)
          .roundedRect(cx, cTop, chip.w, chip.h, 5)
          .fillAndStroke()
          .restore();

        // Check preenchido discreto à esquerda da pílula
        drawCheckBadge(doc, cx + 5.5, cTop + 5, true, 8);
        doc
          .font(fBold)
          .fontSize(8.2)
          .fillColor(ink)
          .text(chip.text, cx + 16.5, cTop + 4, {
            width: chip.w - 20,
            height: 11,
            ellipsis: true,
            lineBreak: false
          });
      }
    }
    sy += svcLayout.totalH + 10;
  }

  // 3B. Equipamentos utilizados + Metros lineares + Metros cúbicos (mesma linha, mesmo estilo de colunas)
  if (hasRowEquipMeters) {
    drawScopeDivider();
    let colX = marginX + innerPadX;

    if (showEquipment) {
      doc
        .font(fReg)
        .fontSize(7.1)
        .fillColor(mutedInk)
        .text(fieldLabel('equipment', 'Equipamentos utilizados'), colX, sy, { lineBreak: false });

      if (eqLayout.placed.length === 0) {
        doc.font(fReg).fontSize(8.4).fillColor('#A1A1AA').text('Nenhum equipamento informado', colX, sy + 12);
      } else {
        for (const chip of eqLayout.placed) {
          const cx = colX + chip.x;
          const cTop = sy + 12 + chip.y;
          doc
            .save()
            .fillColor('#FFFFFF')
            .strokeColor('#D4D4D8')
            .lineWidth(0.65)
            .roundedRect(cx, cTop, chip.w, chip.h, 5)
            .fillAndStroke()
            .restore();
          drawCheckBadge(doc, cx + 5, cTop + 4.5, true, 7.5);
          doc
            .font(fBold)
            .fontSize(8.0)
            .fillColor(ink)
            .text(chip.text, cx + 15.5, cTop + 3.8, {
              width: chip.w - 19,
              height: 10.5,
              ellipsis: true,
              lineBreak: false
            });
        }
      }
      colX += equipColW + 12;
    }

    const drawMeterCol = (label, valueStr, drawLeftSep) => {
      if (drawLeftSep) {
        doc
          .save()
          .strokeColor('#EFEFF1')
          .lineWidth(0.6)
          .moveTo(colX - 6, sy + 1)
          .lineTo(colX - 6, sy + equipMetersContentH - 1)
          .stroke()
          .restore();
      }
      doc
        .font(fReg)
        .fontSize(7.1)
        .fillColor(mutedInk)
        .text(label, colX, sy, { width: meterColW, ellipsis: true, lineBreak: false });
      doc
        .font(fBold)
        .fontSize(10.5)
        .fillColor(valueStr === '—' ? mutedInk : ink)
        .text(valueStr, colX, sy + 12, { width: meterColW, lineBreak: false });
      colX += meterColW + 12;
    };

    if (showLinear) {
      const linVal =
        quote.linearMeters !== null && quote.linearMeters !== undefined && quote.linearMeters !== ''
          ? `${String(quote.linearMeters).replace('.', ',')} m`
          : '—';
      drawMeterCol(fieldLabel('linearMeters', 'Metros lineares'), linVal, showEquipment);
    }

    if (showCubic) {
      const cubVal =
        quote.cubicMeters !== null && quote.cubicMeters !== undefined && quote.cubicMeters !== ''
          ? `${String(quote.cubicMeters).replace('.', ',')} m³`
          : '—';
      drawMeterCol(fieldLabel('cubicMeters', 'Metros cúbicos'), cubVal, showEquipment || showLinear);
    }

    sy += equipMetersContentH + 10;
  }

  // 3C. Observações dentro do mesmo card unificado
  if (showNotes) {
    drawScopeDivider();
    doc
      .font(fReg)
      .fontSize(7.1)
      .fillColor(mutedInk)
      .text(fieldLabel('notes', 'Observações'), marginX + innerPadX, sy, { lineBreak: false });
    sy += 11;
    if (notesText) {
      doc
        .font(fReg)
        .fontSize(8.5)
        .fillColor(bodyInk)
        .text(notesText, marginX + innerPadX, sy, { width: innerW, height: notesTextH + 2, ellipsis: true });
    } else {
      doc.font(fReg).fontSize(8.3).fillColor('#A1A1AA').text('Sem observações adicionais.', marginX + innerPadX, sy);
    }
    sy += notesTextH + 10;
  }

  // 3D. Campos personalizados (em grid 2 colunas no mesmo estilo)
  if (customRowsCount > 0) {
    drawScopeDivider();
    const cfSlice = printableCustom.slice(0, 6);
    const cfColW = Math.floor((innerW - 14) / 2);
    for (let i = 0; i < cfSlice.length; i += 2) {
      const pair = [cfSlice[i], cfSlice[i + 1]].filter(Boolean);
      pair.forEach((cf, idx) => {
        const rawVal = customData[cf.id];
        const displayVal = typeof rawVal === 'boolean' ? (rawVal ? 'Sim' : 'Não') : String(rawVal);
        const fx = marginX + innerPadX + idx * (cfColW + 14);
        doc.font(fReg).fontSize(7.1).fillColor(mutedInk).text(cf.label, fx, sy, { width: cfColW, lineBreak: false });
        doc
          .font(fBold)
          .fontSize(8.6)
          .fillColor(ink)
          .text(displayVal, fx, sy + 9.5, { width: cfColW, ellipsis: true, lineBreak: false });
      });
      sy += 24;
    }
  }

  cursorY += scopeBoxH + 16;

  // =========================================================================
  // 4. FECHAMENTO, PAGAMENTO & ASSINATURA (Cards pareados na mesma linguagem visual)
  // =========================================================================
  cursorY = drawSectionKicker('Pagamento e assinatura', cursorY);

  const financeTopY = cursorY;
  const colGap = 14;
  const leftBlockW = 224;
  const rightBlockX = marginX + leftBlockW + colGap;
  const rightBlockW = contentW - leftBlockW - colGap;

  // Esquerda — Card Valor Total (contraste dark) + Card Pagamento & Origem (softBg unificado)
  let leftY = financeTopY;
  const totalCardH = 52;
  doc.save().fillColor('#0A0A0B').roundedRect(marginX, leftY, leftBlockW, totalCardH, 8).fill().restore();
  doc.font(fReg).fontSize(7.3).fillColor('#A1A1AA').text('Valor total', marginX + 14, leftY + 9);
  const formattedTotal = formatMoneyBr(quote.totalAmount) || 'A definir';
  doc
    .font(fBold)
    .fontSize(15.5)
    .fillColor('#FFFFFF')
    .text(formattedTotal, marginX + 14, leftY + 22, { width: leftBlockW - 28, lineBreak: false });
  leftY += totalCardH + 10;

  const showPay = isFieldEnabled('paymentMethod');
  const showRef = isFieldEnabled('referralSource');
  const payDetailsH = (showPay ? 40 : 0) + (showRef ? 40 : 0) + (showPay && showRef ? 10 : 0);
  const rightCardMinH =
    (isFieldEnabled('professional') ? 44 : 0) + (isFieldEnabled('clientSignature') ? 86 : 0) + 12;
  const finalColH = Math.max(totalCardH + 10 + payDetailsH, rightCardMinH);
  const leftBottomH = Math.max(payDetailsH, finalColH - totalCardH - 10);

  if (showPay || showRef) {
    doc
      .save()
      .fillColor(softBg)
      .strokeColor(subtleLine)
      .lineWidth(0.75)
      .roundedRect(marginX, leftY, leftBlockW, leftBottomH, 8)
      .fillAndStroke()
      .restore();

    let py = leftY + 11;
    if (showPay) {
      const currentPay = String(quote.paymentMethod || 'TO_DEFINE').toUpperCase();
      const payLabel = PAYMENT_LABELS[currentPay] || String(quote.paymentMethod || '').trim() || 'A definir';
      doc.font(fReg).fontSize(7.1).fillColor(mutedInk).text('Forma de pagamento', marginX + 14, py, { lineBreak: false });
      drawPaymentIcon(doc, currentPay, marginX + 14, py + 12.5, true);
      doc
        .font(fBold)
        .fontSize(9.3)
        .fillColor(ink)
        .text(payLabel, marginX + 29, py + 12, { width: leftBlockW - 42, ellipsis: true, lineBreak: false });
      py += 34;
    }

    if (showPay && showRef) {
      doc
        .save()
        .strokeColor('#EFEFF1')
        .lineWidth(0.55)
        .moveTo(marginX + 14, py)
        .lineTo(marginX + leftBlockW - 14, py)
        .stroke()
        .restore();
      py += 10;
    }

    if (showRef) {
      const refVal = String(quote.referralSource || '').trim();
      doc.font(fReg).fontSize(7.1).fillColor(mutedInk).text('Como você nos encontrou?', marginX + 14, py, { lineBreak: false });
      if (refVal) {
        drawReferralIcon(doc, refVal, marginX + 14, py + 12.5, true, fBold);
        doc
          .font(fBold)
          .fontSize(9.0)
          .fillColor(ink)
          .text(refVal, marginX + 29, py + 12, { width: leftBlockW - 42, ellipsis: true, lineBreak: false });
      } else {
        doc.font(fReg).fontSize(8.4).fillColor('#A1A1AA').text('Não informado', marginX + 14, py + 12);
      }
    }
  }

  // Direita — Card unificado: Profissional responsável (sem linha de assinatura) + Assinatura do contratante
  doc
    .save()
    .fillColor(softBg)
    .strokeColor(subtleLine)
    .lineWidth(0.75)
    .roundedRect(rightBlockX, financeTopY, rightBlockW, finalColH, 8)
    .fillAndStroke()
    .restore();

  let rightY = financeTopY + 11;
  if (isFieldEnabled('professional')) {
    doc
      .font(fReg)
      .fontSize(7.1)
      .fillColor(mutedInk)
      .text('Profissional responsável', rightBlockX + 14, rightY, { lineBreak: false });
    doc
      .font(fBold)
      .fontSize(9.3)
      .fillColor(ink)
      .text(quote.professionalName || 'Não definido', rightBlockX + 14, rightY + 11, {
        width: rightBlockW - 28,
        ellipsis: true,
        lineBreak: false
      });
    rightY += 32;

    if (isFieldEnabled('clientSignature')) {
      doc
        .save()
        .strokeColor('#EFEFF1')
        .lineWidth(0.55)
        .moveTo(rightBlockX + 14, rightY)
        .lineTo(rightBlockX + rightBlockW - 14, rightY)
        .stroke()
        .restore();
      rightY += 10;
    }
  }

  if (isFieldEnabled('clientSignature')) {
    doc
      .font(fReg)
      .fontSize(7.1)
      .fillColor(mutedInk)
      .text('Assinatura do contratante', rightBlockX + 14, rightY, { lineBreak: false });
    rightY += 12;
    const sigBoxH = Math.max(58, financeTopY + finalColH - rightY - 12);
    doc
      .save()
      .fillColor('#FFFFFF')
      .strokeColor('#D4D4D8')
      .lineWidth(0.8)
      .dash(2.5, { space: 2.5 })
      .roundedRect(rightBlockX + 14, rightY, rightBlockW - 28, sigBoxH, 7)
      .fillAndStroke();
    doc.undash();
    doc.restore();

    if (signatureAsset && isPdfKitImageSupported(signatureAsset.mimeType, signatureAsset.buffer)) {
      try {
        doc.image(signatureAsset.buffer, rightBlockX + 22, rightY + 6, {
          fit: [rightBlockW - 44, sigBoxH - 12],
          align: 'center',
          valign: 'center'
        });
      } catch {
        // segue caixa limpa
      }
    }
  }

  // Selo discreto NEO no final da Página 1 (sem barra de contato/PIX)
  drawNeoBottomStamp(doc, fReg, fBold, pageW, pageH);

  // =========================================================================
  // 7. PÁGINA 2+ OPCIONAL: ANEXOS FOTOGRÁFICOS COM LEGENDAS
  // =========================================================================
  if (photoAttachments.length > 0) {
    doc.addPage();
    let py = 38;
    doc
      .font(fBold)
      .fontSize(13)
      .fillColor(ink)
      .text(`Anexos fotográficos — Orçamento ${displayCode}`, marginX, py);
    py += 17;
    doc
      .font(fReg)
      .fontSize(8.8)
      .fillColor(mutedInk)
      .text(`Cliente: ${quote.customerName || '—'} · Data: ${formatDateBr(quote.quoteDate)}`, marginX, py);
    py += 22;

    const cardW = Math.floor((contentW - 16) / 2);
    const cardH = 215;
    const imgH = 155;

    for (let i = 0; i < photoAttachments.length; i += 1) {
      const att = photoAttachments[i];
      const col = i % 2;
      if (col === 0 && py + cardH > pageH - 48) {
        drawNeoBottomStamp(doc, fReg, fBold, pageW, pageH);
        doc.addPage();
        py = 38;
      }
      const x = marginX + col * (cardW + 16);

      doc.save();
      doc.lineWidth(0.75).strokeColor(subtleLine).roundedRect(x, py, cardW, cardH, 8).stroke();
      doc.restore();

      try {
        doc.image(att.buffer, x + 8, py + 8, {
          fit: [cardW - 16, imgH],
          align: 'center',
          valign: 'center'
        });
      } catch {
        // ignora imagem corrompida
      }

      const captionText = String(att.caption || att.fileName || `Foto ${i + 1}`).trim();
      doc
        .font(fReg)
        .fontSize(8.4)
        .fillColor(bodyInk)
        .text(captionText, x + 10, py + imgH + 14, {
          width: cardW - 20,
          height: 36,
          ellipsis: true
        });

      if (col === 1 || i === photoAttachments.length - 1) {
        py += cardH + 14;
      }
    }
    drawNeoBottomStamp(doc, fReg, fBold, pageW, pageH);
  }

  return new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

/**
 * Gera relatório PDF consolidado para o botão "Exportar" da aba Vendas.
 */
async function generateSalesSummaryReportPdf({
  tenant,
  quotes = [],
  monthLabel = 'Todos',
  statusLabel = 'Todos'
}) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 34,
    info: {
      Title: `Relatório de Vendas - ${tenant.name}`,
      Author: tenant.name || 'Neoxy.ai'
    }
  });

  const chunks = [];
  doc.on('data', (c) => chunks.push(c));

  const hasCustomFont = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD);
  if (hasCustomFont) {
    doc.registerFont('Regular', FONT_REGULAR);
    doc.registerFont('Bold', FONT_BOLD);
  }
  const fReg = hasCustomFont ? 'Regular' : 'Helvetica';
  const fBold = hasCustomFont ? 'Bold' : 'Helvetica-Bold';

  const marginX = 34;
  const contentW = doc.page.width - marginX * 2;

  const inProgressTotal = quotes
    .filter((q) => q.status === 'IN_PROGRESS')
    .reduce((acc, q) => acc + (Number(q.totalAmount) || 0), 0);
  const finalizedTotal = quotes
    .filter((q) => q.status === 'FINALIZED')
    .reduce((acc, q) => acc + (Number(q.totalAmount) || 0), 0);
  const grandTotal = inProgressTotal + finalizedTotal; // Rascunho NÃO entra

  doc.font(fBold).fontSize(16).fillColor('#0A0A0B').text(`${tenant.name} — Relatório de Vendas & Orçamentos`, marginX, 30);
  doc
    .font(fReg)
    .fontSize(9.5)
    .fillColor('#52525B')
    .text(`Período: ${monthLabel} · Status: ${statusLabel} · Registros: ${quotes.length}`, marginX, 52);

  // Faixa de resumo financeiro limpa (sem + e =)
  const sumY = 74;
  doc.save().fillColor('#FAFAFA').strokeColor('#E4E4E7').lineWidth(0.75).roundedRect(marginX, sumY, contentW, 42, 8).fillAndStroke().restore();
  doc.font(fReg).fontSize(8.2).fillColor('#71717A').text('Em andamento', marginX + 16, sumY + 7);
  doc.font(fBold).fontSize(12).fillColor('#0284C7').text(formatMoneyBrWithDash(inProgressTotal), marginX + 16, sumY + 20);

  doc.save().strokeColor('#E4E4E7').lineWidth(0.75).moveTo(marginX + 195, sumY + 9).lineTo(marginX + 195, sumY + 33).stroke().restore();

  doc.font(fReg).fontSize(8.2).fillColor('#71717A').text('Finalizados', marginX + 215, sumY + 7);
  doc.font(fBold).fontSize(12).fillColor('#16A34A').text(formatMoneyBrWithDash(finalizedTotal), marginX + 215, sumY + 20);

  doc.save().strokeColor('#E4E4E7').lineWidth(0.75).moveTo(marginX + 395, sumY + 9).lineTo(marginX + 395, sumY + 33).stroke().restore();

  doc.font(fReg).fontSize(8.2).fillColor('#71717A').text('Total (exclui rascunhos)', marginX + 415, sumY + 7);
  doc.font(fBold).fontSize(12).fillColor('#0A0A0B').text(formatMoneyBrWithDash(grandTotal), marginX + 415, sumY + 20);

  // Cabeçalho da Tabela
  let y = 128;
  const cols = [
    { label: 'Código', w: 68 },
    { label: 'Valor', w: 92 },
    { label: 'Status', w: 95 },
    { label: 'Data', w: 78 },
    { label: 'Cliente', w: 195 },
    { label: 'Serviço', w: contentW - 528 }
  ];

  const drawHeader = () => {
    doc.save().fillColor('#0A0A0B').roundedRect(marginX, y, contentW, 24, 5).fill().restore();
    let cx = marginX + 8;
    for (const c of cols) {
      doc.font(fBold).fontSize(8.5).fillColor('#D4FF00').text(c.label, cx, y + 7, { width: c.w - 8 });
      cx += c.w;
    }
    y += 28;
  };

  drawHeader();

  for (let i = 0; i < quotes.length; i += 1) {
    const q = quotes[i];
    if (y > doc.page.height - 54) {
      drawNeoBottomStamp(doc, fReg, fBold, doc.page.width, doc.page.height);
      doc.addPage();
      y = 36;
      drawHeader();
    }
    if (i % 2 === 1) {
      doc.save().fillColor('#FAFAFA').rect(marginX, y - 3, contentW, 22).fill().restore();
    }
    const servicesSummary = Array.isArray(q.selectedServices) && q.selectedServices.length > 0
      ? q.selectedServices.map((s) => s.name || s).join(', ')
      : '—';

    const vals = [
      cleanQuoteCode(q.code) || '—',
      formatMoneyBrWithDash(q.totalAmount),
      formatStatusPt(q.status),
      formatDateBr(q.quoteDate),
      q.customerName || '—',
      servicesSummary
    ];
    let cx = marginX + 8;
    for (let j = 0; j < cols.length; j += 1) {
      doc
        .font(j === 0 || j === 1 ? fBold : fReg)
        .fontSize(8.5)
        .fillColor('#18181B')
        .text(vals[j], cx, y + 2, { width: cols[j].w - 10, ellipsis: true, lineBreak: false });
      cx += cols[j].w;
    }
    y += 22;
  }

  drawNeoBottomStamp(doc, fReg, fBold, doc.page.width, doc.page.height);

  return new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

module.exports = {
  generateSalesQuotePdf,
  generateSalesSummaryReportPdf,
  loadTenantLogoBuffer,
  PAYMENT_LABELS,
  REFERRAL_OPTIONS
};
