const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const prisma = require('../../database/prisma');
const { geminiApiKey, logger } = require('../../config');

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_XML_BYTES = 5 * 1024 * 1024; // 5 MB

const isVercelRuntime = Boolean(process.env.VERCEL);
const UPLOADS_DIR =
  process.env.UPLOADS_DIR ||
  (isVercelRuntime
    ? path.join('/tmp', 'neoxy-uploads')
    : path.join(__dirname, '..', '..', '..', 'uploads'));

function formatDateBrForFilename(dueDate) {
  const s = String(dueDate || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const br = s.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})/);
  if (br) return `${br[1]}-${br[2]}-${br[3]}`;
  return '';
}

function cleanNameSegment(raw, maxLen = 46) {
  const cleaned = String(raw || '')
    .normalize('NFKC')
    .replace(/[\0\r\n]/g, ' ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

/**
 * Gera nomes limpos e organizados para arquivos de Nota Fiscal e Boleto
 * (sem códigos alfanuméricos ou hashes feios), tanto para WhatsApp quanto para downloads/ZIP.
 */
function sanitizeOrganizedFileName({ kind = 'BOLETO', customerName = '', dueDate = '', ext = 'pdf' }) {
  const normalizedKind = String(kind || 'BOLETO').toUpperCase();
  const prefix = normalizedKind === 'NF' || normalizedKind === 'NOTA_FISCAL' ? 'Nota Fiscal' : 'Boleto';
  const cleanClient = cleanNameSegment(customerName, 44);
  const cleanDate = formatDateBrForFilename(dueDate);
  const safeExt = String(ext || 'pdf')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '') || 'pdf';

  const parts = [prefix];
  if (cleanClient) parts.push(cleanClient);
  if (cleanDate) parts.push(cleanDate);

  let full = `${parts.join(' - ')}.${safeExt}`;
  if (full.length > 96) {
    full = `${parts.slice(0, 2).join(' - ').slice(0, 90)}.${safeExt}`;
  }
  return full;
}

/**
 * Validação estrita de upload financeiro:
 * - PDF: valida magic bytes `%PDF-`
 * - XML: valida assinatura XML e bloqueia XXE (`<!DOCTYPE`, `<!ENTITY`, `SYSTEM`, `PUBLIC`) e XSS
 */
function validateBillingFileBuffer(buffer, mimeType = '', originalName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    throw new Error('Arquivo vazio ou inválido.');
  }

  const lowerMime = String(mimeType || '').toLowerCase().trim();
  const lowerName = String(originalName || '').toLowerCase().trim();
  const headerAscii = buffer.subarray(0, Math.min(2048, buffer.length)).toString('utf8').replace(/^\uFEFF/, '').trimStart();

  const looksLikePdf =
    buffer.subarray(0, 5).toString('ascii') === '%PDF-' ||
    lowerMime === 'application/pdf';

  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    if (buffer.length > MAX_PDF_BYTES) {
      throw new Error('O PDF excede o limite máximo de 10 MB.');
    }
    return { ext: 'pdf', mimeType: 'application/pdf', isXml: false, isPdf: true };
  }

  const looksLikeXml =
    lowerMime.includes('xml') ||
    lowerName.endsWith('.xml') ||
    headerAscii.startsWith('<?xml') ||
    /^<(nfeProc|NFe|CompNfse|NFSe|nfse|ConsultarNfseResposta|EnviarLoteRpsEnvio)\b/i.test(headerAscii);

  if (looksLikeXml && !looksLikePdf) {
    if (buffer.length > MAX_XML_BYTES) {
      throw new Error('O XML excede o limite máximo de 5 MB.');
    }
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (/\0/.test(text)) {
      throw new Error('Arquivo XML contém caracteres inválidos.');
    }
    // Proteção OWASP Anti-XXE e Anti-XSS em XML
    if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(text) || /\b(SYSTEM|PUBLIC)\s+["']/i.test(text)) {
      throw new Error('XML bloqueado por política de segurança (declaração externa XXE não permitida).');
    }
    if (/<\s*script\b/i.test(text) || /\bjavascript\s*:/i.test(text) || /<\s*iframe\b/i.test(text)) {
      throw new Error('XML bloqueado por conteúdo de script não permitido.');
    }
    const trimmed = text.trimStart();
    if (!trimmed.startsWith('<')) {
      throw new Error('Estrutura XML inválida.');
    }
    return { ext: 'xml', mimeType: 'application/xml', isXml: true, isPdf: false };
  }

  throw new Error('Formato não suportado. Envie um arquivo PDF válido ou XML de Nota Fiscal.');
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractXmlSection(xml, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? m[1] : '';
}

function extractXmlTag(xml, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}\\b[^>]*>([^<]*)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function formatCpfCnpjDigits(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  return d || '';
}

function formatCepDigits(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (d.length === 8) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return '';
}

const PT_LOWER_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no', 'nas', 'nos',
  'com', 'para', 'por', 'a', 'o', 'as', 'os'
]);
const BR_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO'
]);
const KEEP_UPPER_ACRONYMS = new Set(['ME', 'EPP', 'SA', 'S/A', 'EIRELI', 'CPF', 'CNPJ', 'CEP', 'NF', 'NFE', 'NF-E', 'BR']);

function formatBrazilianTitleCase(raw, { isAddress = false } = {}) {
  const input = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!input) return '';

  const letters = input.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const upperCount = (input.match(/[A-ZÀ-Ý]/g) || []).length;
  const shouldNormalizeCase = letters.length > 0 && (upperCount / letters.length >= 0.65 || input === input.toLowerCase());

  const tokens = input.split(' ');
  const out = tokens.map((token, idx) => {
    const cleanAlpha = token.replace(/[^A-Za-zÀ-ÿ/-]/g, '');
    const upper = cleanAlpha.toUpperCase();

    if (!cleanAlpha) return token;
    if (/^\d+$/.test(token)) return token;
    if (BR_UFS.has(upper) && token.length <= 3) return upper;
    if (KEEP_UPPER_ACRONYMS.has(upper)) return upper === 'NFE' ? 'NF-e' : upper;
    if (upper === 'LTDA' || upper === 'LTDA.') return token.endsWith('.') ? 'Ltda.' : 'Ltda';

    if (isAddress) {
      if (upper === 'AV' || upper === 'AV.') return 'Av.';
      if (upper === 'R' || upper === 'R.') return 'Rua';
      if (upper === 'ROD' || upper === 'ROD.') return 'Rod.';
      if (upper === 'EST' || upper === 'EST.') return 'Est.';
      if (upper === 'TRAV' || upper === 'TV' || upper === 'TV.') return 'Tv.';
      if (upper === 'S/N') return 's/n';
    }

    if (!shouldNormalizeCase) return token;

    const lower = token.toLowerCase();
    const bareLower = lower.replace(/[.,;:]+$/, '');
    const trailingPunct = lower.slice(bareLower.length);

    if (idx > 0 && PT_LOWER_WORDS.has(bareLower)) {
      return bareLower + trailingPunct;
    }

    // Preserva pontuação interna como hífen (ex: Santa-Cruz)
    const capitalized = bareLower.replace(/(^|[-\/])([a-zà-ÿ])/g, (_m, sep, ch) => `${sep}${ch.toUpperCase()}`);
    return capitalized + trailingPunct;
  });

  return out.join(' ');
}

function composeStructuredAddress({ street = '', number = '', neighborhood = '', city = '', state = '', cep = '' } = {}) {
  const cleanStreet = formatBrazilianTitleCase(street, { isAddress: true });
  const cleanNumber = String(number || '').trim();
  const cleanNeighborhood = formatBrazilianTitleCase(neighborhood, { isAddress: true });
  const cleanCity = formatBrazilianTitleCase(city, { isAddress: false });
  const cleanState = String(state || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2);
  const cleanCep = formatCepDigits(cep);

  const parts = [];
  if (cleanStreet) parts.push(cleanStreet);
  if (cleanNumber) parts.push(cleanNumber);
  if (cleanNeighborhood) parts.push(cleanNeighborhood);
  if (cleanCity && cleanState) parts.push(`${cleanCity} - ${cleanState}`);
  else if (cleanCity) parts.push(cleanCity);
  else if (cleanState) parts.push(cleanState);
  if (cleanCep) parts.push(`CEP ${cleanCep}`);

  return parts.join(', ');
}

function normalizePhoneBr(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length < 8) return '';
  if (d.startsWith('55') && d.length >= 12) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

function normalizeIsoDate(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = s.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

function parseMoneyValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Number(raw.toFixed(2));
  const str = String(raw || '').replace(/[^\d.,]/g, '').trim();
  if (!str) return null;
  // Formato BR (1.234,56) vs EN/XML (1234.56)
  if (/,\d{1,2}$/.test(str)) {
    const num = Number(str.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) ? Number(num.toFixed(2)) : null;
  }
  const commaCount = (str.match(/,/g) || []).length;
  const dotCount = (str.match(/\./g) || []).length;
  let normalized = str;
  if (commaCount === 0 && dotCount === 1) {
    normalized = str;
  } else {
    normalized = str.replace(/,/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : null;
}

/**
 * Parser determinístico seguro para XML de NF-e (modelo 55/65) e NFS-e (ABRASF / Nacional).
 */
function parseNfeXml(xmlString) {
  const xml = String(xmlString || '').trim();
  const destBlock =
    extractXmlSection(xml, 'dest') ||
    extractXmlSection(xml, 'TomadorServico') ||
    extractXmlSection(xml, 'Tomador') ||
    extractXmlSection(xml, 'toma') ||
    '';

  const enderDest =
    extractXmlSection(destBlock, 'enderDest') ||
    extractXmlSection(destBlock, 'Endereco') ||
    extractXmlSection(destBlock, 'end') ||
    destBlock;

  const rawDoc =
    extractXmlTag(destBlock, 'CNPJ') ||
    extractXmlTag(destBlock, 'CPF') ||
    extractXmlTag(destBlock, 'Cnpj') ||
    extractXmlTag(destBlock, 'Cpf') ||
    '';

  const rawCustomerName =
    extractXmlTag(destBlock, 'xNome') ||
    extractXmlTag(destBlock, 'RazaoSocial') ||
    extractXmlTag(destBlock, 'Nome') ||
    '';
  const customerName = formatBrazilianTitleCase(rawCustomerName);

  const customerEmail =
    extractXmlTag(destBlock, 'email') ||
    extractXmlTag(destBlock, 'Email') ||
    '';

  const customerPhone = normalizePhoneBr(
    extractXmlTag(enderDest, 'fone') ||
      extractXmlTag(destBlock, 'Telefone') ||
      extractXmlTag(destBlock, 'fone') ||
      ''
  );

  const street = extractXmlTag(enderDest, 'xLgr') || extractXmlTag(enderDest, 'Endereco');
  const num = extractXmlTag(enderDest, 'nro') || extractXmlTag(enderDest, 'Numero');
  const bairro = extractXmlTag(enderDest, 'xBairro') || extractXmlTag(enderDest, 'Bairro');
  const city = extractXmlTag(enderDest, 'xMun') || extractXmlTag(enderDest, 'Cidade');
  const uf = extractXmlTag(enderDest, 'UF') || extractXmlTag(enderDest, 'Uf');
  const cep = extractXmlTag(enderDest, 'CEP') || extractXmlTag(enderDest, 'Cep');

  const customerAddress = composeStructuredAddress({
    street,
    number: num,
    neighborhood: bairro,
    city,
    state: uf,
    cep
  });

  const ideBlock = extractXmlSection(xml, 'ide') || extractXmlSection(xml, 'InfNfse') || '';
  const nfNumber =
    extractXmlTag(ideBlock, 'nNF') ||
    extractXmlTag(ideBlock, 'Numero') ||
    extractXmlTag(xml, 'nNF') ||
    '';

  const cobrBlock = extractXmlSection(xml, 'cobr') || '';
  const dupBlock = extractXmlSection(cobrBlock, 'dup') || '';
  const rawDueDate =
    extractXmlTag(dupBlock, 'dVenc') ||
    extractXmlTag(xml, 'dVenc') ||
    extractXmlTag(ideBlock, 'dhEmi') ||
    extractXmlTag(ideBlock, 'dEmi') ||
    extractXmlTag(ideBlock, 'DataEmissao') ||
    '';
  const dueDate = normalizeIsoDate(rawDueDate);

  const icmsTotBlock = extractXmlSection(xml, 'ICMSTot') || '';
  const rawAmount =
    extractXmlTag(dupBlock, 'vDup') ||
    extractXmlTag(icmsTotBlock, 'vNF') ||
    extractXmlTag(xml, 'ValorLiquidoNfse') ||
    extractXmlTag(xml, 'ValorServicos') ||
    extractXmlTag(xml, 'vPag') ||
    extractXmlTag(xml, 'vNF') ||
    '';
  const amount = parseMoneyValue(rawAmount);

  const title = nfNumber ? `NF-e nº ${nfNumber}` : 'Nota Fiscal (XML)';
  const summaryParts = [];
  if (nfNumber) summaryParts.push(`NF ${nfNumber}`);
  if (customerName) summaryParts.push(customerName);
  if (amount !== null) summaryParts.push(`R$ ${amount.toFixed(2).replace('.', ',')}`);
  if (dueDate) summaryParts.push(`Vencimento ${formatDateBrForFilename(dueDate).replace(/-/g, '/')}`);

  return {
    docRole: 'NF',
    title,
    nfNumber,
    customerName,
    customerDocument: formatCpfCnpjDigits(rawDoc),
    customerEmail,
    customerPhone,
    customerAddress,
    customerCep: formatCepDigits(cep),
    customerCity: formatBrazilianTitleCase(city),
    customerState: String(uf || '').toUpperCase().slice(0, 2),
    amount,
    dueDate,
    summary: summaryParts.join(' · ') || 'Nota Fiscal XML importada'
  };
}

function fallbackExtractFromPdfBytes(buffer, originalName = '') {
  const rawText = buffer.toString('latin1');
  const printable = rawText.replace(/[^\x20-\x7E\xA0-\xFF\r\n]/g, ' ');
  const combined = `${originalName}\n${printable}`;

  const isNf = /\b(nota fiscal|danfe|nf-?e|nfs-?e|chave de acesso)\b/i.test(combined);
  const isBoleto = /\b(boleto|ficha de compensa[çc][ãa]o|linha digit[áa]vel|cedente|sacado|pagador|nosso n[úu]mero)\b/i.test(
    combined
  );
  const docRole = isNf && !isBoleto ? 'NF' : 'BOLETO';

  const cnpjMatch = combined.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
  const cpfMatch = combined.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/);
  const cepMatch = combined.match(/\b(\d{5}-\d{3})\b/);
  const emailMatch = combined.match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
  const moneyMatch = combined.match(/(?:R\$\s*|Valor(?:\s+do\s+Documento)?[:\s]*)([\d]{1,3}(?:\.[\d]{3})*,[\d]{2})/i);
  const dueMatch = combined.match(/(?:Vencimento|Venc\.?)[:\s]*(\d{2}[\/-]\d{2}[\/-]\d{4})/i) ||
    combined.match(/\b(\d{2}[\/-]\d{2}[\/-]\d{4})\b/);
  const phoneMatch = combined.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}-?\d{4}/);
  const nameLineMatch = combined.match(/(?:Pagador|Sacado|Destinat[áa]rio|Tomador|Cliente)[:\s]+([A-Za-zÀ-ÿ0-9\s.&-]{4,60})/i);

  const amount = moneyMatch ? parseMoneyValue(moneyMatch[1]) : null;
  const dueDate = dueMatch ? normalizeIsoDate(dueMatch[1]) : '';
  const customerName = nameLineMatch
    ? formatBrazilianTitleCase(nameLineMatch[1].replace(/\s+/g, ' ').trim())
    : '';
  const customerCep = cepMatch ? formatCepDigits(cepMatch[1]) : '';

  return {
    docRole,
    title: docRole === 'NF' ? 'Nota Fiscal' : 'Boleto Bancário',
    nfNumber: '',
    customerName,
    customerDocument: cnpjMatch ? cnpjMatch[1] : cpfMatch ? cpfMatch[1] : '',
    customerEmail: emailMatch ? emailMatch[1].toLowerCase() : '',
    customerPhone: phoneMatch ? normalizePhoneBr(phoneMatch[0]) : '',
    customerAddress: customerCep ? `CEP ${customerCep}` : '',
    customerCep,
    amount,
    dueDate,
    summary: `Extraído de PDF (${docRole === 'NF' ? 'Nota Fiscal' : 'Boleto'})`
  };
}

/**
 * Extrai dados financeiros de um PDF usando Gemini 2.5 Flash multimodal (com fallback local seguro).
 */
async function extractPdfBillingData(buffer, originalName = '', tenant = null) {
  const activeKey = process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey;
  if (!activeKey || activeKey === 'sua_chave_gemini_aqui') {
    return fallbackExtractFromPdfBytes(buffer, originalName);
  }

  try {
    const genAI = new GoogleGenerativeAI(activeKey);
    const modelName = tenant?.parsedSettings?.ai?.model || 'gemini-2.5-flash';
    const model = genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1100,
        responseMimeType: 'application/json'
      }
    });

    const prompt = [
      'Analise este documento financeiro brasileiro (Nota Fiscal NF-e / NFS-e, DANFE ou Boleto Bancário).',
      'Retorne SOMENTE um JSON válido com as seguintes chaves:',
      '{',
      '  "docRole": "NF" ou "BOLETO",',
      '  "title": "título curto identificador ex: NF-e nº 1234 ou Boleto Mensalidade",',
      '  "nfNumber": "número da nota se houver ou string vazia",',
      '  "customerName": "nome/razão social do CLIENTE / PAGADOR / SACADO / DESTINATÁRIO (não do emissor! Em Title Case normal, nunca tudo maiúsculo)",',
      '  "customerDocument": "CPF ou CNPJ formatado do cliente/pagador/destinatário",',
      '  "customerEmail": "e-mail do cliente se visível ou string vazia",',
      '  "customerPhone": "telefone/WhatsApp do cliente somente dígitos se visível ou string vazia",',
      '  "customerStreet": "logradouro/rua/avenida do cliente (ex: Av. Ildo Meneghetti) ou string vazia",',
      '  "customerNumber": "número do endereço do cliente ou string vazia",',
      '  "customerNeighborhood": "bairro do cliente ou string vazia",',
      '  "customerCity": "cidade/município do cliente ou string vazia",',
      '  "customerState": "sigla UF de 2 letras do cliente (ex: RS) ou string vazia",',
      '  "customerCep": "CEP do cliente formato XXXXX-XXX ou 8 dígitos ou string vazia",',
      '  "customerAddress": "endereço completo do cliente caso não consiga separar nos campos acima",',
      '  "amount": numero_float_total_ou_null,',
      '  "dueDate": "YYYY-MM-DD — se for BOLETO, OBRIGATORIAMENTE extraia a data exata do campo Vencimento (não a data do documento); se for NF, extraia a data de vencimento da fatura/duplicata se existir ou a emissão.",',
      '  "summary": "resumo objetivo em 1 frase"',
      '}'
    ].join('\n');

    const result = await model.generateContent([
      {
        inlineData: {
          mimeType: 'application/pdf',
          data: buffer.toString('base64')
        }
      },
      prompt
    ]);

    const rawText = result?.response?.text?.() || '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return fallbackExtractFromPdfBytes(buffer, originalName);
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const docRole = String(parsed.docRole || '').toUpperCase() === 'NF' ? 'NF' : 'BOLETO';
    const customerName = formatBrazilianTitleCase(String(parsed.customerName || '').trim().slice(0, 140));
    const structuredAddr = composeStructuredAddress({
      street: parsed.customerStreet || '',
      number: parsed.customerNumber || '',
      neighborhood: parsed.customerNeighborhood || '',
      city: parsed.customerCity || '',
      state: parsed.customerState || '',
      cep: parsed.customerCep || ''
    });
    const fallbackAddr = formatBrazilianTitleCase(String(parsed.customerAddress || '').trim(), { isAddress: true });
    let customerAddress = structuredAddr || fallbackAddr;
    const cepDigits = formatCepDigits(parsed.customerCep || '');
    if (customerAddress && cepDigits && !customerAddress.includes(cepDigits)) {
      customerAddress = `${customerAddress}, CEP ${cepDigits}`;
    }

    return {
      docRole,
      title: String(parsed.title || (docRole === 'NF' ? 'Nota Fiscal' : 'Boleto Bancário')).trim().slice(0, 120),
      nfNumber: String(parsed.nfNumber || '').trim().slice(0, 40),
      customerName,
      customerDocument: formatCpfCnpjDigits(parsed.customerDocument || ''),
      customerEmail: String(parsed.customerEmail || '').trim().toLowerCase().slice(0, 140),
      customerPhone: normalizePhoneBr(parsed.customerPhone || ''),
      customerAddress: customerAddress.slice(0, 240),
      customerCep: cepDigits,
      customerCity: formatBrazilianTitleCase(parsed.customerCity || ''),
      customerState: String(parsed.customerState || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 2),
      amount: parseMoneyValue(parsed.amount),
      dueDate: normalizeIsoDate(parsed.dueDate || ''),
      summary: String(parsed.summary || '').trim().slice(0, 260)
    };
  } catch (err) {
    logger.warn({ err: err?.message }, 'Falha ao extrair PDF via Gemini; usando fallback local');
    return fallbackExtractFromPdfBytes(buffer, originalName);
  }
}

/**
 * Persiste o arquivo financeiro (PDF/XML) em MediaAsset (PostgreSQL/SQLite) + disco local
 * para resistir a redeploys e downloads contínuos.
 */
async function persistBillingAsset({ tenantId, tenantSlug, buffer, mimeType, ext }) {
  const safeSlug = String(tenantSlug || 'neo').replace(/[^a-zA-Z0-9_-]/g, '');
  const storageFilename = `bill-${safeSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

  await prisma.mediaAsset.create({
    data: {
      tenantId,
      filename: storageFilename,
      mimeType,
      sizeBytes: buffer.length,
      data: buffer
    }
  });

  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(UPLOADS_DIR, storageFilename), buffer);
  } catch (err) {
    logger.debug({ err: err?.message }, 'Aviso ao espelhar arquivo de cobrança no disco');
  }

  return {
    fileUrl: `/uploads/${storageFilename}`,
    storageFilename
  };
}

/**
 * Lê o Buffer de um arquivo salvo a partir de `/uploads/:filename` validando `tenantId` (Anti-IDOR).
 */
async function readBillingAssetBuffer(fileUrl, tenantId) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return null;

  const baseName = path.basename(raw.split('?')[0]);
  if (!/^[a-zA-Z0-9._-]+$/.test(baseName)) {
    return null;
  }

  const asset = await prisma.mediaAsset.findUnique({ where: { filename: baseName } });
  if (asset) {
    if (asset.tenantId && tenantId && asset.tenantId !== tenantId) {
      return null;
    }
    if (asset.data) {
      return {
        buffer: Buffer.from(asset.data),
        mimeType: asset.mimeType || (baseName.endsWith('.xml') ? 'application/xml' : 'application/pdf')
      };
    }
  }

  const diskPath = path.join(UPLOADS_DIR, baseName);
  if (fs.existsSync(diskPath)) {
    return {
      buffer: fs.readFileSync(diskPath),
      mimeType: baseName.endsWith('.xml') ? 'application/xml' : 'application/pdf'
    };
  }

  return null;
}

module.exports = {
  MAX_PDF_BYTES,
  MAX_XML_BYTES,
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
  parseMoneyValue,
  formatDateBrForFilename
};
