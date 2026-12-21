const QRCode = require('qrcode');

function stripAccentsAscii(str, maxLen = 25) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 \-./]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .toUpperCase();
}

function normalizePixKeyValue(rawKey, keyType = '') {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) return '';
  const type = String(keyType || '').toUpperCase();
  if (type === 'CNPJ' || type === 'CPF') {
    return trimmed.replace(/\D/g, '');
  }
  if (type === 'PHONE' || type === 'TELEFONE') {
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return '';
    return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
  }
  if (type === 'EMAIL') {
    return trimmed.toLowerCase();
  }
  // Auto-detecção amigável quando tipo não foi informado:
  const digits = trimmed.replace(/\D/g, '');
  if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(trimmed) || /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(trimmed)) {
    return digits;
  }
  return trimmed;
}

function emvField(id, value) {
  const val = String(value ?? '');
  const len = String(Buffer.byteLength(val, 'utf8')).padStart(2, '0');
  return `${id}${len}${val}`;
}

function crc16Ccitt(payload) {
  let crc = 0xffff;
  const buf = Buffer.from(payload, 'utf8');
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Monta o payload oficial PIX Copia e Cola (EMV BR Code - Banco Central).
 */
function buildPixBrCode({
  pixKey,
  pixKeyType = '',
  merchantName = 'EMPRESA',
  merchantCity = 'BRASIL',
  amount = null,
  txid = '***'
}) {
  const cleanKey = normalizePixKeyValue(pixKey, pixKeyType);
  if (!cleanKey) return '';

  const name = stripAccentsAscii(merchantName || 'EMPRESA', 25) || 'EMPRESA';
  const city = stripAccentsAscii(merchantCity || 'BRASIL', 15) || 'BRASIL';
  const cleanTxid = String(txid || '***')
    .replace(/[^A-Za-z0-9*]/g, '')
    .slice(0, 25) || '***';

  const gui = emvField('00', 'br.gov.bcb.pix');
  const key = emvField('01', cleanKey);
  const merchantAccountInfo = emvField('26', `${gui}${key}`);

  const fields = [
    emvField('00', '01'), // Payload Format Indicator
    merchantAccountInfo,
    emvField('52', '0000'), // Merchant Category Code
    emvField('53', '986') // Currency BRL
  ];

  const numericAmount = Number(amount);
  if (Number.isFinite(numericAmount) && numericAmount > 0) {
    fields.push(emvField('54', numericAmount.toFixed(2)));
  }

  fields.push(emvField('58', 'BR'));
  fields.push(emvField('59', name));
  fields.push(emvField('60', city));
  fields.push(emvField('62', emvField('05', cleanTxid)));

  const withoutCrc = `${fields.join('')}6304`;
  return `${withoutCrc}${crc16Ccitt(withoutCrc)}`;
}

async function generatePixQrDataUrl(params) {
  const brCode = buildPixBrCode(params);
  if (!brCode) return { brCode: '', qrDataUrl: '' };
  const qrDataUrl = await QRCode.toDataURL(brCode, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 320,
    color: { dark: '#0A0A0B', light: '#FFFFFF' }
  });
  return { brCode, qrDataUrl };
}

async function generatePixQrBuffer(params) {
  const brCode = buildPixBrCode(params);
  if (!brCode) return { brCode: '', qrBuffer: null };
  const qrBuffer = await QRCode.toBuffer(brCode, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 260,
    color: { dark: '#111827', light: '#FFFFFF' }
  });
  return { brCode, qrBuffer };
}

module.exports = {
  buildPixBrCode,
  normalizePixKeyValue,
  generatePixQrDataUrl,
  generatePixQrBuffer
};
