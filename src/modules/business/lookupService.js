const axios = require('axios');
const { logger } = require('../../config');

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const cnpjCache = new Map();
const cepCache = new Map();

function onlyDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function isValidCnpjDigits(cnpj) {
  if (!/^\d{14}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;

  const calcDigit = (base, weights) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(base[i]) * weights[i];
    }
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = calcDigit(cnpj.slice(0, 12), w1);
  const d2 = calcDigit(cnpj.slice(0, 13), w2);
  return Number(cnpj[12]) === d1 && Number(cnpj[13]) === d2;
}

function formatCnpj(digits) {
  const d = onlyDigits(digits).slice(0, 14);
  if (d.length !== 14) return d;
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function formatCep(digits) {
  const d = onlyDigits(digits).slice(0, 8);
  if (d.length !== 8) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function toTitleCaseBr(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const minor = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas', 'para', 'com']);
  const acronyms = new Set(['ltda', 'me', 'epp', 'eireli', 's/a', 'sa', 's.a.', 'mei', 'cnpj', 'cpf', 'uf']);
  return str
    .toLowerCase()
    .split(/\s+/)
    .map((word, idx) => {
      if (acronyms.has(word)) return word.toUpperCase();
      if (idx > 0 && minor.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function normalizePhoneBrFromCnpj(raw) {
  const digits = onlyDigits(raw);
  if (!digits || digits.length < 10) return '';
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2, 13) : digits.slice(0, 11);
  return `55${local}`;
}

function composeAddressLine(data) {
  const parts = [];
  if (data.street) parts.push(data.street);
  if (data.number) parts.push(data.number);
  if (data.district) parts.push(data.district);
  if (data.city && data.state) parts.push(`${data.city} - ${data.state}`);
  else if (data.city) parts.push(data.city);
  if (data.cep) parts.push(`CEP ${data.cep}`);
  return parts.join(', ');
}

function normalizeBrasilApiCnpj(raw, digits) {
  const streetPrefix = String(raw.descricao_tipo_de_logradouro || '').trim();
  const streetBody = String(raw.logradouro || '').trim();
  const street = toTitleCaseBr([streetPrefix, streetBody].filter(Boolean).join(' '));
  const number = String(raw.numero || '').trim();
  const district = toTitleCaseBr(raw.bairro || '');
  const city = toTitleCaseBr(raw.municipio || '');
  const state = String(raw.uf || '').trim().toUpperCase().slice(0, 2);
  const cep = formatCep(raw.cep || '');
  const legalName = toTitleCaseBr(raw.razao_social || '');
  const tradeName = toTitleCaseBr(raw.nome_fantasia || '') || legalName;
  const phone = normalizePhoneBrFromCnpj(raw.ddd_telefone_1 || raw.ddd_telefone_2 || '');
  const email = String(raw.email || '').trim().toLowerCase();

  const normalized = {
    document: formatCnpj(digits),
    documentDigits: digits,
    legalName,
    tradeName,
    cep,
    street,
    number,
    district,
    city,
    state,
    phone,
    email: email && email.includes('@') ? email : '',
    status: String(raw.descricao_situacao_cadastral || '').trim(),
    source: 'brasilapi'
  };
  normalized.fullAddress = composeAddressLine(normalized);
  return normalized;
}

function normalizeReceitaWsCnpj(raw, digits) {
  const street = toTitleCaseBr(raw.logradouro || '');
  const number = String(raw.numero || '').trim();
  const district = toTitleCaseBr(raw.bairro || '');
  const city = toTitleCaseBr(raw.municipio || '');
  const state = String(raw.uf || '').trim().toUpperCase().slice(0, 2);
  const cep = formatCep(raw.cep || '');
  const legalName = toTitleCaseBr(raw.nome || '');
  const tradeName = toTitleCaseBr(raw.fantasia || '') || legalName;
  const firstPhone = String(raw.telefone || '').split('/')[0] || '';
  const phone = normalizePhoneBrFromCnpj(firstPhone);
  const email = String(raw.email || '').trim().toLowerCase();

  const normalized = {
    document: formatCnpj(digits),
    documentDigits: digits,
    legalName,
    tradeName,
    cep,
    street,
    number,
    district,
    city,
    state,
    phone,
    email: email && email.includes('@') ? email : '',
    status: String(raw.situacao || '').trim(),
    source: 'receitaws'
  };
  normalized.fullAddress = composeAddressLine(normalized);
  return normalized;
}

/**
 * Consulta segura de CNPJ (anti-SSRF: aceita apenas 14 dígitos validados e URLs allowlisted fixas).
 */
async function lookupCnpj(rawCnpj) {
  const digits = onlyDigits(rawCnpj);
  if (digits.length !== 14 || !isValidCnpjDigits(digits)) {
    throw new Error('CNPJ inválido. Informe os 14 dígitos válidos.');
  }

  const cached = cnpjCache.get(digits);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let data = null;

  // Provedor 1: BrasilAPI (allowlisted hardcoded)
  try {
    const res = await axios.get(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, {
      timeout: 7000,
      headers: { Accept: 'application/json', 'User-Agent': 'NeoxyAI/1.0' }
    });
    if (res.data && (res.data.razao_social || res.data.nome_fantasia)) {
      data = normalizeBrasilApiCnpj(res.data, digits);
    }
  } catch (err) {
    logger.warn({ cnpj: digits, err: err.message }, 'BrasilAPI CNPJ indisponível, tentando fallback ReceitaWS');
  }

  // Provedor 2 (fallback): ReceitaWS (allowlisted hardcoded)
  if (!data) {
    try {
      const res = await axios.get(`https://receitaws.com.br/v1/cnpj/${digits}`, {
        timeout: 7000,
        headers: { Accept: 'application/json', 'User-Agent': 'NeoxyAI/1.0' }
      });
      if (res.data && res.data.status !== 'ERROR' && (res.data.nome || res.data.fantasia)) {
        data = normalizeReceitaWsCnpj(res.data, digits);
      }
    } catch (err) {
      logger.warn({ cnpj: digits, err: err.message }, 'ReceitaWS CNPJ indisponível');
    }
  }

  if (!data) {
    throw new Error('Não foi possível localizar os dados deste CNPJ no momento. Preencha manualmente.');
  }

  if (cnpjCache.size > 500) {
    const firstKey = cnpjCache.keys().next().value;
    if (firstKey) cnpjCache.delete(firstKey);
  }
  cnpjCache.set(digits, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}

/**
 * Consulta segura de CEP (anti-SSRF: aceita apenas 8 dígitos numéricos e URLs allowlisted fixas).
 */
async function lookupCep(rawCep) {
  const digits = onlyDigits(rawCep);
  if (!/^\d{8}$/.test(digits)) {
    throw new Error('CEP inválido. Informe os 8 dígitos.');
  }

  const cached = cepCache.get(digits);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let data = null;

  // Provedor 1: ViaCEP (allowlisted hardcoded)
  try {
    const res = await axios.get(`https://viacep.com.br/ws/${digits}/json/`, {
      timeout: 6000,
      headers: { Accept: 'application/json', 'User-Agent': 'NeoxyAI/1.0' }
    });
    if (res.data && !res.data.erro && res.data.localidade) {
      data = {
        cep: formatCep(digits),
        street: String(res.data.logradouro || '').trim(),
        district: String(res.data.bairro || '').trim(),
        city: String(res.data.localidade || '').trim(),
        state: String(res.data.uf || '').trim().toUpperCase().slice(0, 2),
        source: 'viacep'
      };
    }
  } catch (err) {
    logger.warn({ cep: digits, err: err.message }, 'ViaCEP indisponível, tentando fallback BrasilAPI CEP');
  }

  // Provedor 2: BrasilAPI CEP (allowlisted hardcoded)
  if (!data) {
    try {
      const res = await axios.get(`https://brasilapi.com.br/api/cep/v1/${digits}`, {
        timeout: 6000,
        headers: { Accept: 'application/json', 'User-Agent': 'NeoxyAI/1.0' }
      });
      if (res.data && res.data.city) {
        data = {
          cep: formatCep(digits),
          street: String(res.data.street || '').trim(),
          district: String(res.data.neighborhood || '').trim(),
          city: String(res.data.city || '').trim(),
          state: String(res.data.state || '').trim().toUpperCase().slice(0, 2),
          source: 'brasilapi'
        };
      }
    } catch (err) {
      logger.warn({ cep: digits, err: err.message }, 'BrasilAPI CEP indisponível');
    }
  }

  if (!data) {
    throw new Error('CEP não encontrado. Verifique o número informado.');
  }

  if (cepCache.size > 1000) {
    const firstKey = cepCache.keys().next().value;
    if (firstKey) cepCache.delete(firstKey);
  }
  cepCache.set(digits, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}

module.exports = {
  lookupCnpj,
  lookupCep,
  isValidCnpjDigits,
  formatCnpj,
  formatCep
};
