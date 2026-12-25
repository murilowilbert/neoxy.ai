import { getToken } from './api';

const SAFE_DATA_MIME_RE =
  /^data:(application\/pdf|application\/xml|text\/xml|image\/(?:png|jpeg|jpg|webp|gif));base64,([a-zA-Z0-9+/=\s]+)$/i;

function isSafeDirectUrl(url: string): boolean {
  if (/^\/uploads\/[a-zA-Z0-9._-]+(?:\?[^#]*)?(?:#.*)?$/.test(url)) return true;
  if (/^blob:/i.test(url)) return true;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function base64DataUrlToBlob(dataUrl: string, fallbackMime?: string): Blob | null {
  const match = dataUrl.match(SAFE_DATA_MIME_RE);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1];
  const rawBase64 = match[2].replace(/\s+/g, '');
  const binary = atob(rawBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: fallbackMime || mime });
}

/**
 * Abre a URL em exatamente UMA nova aba com `noopener noreferrer`.
 * Evita `window.open(..., '_blank', 'noopener,noreferrer')` porque a spec HTML
 * sempre retorna `null` nesse modo, causando disparo duplicado quando há fallback.
 */
function openUrlInSingleTab(url: string, fileName?: string) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (fileName) {
    link.setAttribute('data-filename', fileName);
  }
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/**
 * Abre um anexo (PDF, XML ou imagem) com segurança em uma única nova aba.
 * Suporta URLs `/uploads/...`, `http(s)://`, `blob:`, endpoints autenticados `/api/...`
 * e `data:` restritos a tipos seguros (PDF, XML e imagens).
 */
export async function openAttachmentUrl(
  rawUrl: string,
  fileName?: string,
  mimeType?: string
): Promise<boolean> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Documento sem URL disponível para abertura.');
  }

  // Bloqueia esquemas perigosos e URLs protocol-relative (`//evil.com`).
  if (/^(javascript|vbscript):/i.test(trimmed) || /^\/\//.test(trimmed)) {
    throw new Error('Endereço de documento inválido ou não permitido.');
  }
  if (/^data:text\/html/i.test(trimmed)) {
    throw new Error('Tipo de arquivo não permitido para abertura direta.');
  }

  // Caso 1: data URL permitida (PDF, XML ou imagem)
  if (/^data:/i.test(trimmed)) {
    const blob = base64DataUrlToBlob(trimmed, mimeType);
    if (!blob) {
      throw new Error('Formato de arquivo embutido não suportado para visualização direta.');
    }
    const objectUrl = URL.createObjectURL(blob);
    openUrlInSingleTab(objectUrl, fileName);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return true;
  }

  // Caso 2: endpoint autenticado `/api/...`
  if (/^\/api\//.test(trimmed)) {
    const token = getToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch(trimmed, { method: 'GET', headers });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Erro HTTP ${res.status} ao abrir documento.`);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    openUrlInSingleTab(objectUrl, fileName);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return true;
  }

  // Caso 3: `/uploads/...`, `https://`, `http://`, `blob:`
  if (isSafeDirectUrl(trimmed)) {
    openUrlInSingleTab(trimmed, fileName);
    return true;
  }

  throw new Error('Endereço de documento inválido ou não permitido.');
}
