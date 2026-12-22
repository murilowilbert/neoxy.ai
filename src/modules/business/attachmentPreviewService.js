const zlib = require('zlib');
const XLSX = require('xlsx');

const MAX_BLOCKS = 300;
const MAX_SHEETS = 5;
const MAX_SHEET_ROWS = 80;
const MAX_SHEET_COLS = 20;
const MAX_TEXT_CHARS = 60000;

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function readZipEntryBuffer(zipBuffer, targetEntryName) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) return null;

  // Localiza EOCD (End of Central Directory) — assinatura 0x06054b50
  const maxCommentSearch = Math.min(zipBuffer.length, 65557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= zipBuffer.length - maxCommentSearch; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= zipBuffer.length) return null;

  const wanted = String(targetEntryName || '').replace(/\\/g, '/').toLowerCase();
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= zipBuffer.length; i += 1) {
    if (zipBuffer.readUInt32LE(ptr) !== 0x02014b50) break;

    const method = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(ptr + 24);
    const fileNameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);

    const nameStart = ptr + 46;
    const nameEnd = nameStart + fileNameLen;
    if (nameEnd > zipBuffer.length) break;

    const entryName = zipBuffer.slice(nameStart, nameEnd).toString('utf8').replace(/\\/g, '/');
    ptr = nameEnd + extraLen + commentLen;

    if (entryName.toLowerCase() !== wanted) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) return null;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
    if (uncompressedSize > 20 * 1024 * 1024) {
      throw new Error('Conteúdo XML do documento excede o limite de pré-visualização.');
    }

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) return null;

    const compressedSlice = zipBuffer.slice(dataStart, dataEnd);
    if (method === 0) return compressedSlice;
    if (method === 8) {
      return zlib.inflateRawSync(compressedSlice, { maxOutputLength: 20 * 1024 * 1024 });
    }
    return null;
  }

  return null;
}

function extractParagraphText(pXml) {
  let out = '';
  const tokenRegex = /<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s+[^>]*)?\/>|<w:cr\s*\/>/g;
  let match;
  while ((match = tokenRegex.exec(pXml)) !== null) {
    if (match[1] !== undefined) {
      out += decodeXmlEntities(match[1]);
    } else if (match[0].startsWith('<w:tab')) {
      out += '\t';
    } else {
      out += '\n';
    }
  }
  return out.replace(/\r/g, '').trim();
}

function detectHeadingLevel(pXml) {
  const styleMatch = pXml.match(/<w:pStyle[^>]*w:val="([^"]+)"/i);
  if (!styleMatch) return null;
  const styleVal = styleMatch[1].toLowerCase();
  if (styleVal === 'title' || styleVal === 'titulo' || styleVal === 'título') return 1;
  const numMatch = styleVal.match(/(?:heading|titulo|título)\s*(\d)/);
  if (numMatch) {
    const lvl = Number(numMatch[1]);
    return Math.min(3, Math.max(1, lvl || 2));
  }
  if (styleVal.includes('subtitle') || styleVal.includes('subtitulo')) return 2;
  return null;
}

function parseDocxDocumentXml(xml) {
  const bodyMatch = xml.match(/<w:body(?:\s+[^>]*)?>([\s\S]*?)<\/w:body>/i);
  const body = bodyMatch ? bodyMatch[1] : xml;

  const blocks = [];
  let wordCount = 0;
  let truncated = false;

  // Percorre sequencialmente blocos top-level <w:tbl> e <w:p> respeitando ordem do documento
  let cursor = 0;
  while (cursor < body.length) {
    if (blocks.length >= MAX_BLOCKS) {
      truncated = true;
      break;
    }

    const nextTbl = body.indexOf('<w:tbl', cursor);
    const nextP = body.indexOf('<w:p', cursor);

    // Ignora tags que apenas começam com <w:p (ex: <w:pPr>, <w:pBdr>, <w:pStyle>)
    let validP = nextP;
    while (validP >= 0) {
      const ch = body[validP + 4];
      if (ch === '>' || ch === ' ' || ch === '/' || ch === '\t' || ch === '\n' || ch === '\r') {
        break;
      }
      validP = body.indexOf('<w:p', validP + 4);
    }

    let validTbl = nextTbl;
    while (validTbl >= 0) {
      const ch = body[validTbl + 6];
      if (ch === '>' || ch === ' ' || ch === '/' || ch === '\t' || ch === '\n' || ch === '\r') {
        break;
      }
      validTbl = body.indexOf('<w:tbl', validTbl + 6);
    }

    if (validP < 0 && validTbl < 0) break;

    if (validTbl >= 0 && (validP < 0 || validTbl < validP)) {
      const tblClose = body.indexOf('</w:tbl>', validTbl);
      if (tblClose < 0) break;
      const tblXml = body.slice(validTbl, tblClose + 8);
      cursor = tblClose + 8;

      const rows = [];
      const rowRegex = /<w:tr(?:\s+[^>]*)?>([\s\S]*?)<\/w:tr>/g;
      let rowMatch;
      while ((rowMatch = rowRegex.exec(tblXml)) !== null && rows.length < 30) {
        const cells = [];
        const cellRegex = /<w:tc(?:\s+[^>]*)?>([\s\S]*?)<\/w:tc>/g;
        let cellMatch;
        while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null && cells.length < 12) {
          const cellParagraphs = [];
          const cpRegex = /<w:p(?:\s+[^>]*)?>([\s\S]*?)<\/w:p>/g;
          let cpMatch;
          while ((cpMatch = cpRegex.exec(cellMatch[1])) !== null) {
            const txt = extractParagraphText(cpMatch[0]);
            if (txt) cellParagraphs.push(txt);
          }
          const cellText = cellParagraphs.join(' ').trim();
          cells.push(cellText);
          if (cellText) wordCount += cellText.split(/\s+/).length;
        }
        if (cells.some((c) => c.length > 0)) rows.push(cells);
      }

      if (rows.length > 0) {
        blocks.push({ type: 'table', rows });
      }
    } else {
      const pEndSelf = body.indexOf('/>', validP);
      const pTagClose = body.indexOf('>', validP);
      if (pTagClose < 0) break;

      let pXml;
      if (pEndSelf > validP && pEndSelf < pTagClose) {
        cursor = pEndSelf + 2;
        continue;
      }

      const pClose = body.indexOf('</w:p>', pTagClose);
      if (pClose < 0) break;
      pXml = body.slice(validP, pClose + 6);
      cursor = pClose + 6;

      const text = extractParagraphText(pXml);
      if (!text) continue;

      wordCount += text.split(/\s+/).filter(Boolean).length;
      const level = detectHeadingLevel(pXml);
      if (level) {
        blocks.push({ type: 'heading', level, text });
      } else {
        blocks.push({ type: 'paragraph', text });
      }
    }
  }

  return { kind: 'docx', blocks, wordCount, truncated };
}

function extractDocxPreview(buffer) {
  const xmlBuf = readZipEntryBuffer(buffer, 'word/document.xml');
  if (!xmlBuf) {
    return {
      kind: 'docx',
      blocks: [],
      wordCount: 0,
      truncated: false,
      notice: 'Não foi possível ler a estrutura interna deste arquivo DOCX.'
    };
  }
  return parseDocxDocumentXml(xmlBuf.toString('utf8'));
}

function extractSpreadsheetPreview(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const names = (workbook.SheetNames || []).slice(0, MAX_SHEETS);
  const sheets = names.map((name) => {
    const ws = workbook.Sheets[name];
    const allRows = XLSX.utils.sheet_to_json(ws, {
      header: 1,
      raw: false,
      blankrows: false,
      defval: ''
    });
    const normalized = allRows.slice(0, MAX_SHEET_ROWS).map((row) =>
      (Array.isArray(row) ? row : [])
        .slice(0, MAX_SHEET_COLS)
        .map((cell) => String(cell ?? '').trim())
    );
    return {
      name,
      rows: normalized,
      totalRows: allRows.length
    };
  });

  return { kind: 'spreadsheet', sheets };
}

function extractLegacyDocPreview(buffer) {
  // Best-effort: extrai trechos legíveis UTF-16LE e Latin-1 de binários OLE2 .doc
  const utf16Raw = buffer.toString('utf16le');
  const utf16Matches = utf16Raw.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9][A-Za-zÀ-ÖØ-öø-ÿ0-9\s.,;:!?()\-/'"R$%+@#]{12,}/g) || [];
  let candidates = utf16Matches
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => /[A-Za-zÀ-ÖØ-öø-ÿ]{3,}/.test(s) && s.length >= 16);

  if (candidates.length < 2) {
    const latinRaw = buffer.toString('latin1');
    const latinMatches = latinRaw.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9][A-Za-zÀ-ÖØ-öø-ÿ0-9\s.,;:!?()\-/'"R$%+@#]{18,}/g) || [];
    candidates = latinMatches
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => /[A-Za-zÀ-ÖØ-öø-ÿ]{4,}/.test(s) && !/(Microsoft|Normal\.dot|Root Entry|WordDocument)/i.test(s));
  }

  const seen = new Set();
  const paragraphs = [];
  for (const line of candidates) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    paragraphs.push(line.slice(0, 600));
    if (paragraphs.length >= 120) break;
  }

  return {
    kind: 'doc',
    paragraphs,
    notice:
      'Pré-visualização simplificada de arquivo .doc legado. Para ver a formatação original completa, baixe o arquivo.'
  };
}

function resolvePreviewKind(mimeType = '', fileName = '') {
  const mime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = String(fileName || '').toLowerCase().split('.').pop() || '';

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.includes('wordprocessingml') || ext === 'docx') return 'docx';
  if (mime === 'application/msword' || ext === 'doc') return 'doc';
  if (mime.includes('spreadsheetml') || mime === 'application/vnd.ms-excel' || ext === 'xlsx' || ext === 'xls') {
    return 'spreadsheet';
  }
  if (mime === 'text/plain' || ext === 'txt') return 'text';
  return 'other';
}

function extractAttachmentPreview(buffer, { mimeType = '', fileName = '' } = {}) {
  const kind = resolvePreviewKind(mimeType, fileName);
  if (kind === 'image') {
    return { kind: 'image', sizeBytes: buffer.length };
  }
  if (kind === 'pdf') {
    return { kind: 'pdf', sizeBytes: buffer.length };
  }
  if (kind === 'docx') {
    return extractDocxPreview(buffer);
  }
  if (kind === 'spreadsheet') {
    return extractSpreadsheetPreview(buffer);
  }
  if (kind === 'doc') {
    return extractLegacyDocPreview(buffer);
  }
  if (kind === 'text') {
    const fullText = buffer.toString('utf8');
    return {
      kind: 'text',
      text: fullText.slice(0, MAX_TEXT_CHARS),
      truncated: fullText.length > MAX_TEXT_CHARS
    };
  }
  return { kind: 'other', sizeBytes: buffer.length };
}

module.exports = {
  extractAttachmentPreview,
  resolvePreviewKind
};
