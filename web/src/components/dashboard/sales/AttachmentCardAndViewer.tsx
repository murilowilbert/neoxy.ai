import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Maximize2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { SalesAttachment } from './types';

export type AttachmentKind = 'image' | 'pdf' | 'docx' | 'doc' | 'spreadsheet' | 'text' | 'other';

export type AttachmentPreviewData =
  | { kind: 'image'; sizeBytes?: number }
  | { kind: 'pdf'; sizeBytes?: number }
  | {
      kind: 'docx';
      blocks: Array<
        | { type: 'heading'; level?: number; text: string }
        | { type: 'paragraph'; text: string }
        | { type: 'table'; rows: string[][] }
      >;
      wordCount?: number;
      truncated?: boolean;
      notice?: string;
    }
  | {
      kind: 'spreadsheet';
      sheets: Array<{ name: string; rows: string[][]; totalRows: number }>;
    }
  | {
      kind: 'doc';
      paragraphs: string[];
      notice?: string;
    }
  | {
      kind: 'text';
      text: string;
      truncated?: boolean;
    }
  | { kind: 'other'; sizeBytes?: number };

export function resolveAttachmentKind(att: SalesAttachment): AttachmentKind {
  const mime = String(att.mimeType || '').toLowerCase().split(';')[0].trim();
  const extSource = String(att.fileName || att.url || '').split('?')[0].split('#')[0].toLowerCase();
  const ext = extSource.includes('.') ? extSource.split('.').pop() || '' : '';

  if (att.mediaType === 'image' || mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.includes('wordprocessingml') || ext === 'docx') return 'docx';
  if (mime === 'application/msword' || ext === 'doc') return 'doc';
  if (mime.includes('spreadsheetml') || mime === 'application/vnd.ms-excel' || ext === 'xlsx' || ext === 'xls') {
    return 'spreadsheet';
  }
  if (mime === 'text/plain' || ext === 'txt') return 'text';
  return 'other';
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function downloadAttachment(att: SalesAttachment): Promise<void> {
  const fileName = att.fileName || 'anexo';
  try {
    const res = await fetch(att.url);
    if (!res.ok) throw new Error('download_failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  } catch {
    const a = document.createElement('a');
    a.href = att.url;
    a.download = fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

function buildReadableHtmlBlob(att: SalesAttachment, preview: AttachmentPreviewData): string {
  const safeTitle = escapeHtml(att.fileName || 'Documento');
  const safeDownloadUrl = escapeHtml(new URL(att.url, window.location.origin).href);

  let bodyHtml = '';
  if (preview.kind === 'docx') {
    if (preview.notice) {
      bodyHtml += `<p class="notice">${escapeHtml(preview.notice)}</p>`;
    }
    if (preview.blocks.length === 0) {
      bodyHtml += `<p class="empty">Nenhum texto legível encontrado neste documento.</p>`;
    } else {
      for (const blk of preview.blocks) {
        if (blk.type === 'heading') {
          const tag = blk.level === 1 ? 'h1' : blk.level === 2 ? 'h2' : 'h3';
          bodyHtml += `<${tag}>${escapeHtml(blk.text)}</${tag}>`;
        } else if (blk.type === 'paragraph') {
          bodyHtml += `<p>${escapeHtml(blk.text).replace(/\n/g, '<br/>')}</p>`;
        } else if (blk.type === 'table') {
          bodyHtml += '<div class="table-wrap"><table>';
          blk.rows.forEach((row, rIdx) => {
            const cellTag = rIdx === 0 ? 'th' : 'td';
            bodyHtml += '<tr>' + row.map((c) => `<${cellTag}>${escapeHtml(c)}</${cellTag}>`).join('') + '</tr>';
          });
          bodyHtml += '</table></div>';
        }
      }
    }
    if (preview.truncated) {
      bodyHtml += `<p class="notice">Pré-visualização resumida. Baixe o arquivo para ver o conteúdo completo.</p>`;
    }
  } else if (preview.kind === 'doc') {
    if (preview.notice) {
      bodyHtml += `<p class="notice">${escapeHtml(preview.notice)}</p>`;
    }
    if (preview.paragraphs.length === 0) {
      bodyHtml += `<p class="empty">Não foi possível extrair texto deste arquivo .doc legado.</p>`;
    } else {
      for (const p of preview.paragraphs) {
        bodyHtml += `<p>${escapeHtml(p)}</p>`;
      }
    }
  } else if (preview.kind === 'spreadsheet') {
    if (preview.sheets.length === 0) {
      bodyHtml += `<p class="empty">Planilha vazia.</p>`;
    } else {
      for (const sheet of preview.sheets) {
        bodyHtml += `<h2>${escapeHtml(sheet.name)} (${sheet.totalRows} linhas)</h2><div class="table-wrap"><table>`;
        sheet.rows.forEach((row, rIdx) => {
          const cellTag = rIdx === 0 ? 'th' : 'td';
          bodyHtml += '<tr>' + row.map((c) => `<${cellTag}>${escapeHtml(c)}</${cellTag}>`).join('') + '</tr>';
        });
        bodyHtml += '</table></div>';
      }
    }
  } else if (preview.kind === 'text') {
    bodyHtml += `<pre>${escapeHtml(preview.text)}</pre>`;
    if (preview.truncated) {
      bodyHtml += `<p class="notice">Pré-visualização resumida. Baixe o arquivo para ver o conteúdo completo.</p>`;
    }
  } else {
    bodyHtml += `<p class="empty">Este formato não possui pré-visualização inline. Use o botão abaixo para baixar o arquivo original.</p>`;
  }

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${safeTitle}</title>
<style>
  body{margin:0;background:#f4f4f2;color:#0a0a0b;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.6}
  header{position:sticky;top:0;background:#fff;border-bottom:1px solid #e4e4e7;padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:12px;z-index:10}
  header h1{font-size:14px;font-weight:700;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .btn{display:inline-flex;align-items:center;padding:8px 14px;border-radius:999px;background:#0a0a0b;color:#d4ff00;text-decoration:none;font-size:12px;font-weight:700;flex-shrink:0}
  main{max-width:860px;margin:28px auto;background:#fff;border:1px solid #e4e4e7;border-radius:14px;padding:36px 40px;box-shadow:0 6px 24px rgba(0,0,0,.05)}
  main h1{font-size:24px;margin:0 0 12px}
  main h2{font-size:18px;margin:22px 0 8px}
  main h3{font-size:15px;margin:16px 0 6px}
  p{font-size:14px;margin:0 0 12px;white-space:pre-wrap;word-break:break-word}
  pre{font-size:13px;background:#fafafa;border:1px solid #e4e4e7;padding:16px;border-radius:8px;overflow:auto;white-space:pre-wrap;word-break:break-word}
  .notice{background:#fef9c3;border:1px solid #fde047;color:#713f12;padding:10px 14px;border-radius:8px;font-size:12px;margin:0 0 16px}
  .empty{color:#71717a;font-size:13px;text-align:center;padding:24px 0}
  .table-wrap{overflow-x:auto;margin:14px 0}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{border:1px solid #e4e4e7;padding:7px 10px;text-align:left;vertical-align:top}
  th{background:#f4f4f5;font-weight:700}
</style>
</head>
<body>
  <header>
    <h1>${safeTitle}</h1>
    <a class="btn" href="${safeDownloadUrl}" download="${safeTitle}">Baixar original</a>
  </header>
  <main>${bodyHtml}</main>
</body>
</html>`;
}

export async function openAttachmentInNewTab(
  att: SalesAttachment,
  preview?: AttachmentPreviewData | null
): Promise<void> {
  const kind = resolveAttachmentKind(att);
  if (kind === 'image') {
    window.open(att.url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (kind === 'pdf') {
    try {
      const res = await fetch(att.url);
      if (!res.ok) throw new Error('pdf_fetch_failed');
      const raw = await res.blob();
      const pdfBlob = new Blob([raw], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(pdfBlob);
      const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        window.open(att.url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      window.open(att.url, '_blank', 'noopener,noreferrer');
    }
    return;
  }

  if (preview && (preview.kind === 'docx' || preview.kind === 'doc' || preview.kind === 'spreadsheet' || preview.kind === 'text')) {
    const html = buildReadableHtmlBlob(att, preview);
    const blobUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      window.open(att.url, '_blank', 'noopener,noreferrer');
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    return;
  }

  window.open(att.url, '_blank', 'noopener,noreferrer');
}

function getKindBadge(kind: AttachmentKind, att: SalesAttachment): { label: string; className: string } {
  const ext = (att.fileName || '').split('.').pop()?.toUpperCase().slice(0, 4) || '';
  switch (kind) {
    case 'image':
      return { label: ext && ext.length <= 4 ? ext : 'IMG', className: 'bg-zinc-900/75 text-white' };
    case 'pdf':
      return { label: 'PDF', className: 'bg-rose-600/90 text-white' };
    case 'docx':
      return { label: 'DOCX', className: 'bg-blue-600/90 text-white' };
    case 'doc':
      return { label: 'DOC', className: 'bg-blue-600/90 text-white' };
    case 'spreadsheet':
      return { label: ext === 'XLS' ? 'XLS' : 'XLSX', className: 'bg-emerald-600/90 text-white' };
    case 'text':
      return { label: 'TXT', className: 'bg-zinc-700/90 text-white' };
    default:
      return { label: ext || 'ARQ', className: 'bg-zinc-700/90 text-white' };
  }
}

function useAttachmentPreviewAsset(
  tenantSlug: string,
  att: SalesAttachment | null,
  cachedPreview?: AttachmentPreviewData | null,
  onLoaded?: (attId: string, data: AttachmentPreviewData) => void
) {
  const kind = att ? resolveAttachmentKind(att) : 'other';
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  // PDF Blob URL para pré-visualização inline nativa
  useEffect(() => {
    if (!att || kind !== 'pdf') {
      setPdfBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(false);

    fetch(att.url)
      .then((res) => {
        if (!res.ok) throw new Error('pdf_error');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        setPdfBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [att?.id, att?.url, kind]);

  // Preview estruturado para DOCX / DOC / XLSX / XLS / TXT
  useEffect(() => {
    if (!att) return;
    if (kind !== 'docx' && kind !== 'doc' && kind !== 'spreadsheet' && kind !== 'text') return;
    if (cachedPreview) return;

    let active = true;
    setLoading(true);
    setError(false);

    const qs = new URLSearchParams({
      url: att.url,
      fileName: att.fileName || '',
      mimeType: att.mimeType || ''
    }).toString();

    apiFetch(`/api/tenants/${tenantSlug}/sales/attachments/preview?${qs}`)
      .then((res) => {
        if (!active) return;
        if (res?.preview) {
          onLoaded?.(att.id, res.preview);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tenantSlug, att?.id, att?.url, kind, cachedPreview]);

  return { kind, pdfBlobUrl, loading, error };
}

interface SalesAttachmentCardProps {
  tenantSlug: string;
  attachment: SalesAttachment;
  preview?: AttachmentPreviewData | null;
  onPreviewLoaded: (attId: string, data: AttachmentPreviewData) => void;
  onCaptionChange: (attId: string, caption: string) => void;
  onRemove: (attId: string) => void;
  onOpenFullscreen: () => void;
}

export const SalesAttachmentCard: React.FC<SalesAttachmentCardProps> = ({
  tenantSlug,
  attachment: att,
  preview,
  onPreviewLoaded,
  onCaptionChange,
  onRemove,
  onOpenFullscreen
}) => {
  const { kind, pdfBlobUrl, loading, error } = useAttachmentPreviewAsset(
    tenantSlug,
    att,
    preview,
    onPreviewLoaded
  );
  const badge = getKindBadge(kind, att);
  const sizeLabel = formatFileSize(att.sizeBytes);

  const renderCardPreview = () => {
    if (kind === 'image') {
      return (
        <img
          src={att.url}
          alt={att.caption || att.fileName}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      );
    }

    if (kind === 'pdf') {
      if (pdfBlobUrl) {
        return (
          <iframe
            title={att.fileName}
            src={`${pdfBlobUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
            className="w-full h-full border-0 pointer-events-none bg-white"
          />
        );
      }
      return (
        <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-center">
          {loading ? (
            <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
          ) : (
            <FileText className="w-8 h-8 text-rose-500" />
          )}
          <span className="text-[11px] font-medium text-[var(--nx-muted)]">
            {loading ? 'Carregando PDF...' : error ? 'Prévia indisponível' : att.fileName}
          </span>
        </div>
      );
    }

    if (kind === 'docx' && preview?.kind === 'docx' && preview.blocks.length > 0) {
      const miniBlocks = preview.blocks.slice(0, 5);
      return (
        <div className="w-full h-full p-2.5 flex items-start justify-center bg-[var(--nx-surface-alt)] overflow-hidden">
          <div className="w-full h-full rounded-md bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-sm px-3 pt-7 pb-6 overflow-hidden text-left">
            <div className="space-y-1">
              {miniBlocks.map((blk, idx) => {
                if (blk.type === 'heading') {
                  return (
                    <p
                      key={idx}
                      className="text-[10.5px] font-bold text-zinc-900 dark:text-zinc-100 leading-tight line-clamp-1"
                    >
                      {blk.text}
                    </p>
                  );
                }
                if (blk.type === 'paragraph') {
                  return (
                    <p
                      key={idx}
                      className="text-[9.5px] text-zinc-600 dark:text-zinc-300 leading-snug line-clamp-2"
                    >
                      {blk.text}
                    </p>
                  );
                }
                const firstRow = blk.rows[0] || [];
                return (
                  <div
                    key={idx}
                    className="grid gap-1 border border-zinc-200 dark:border-zinc-700 rounded p-1 bg-zinc-50 dark:bg-zinc-800/70"
                    style={{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, firstRow.length))}, minmax(0, 1fr))` }}
                  >
                    {firstRow.slice(0, 3).map((cell, ci) => (
                      <span key={ci} className="text-[8px] font-medium text-zinc-600 dark:text-zinc-300 truncate">
                        {cell || '—'}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (kind === 'doc' && preview?.kind === 'doc' && preview.paragraphs.length > 0) {
      return (
        <div className="w-full h-full p-2.5 flex items-start justify-center bg-[var(--nx-surface-alt)] overflow-hidden">
          <div className="w-full h-full rounded-md bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-sm px-3 pt-7 pb-6 overflow-hidden text-left space-y-1">
            {preview.paragraphs.slice(0, 4).map((p, idx) => (
              <p key={idx} className="text-[9.5px] text-zinc-600 dark:text-zinc-300 leading-snug line-clamp-2">
                {p}
              </p>
            ))}
          </div>
        </div>
      );
    }

    if (kind === 'spreadsheet' && preview?.kind === 'spreadsheet' && preview.sheets[0]?.rows.length) {
      const sheetRows = preview.sheets[0].rows.slice(0, 4);
      const colCount = Math.min(4, Math.max(1, ...sheetRows.map((r) => r.length)));
      return (
        <div className="w-full h-full p-2.5 bg-[var(--nx-surface-alt)] overflow-hidden">
          <div className="w-full h-full rounded-md bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-sm pt-7 pb-6 px-2 overflow-hidden">
            <table className="w-full border-collapse table-fixed">
              <tbody>
                {sheetRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {Array.from({ length: colCount }).map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className={`border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[8.5px] truncate ${
                          rIdx === 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 font-semibold text-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {row[cIdx] || ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (kind === 'text' && preview?.kind === 'text' && preview.text.trim()) {
      return (
        <div className="w-full h-full p-2.5 bg-[var(--nx-surface-alt)] overflow-hidden">
          <div className="w-full h-full rounded-md bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-sm px-3 pt-7 pb-6 overflow-hidden text-left">
            <p className="text-[9.5px] font-mono text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap leading-snug line-clamp-5">
              {preview.text.trim().slice(0, 400)}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center gap-1.5 px-3 text-center">
        {loading ? (
          <Loader2 className="w-6 h-6 animate-spin text-[var(--nx-primary)]" />
        ) : kind === 'spreadsheet' ? (
          <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
        ) : (
          <FileText className="w-8 h-8 text-[var(--nx-primary)]" />
        )}
        <span className="text-xs font-semibold text-[var(--nx-text)] truncate max-w-[200px]">
          {loading ? 'Carregando prévia...' : att.fileName}
        </span>
        {error && !loading && (
          <span className="text-[10px] text-[var(--nx-subtle)]">Clique para abrir ou baixar</span>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid={`sales-attachment-card-${att.id}`}
      className="group rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden flex flex-col"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenFullscreen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenFullscreen();
          }
        }}
        className="relative h-40 bg-[var(--nx-bg)] flex items-center justify-center overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nx-primary)]"
      >
        {renderCardPreview()}

        {/* Badge do formato */}
        <span
          className={`absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wide backdrop-blur-sm shadow-sm ${badge.className}`}
        >
          {badge.label}
        </span>

        {/* Ações rápidas flutuantes */}
        <div
          className="absolute top-2 right-2 z-10 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            data-testid={`sales-attachment-fullscreen-${att.id}`}
            onClick={onOpenFullscreen}
            title="Ver em tela cheia"
            aria-label="Ver em tela cheia"
            className="w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`sales-attachment-open-${att.id}`}
            onClick={() => {
              void openAttachmentInNewTab(att, preview);
            }}
            title="Abrir em nova aba"
            aria-label="Abrir em nova aba"
            className="w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`sales-attachment-download-${att.id}`}
            onClick={() => {
              void downloadAttachment(att);
            }}
            title="Baixar arquivo"
            aria-label="Baixar arquivo"
            className="w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`sales-attachment-remove-${att.id}`}
            onClick={() => onRemove(att.id)}
            title="Remover anexo"
            aria-label="Remover anexo"
            className="w-7 h-7 rounded-lg bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Faixa inferior translúcida com nome e tamanho */}
        <div className="absolute inset-x-0 bottom-0 z-10 px-2.5 py-1.5 bg-gradient-to-t from-black/75 via-black/45 to-transparent flex items-center justify-between gap-2 pointer-events-none">
          <span className="text-[11px] font-medium text-white truncate drop-shadow-sm">
            {att.fileName}
          </span>
          {sizeLabel && (
            <span className="text-[10px] text-white/85 tabular-data shrink-0 drop-shadow-sm">
              {sizeLabel}
            </span>
          )}
        </div>
      </div>

      {/* Campo de legenda abaixo de cada foto/documento */}
      <div className="p-2.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
        <input
          type="text"
          value={att.caption || ''}
          data-testid={`sales-attachment-caption-${att.id}`}
          onChange={(e) => onCaptionChange(att.id, e.target.value)}
          placeholder="Adicionar legenda ou contexto..."
          className="w-full h-9 px-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
        />
      </div>
    </div>
  );
};

interface SalesAttachmentLightboxModalProps {
  tenantSlug: string;
  attachments: SalesAttachment[];
  activeIndex: number;
  previews: Record<string, AttachmentPreviewData>;
  onPreviewLoaded: (attId: string, data: AttachmentPreviewData) => void;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export const SalesAttachmentLightboxModal: React.FC<SalesAttachmentLightboxModalProps> = ({
  tenantSlug,
  attachments,
  activeIndex,
  previews,
  onPreviewLoaded,
  onChangeIndex,
  onClose
}) => {
  const att = attachments[activeIndex] || null;
  const cachedPreview = att ? previews[att.id] : null;
  const { kind, pdfBlobUrl, loading, error } = useAttachmentPreviewAsset(
    tenantSlug,
    att,
    cachedPreview,
    onPreviewLoaded
  );
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  useEffect(() => {
    setZoom(1);
    setActiveSheetIdx(0);
  }, [activeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && attachments.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex - 1 + attachments.length) % attachments.length);
      } else if (e.key === 'ArrowRight' && attachments.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex + 1) % attachments.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, attachments.length, onChangeIndex, onClose]);

  const badge = useMemo(() => (att ? getKindBadge(kind, att) : null), [att, kind]);

  if (!att || typeof document === 'undefined') return null;

  const sizeLabel = formatFileSize(att.sizeBytes);
  const canNavigate = attachments.length > 1;

  const cycleZoomIn = () => setZoom((z) => (z === 1 ? 1.5 : 2));
  const cycleZoomOut = () => setZoom((z) => (z === 2 ? 1.5 : 1));

  const renderContent = () => {
    if (kind === 'image') {
      return (
        <div className="w-full h-full overflow-auto flex items-center justify-center p-4">
          <img
            src={att.url}
            alt={att.caption || att.fileName}
            style={{
              transform: zoom === 1 ? undefined : `scale(${zoom})`,
              transformOrigin: 'center center'
            }}
            className="max-h-[80vh] max-w-full object-contain rounded-lg shadow-2xl transition-transform duration-150"
          />
        </div>
      );
    }

    if (kind === 'pdf') {
      if (pdfBlobUrl) {
        return (
          <iframe
            title={att.fileName}
            src={pdfBlobUrl}
            className="w-full h-full rounded-xl border border-white/10 bg-white"
          />
        );
      }
      return (
        <div className="flex flex-col items-center justify-center gap-3 text-white/90">
          {loading ? (
            <Loader2 className="w-8 h-8 animate-spin text-[var(--nx-primary)]" />
          ) : (
            <FileText className="w-12 h-12 text-rose-400" />
          )}
          <p className="text-sm font-medium">
            {loading
              ? 'Carregando PDF...'
              : error
              ? 'Não foi possível carregar a pré-visualização inline.'
              : att.fileName}
          </p>
        </div>
      );
    }

    if (kind === 'docx' && cachedPreview?.kind === 'docx') {
      return (
        <div className="w-full h-full overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-2xl p-6 sm:p-10 text-left space-y-4">
            {cachedPreview.notice && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                {cachedPreview.notice}
              </div>
            )}
            {cachedPreview.blocks.length === 0 ? (
              <p className="text-sm text-[var(--nx-muted)] text-center py-10">
                Nenhum texto legível encontrado neste arquivo DOCX.
              </p>
            ) : (
              cachedPreview.blocks.map((blk, idx) => {
                if (blk.type === 'heading') {
                  if (blk.level === 1) {
                    return (
                      <h2 key={idx} className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 leading-tight">
                        {blk.text}
                      </h2>
                    );
                  }
                  if (blk.level === 2) {
                    return (
                      <h3 key={idx} className="text-lg font-bold text-zinc-900 dark:text-zinc-100 pt-2">
                        {blk.text}
                      </h3>
                    );
                  }
                  return (
                    <h4 key={idx} className="text-base font-semibold text-zinc-800 dark:text-zinc-200 pt-1">
                      {blk.text}
                    </h4>
                  );
                }
                if (blk.type === 'paragraph') {
                  return (
                    <p
                      key={idx}
                      className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap break-words"
                    >
                      {blk.text}
                    </p>
                  );
                }
                return (
                  <div key={idx} className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {blk.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-zinc-100 dark:bg-zinc-800 font-semibold' : ''}>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="border-b border-r last:border-r-0 border-zinc-200 dark:border-zinc-700 px-3 py-2 text-zinc-800 dark:text-zinc-200 align-top"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })
            )}
            {cachedPreview.truncated && (
              <p className="text-xs text-zinc-500 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                Pré-visualização resumida. Clique em Baixar para abrir o arquivo completo.
              </p>
            )}
          </div>
        </div>
      );
    }

    if (kind === 'doc' && cachedPreview?.kind === 'doc') {
      return (
        <div className="w-full h-full overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-2xl p-6 sm:p-10 text-left space-y-3">
            {cachedPreview.notice && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                {cachedPreview.notice}
              </div>
            )}
            {cachedPreview.paragraphs.length === 0 ? (
              <p className="text-sm text-[var(--nx-muted)] text-center py-10">
                Não foi possível extrair texto deste arquivo .doc legado.
              </p>
            ) : (
              cachedPreview.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed break-words">
                  {p}
                </p>
              ))
            )}
          </div>
        </div>
      );
    }

    if (kind === 'spreadsheet' && cachedPreview?.kind === 'spreadsheet') {
      const sheets = cachedPreview.sheets || [];
      const currentSheet = sheets[activeSheetIdx] || sheets[0];
      return (
        <div className="w-full h-full flex flex-col max-w-6xl mx-auto bg-white dark:bg-zinc-900 rounded-xl border border-[var(--nx-border)] shadow-2xl overflow-hidden">
          {sheets.length > 1 && (
            <div className="flex items-center gap-1 px-3 py-2 border-b border-[var(--nx-border)] bg-[var(--nx-surface-alt)] overflow-x-auto shrink-0">
              {sheets.map((sh, idx) => (
                <button
                  key={sh.name}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    idx === activeSheetIdx
                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                      : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface)]'
                  }`}
                >
                  {sh.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex-1 overflow-auto p-3">
            {currentSheet && currentSheet.rows.length > 0 ? (
              <table className="w-full border-collapse text-xs">
                <tbody>
                  {currentSheet.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        rIdx === 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 font-semibold sticky top-0 z-10'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-zinc-800 dark:text-zinc-200 whitespace-nowrap"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-[var(--nx-muted)] text-center py-12">Planilha sem linhas preenchidas.</p>
            )}
          </div>
          {currentSheet && currentSheet.totalRows > currentSheet.rows.length && (
            <div className="px-4 py-2 border-t border-[var(--nx-border)] text-[11px] text-[var(--nx-muted)] bg-[var(--nx-surface-alt)]">
              Exibindo {currentSheet.rows.length} de {currentSheet.totalRows} linhas. Baixe o arquivo para ver tudo.
            </div>
          )}
        </div>
      );
    }

    if (kind === 'text' && cachedPreview?.kind === 'text') {
      return (
        <div className="w-full h-full overflow-y-auto px-4 py-6">
          <div className="max-w-3xl mx-auto rounded-xl bg-white dark:bg-zinc-900 border border-[var(--nx-border)] shadow-2xl p-6 text-left">
            <pre className="text-xs sm:text-sm font-mono text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
              {cachedPreview.text}
            </pre>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center gap-3 text-white/90 text-center px-6">
        {loading ? (
          <Loader2 className="w-8 h-8 animate-spin text-[var(--nx-primary)]" />
        ) : (
          <FileText className="w-12 h-12 text-white/70" />
        )}
        <p className="text-sm font-medium">
          {loading
            ? 'Gerando pré-visualização...'
            : error
            ? 'Pré-visualização indisponível para este arquivo.'
            : 'Use os botões acima para abrir ou baixar o arquivo.'}
        </p>
      </div>
    );
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizando ${att.fileName}`}
      data-testid="sales-attachment-lightbox"
      className="fixed inset-0 z-[10080] bg-black/85 backdrop-blur-sm flex flex-col"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b border-white/10 bg-black/40 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {badge && (
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shrink-0 ${badge.className}`}>
              {badge.label}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-white truncate">{att.fileName}</p>
            {(sizeLabel || canNavigate) && (
              <p className="text-[10.5px] text-white/65 tabular-data">
                {[canNavigate ? `${activeIndex + 1} / ${attachments.length}` : '', sizeLabel]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {kind === 'image' && (
            <>
              <button
                type="button"
                onClick={cycleZoomOut}
                disabled={zoom === 1}
                aria-label="Reduzir zoom"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-semibold text-white/80 tabular-data w-9 text-center hidden sm:inline">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={cycleZoomIn}
                disabled={zoom === 2}
                aria-label="Aumentar zoom"
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              void openAttachmentInNewTab(att, cachedPreview);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Abrir</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void downloadAttachment(att);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Baixar</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Palco Central */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center p-2 sm:p-5 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {canNavigate && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex - 1 + attachments.length) % attachments.length)}
            aria-label="Anexo anterior"
            className="absolute left-2 sm:left-4 z-20 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="w-full h-full flex items-center justify-center min-w-0 min-h-0">{renderContent()}</div>

        {canNavigate && (
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex + 1) % attachments.length)}
            aria-label="Próximo anexo"
            className="absolute right-2 sm:right-4 z-20 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Legenda */}
      {att.caption && (
        <div
          className="px-4 py-2.5 text-center border-t border-white/10 bg-black/40 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-xs sm:text-sm text-white/90 max-w-3xl mx-auto">{att.caption}</p>
        </div>
      )}
    </div>,
    document.body
  );
};
