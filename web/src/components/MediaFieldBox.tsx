import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Link2,
  Plus,
  Trash2,
  Upload,
  Video,
  X
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface MediaFieldBoxProps {
  tenantSlug: string;
  imageUrl: string;
  videoUrl: string;
  mediaGallery?: string[];
  variant?: 'default' | 'stage';
  onChange: (next: { imageUrl: string; videoUrl: string; mediaGallery: string[] }) => void;
}

const MAX_IMAGE_MB = 5;
const MAX_VIDEO_MB = 15;
const MAX_VIDEO_SECONDS = 60;

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|mkv|ogg)(\?|$)/i.test(url) || url.toLowerCase().startsWith('data:video/');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractMediaUrlFromTransfer(dt: DataTransfer): string | null {
  const html = dt.getData('text/html') || '';
  if (html) {
    const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (imgMatch && imgMatch[1]) {
      return decodeHtmlEntities(imgMatch[1]);
    }
    const vidMatch = html.match(/<(?:video|source)[^>]+src=["']([^"']+)["']/i);
    if (vidMatch && vidMatch[1]) {
      return decodeHtmlEntities(vidMatch[1]);
    }
  }

  const uriList = (dt.getData('text/uri-list') || '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'));
  const plain = (dt.getData('text/plain') || '').trim();
  const candidate = uriList || plain;

  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    const imgUrlParam = parsed.searchParams.get('imgurl');
    if (imgUrlParam && /^https?:\/\//i.test(imgUrlParam)) {
      return imgUrlParam;
    }
  } catch {
    // Segue com valor bruto
  }

  if (/^(https?:\/\/|data:(image|video)\/)/i.test(candidate)) {
    return candidate;
  }

  return null;
}

export const MediaFieldBox: React.FC<MediaFieldBoxProps> = ({
  tenantSlug,
  imageUrl,
  videoUrl,
  mediaGallery,
  variant = 'default',
  onChange
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => {
    if (Array.isArray(mediaGallery)) {
      return mediaGallery.filter(Boolean);
    }
    return [imageUrl, videoUrl].filter(Boolean);
  }, [mediaGallery, imageUrl, videoUrl]);

  useEffect(() => {
    if (activeIndex >= items.length) {
      setActiveIndex(Math.max(0, items.length - 1));
    }
  }, [items.length, activeIndex]);

  function emitGallery(nextList: string[]) {
    const clean = Array.from(new Set(nextList.map((u) => String(u || '').trim()).filter(Boolean)));
    const firstImg = clean.find((u) => !isVideoUrl(u)) || '';
    const firstVid = clean.find((u) => isVideoUrl(u)) || '';
    onChange({
      imageUrl: firstImg,
      videoUrl: firstVid,
      mediaGallery: clean
    });
  }

  function appendMediaItem(url: string) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return;
    if (variant === 'stage') {
      const next = items.includes(cleanUrl) ? items : [...items, cleanUrl];
      emitGallery(next);
      setActiveIndex(Math.max(0, next.indexOf(cleanUrl)));
    } else if (isVideoUrl(cleanUrl)) {
      emitGallery([imageUrl, cleanUrl].filter(Boolean));
    } else {
      emitGallery([cleanUrl, videoUrl].filter(Boolean));
    }
  }

  function removeMediaAt(index: number) {
    const next = items.filter((_, i) => i !== index);
    emitGallery(next);
    setActiveIndex((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  }

  function checkVideoDuration(file: File): Promise<number> {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        window.URL.revokeObjectURL(video.src);
        resolve(video.duration || 0);
      };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    });
  }

  async function uploadBase64DataUrl(dataUrl: string, fileName = 'midia-arrastada.jpg') {
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/i);
    const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
    setUploading(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/media/upload`, {
        method: 'POST',
        body: JSON.stringify({
          fileName,
          mimeType,
          fileBase64: dataUrl
        })
      });
      if (res.url) {
        appendMediaItem(res.url);
      }
    } catch (err: any) {
      setMediaError(err.message || 'Falha ao salvar mídia arrastada.');
    } finally {
      setUploading(false);
    }
  }

  async function processFile(file: File) {
    setMediaError(null);
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');

    if (!isImage && !isVideo) {
      setMediaError('Envie uma imagem (JPG, PNG, WebP) ou vídeo (MP4, WebM).');
      return;
    }

    const maxBytes = (isVideo ? MAX_VIDEO_MB : MAX_IMAGE_MB) * 1024 * 1024;
    if (file.size > maxBytes) {
      setMediaError(
        isVideo
          ? `Vídeo acima do limite de ${MAX_VIDEO_MB} MB.`
          : `Imagem acima do limite de ${MAX_IMAGE_MB} MB.`
      );
      return;
    }

    if (isVideo) {
      const duration = await checkVideoDuration(file);
      if (duration > MAX_VIDEO_SECONDS) {
        setMediaError(`Vídeo acima do limite de ${MAX_VIDEO_SECONDS} segundos.`);
        return;
      }
    }

    setUploading(true);
    try {
      const fileBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Erro ao ler arquivo.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch(`/api/tenants/${tenantSlug}/media/upload`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          fileBase64
        })
      });

      if (res.url) {
        appendMediaItem(res.url);
      }
    } catch (err: any) {
      setMediaError(err.message || 'Falha ao enviar mídia.');
    } finally {
      setUploading(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      await processFile(file);
    }
  }

  async function applyUrl(rawUrl: string) {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setMediaError(null);

    if (/^data:(image|video)\//i.test(trimmed)) {
      const isVid = trimmed.toLowerCase().startsWith('data:video/');
      await uploadBase64DataUrl(trimmed, isVid ? 'video-arrastado.mp4' : 'foto-arrastada.jpg');
      return;
    }

    appendMediaItem(trimmed);
  }

  function handleAddUrl() {
    if (!urlInput.trim()) return;
    applyUrl(urlInput);
    setUrlInput('');
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    setMediaError(null);

    const droppedFiles = Array.from(e.dataTransfer.files || []);
    if (droppedFiles.length > 0) {
      for (const f of droppedFiles) {
        await processFile(f);
      }
      return;
    }

    const extractedUrl = extractMediaUrlFromTransfer(e.dataTransfer);
    if (extractedUrl) {
      await applyUrl(extractedUrl);
      return;
    }

    setMediaError('Não foi possível identificar uma imagem ou vídeo no item arrastado.');
  }

  async function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      await processFile(files[0]);
    }
  }

  if (variant === 'stage') {
    const activeUrl = items[activeIndex] || '';
    const activeIsVideo = activeUrl ? isVideoUrl(activeUrl) : false;

    return (
      <div
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onPaste={handlePaste}
        data-testid="media-stage-gallery"
        className="flex flex-col h-full gap-3.5"
      >
        {/* Palco grande alinhado exatamente às 3 primeiras linhas de campos (166px no desktop) */}
        <div
          className={`relative w-full h-[200px] lg:h-[166px] lg:flex-1 rounded-xl overflow-hidden border transition-colors flex items-center justify-center ${
            isDragging
              ? 'border-[var(--nx-primary)] bg-[var(--nx-primary-soft)] border-dashed border-2'
              : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)]'
          }`}
        >
          {activeUrl ? (
            <>
              {activeIsVideo ? (
                <video
                  key={activeUrl}
                  src={activeUrl}
                  controls
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <img
                  key={activeUrl}
                  src={activeUrl}
                  alt={`Mídia ${activeIndex + 1}`}
                  className="w-full h-full object-cover"
                />
              )}

              {/* Botão lixeira no canto superior direito */}
              <button
                type="button"
                onClick={() => removeMediaAt(activeIndex)}
                data-testid="media-stage-delete"
                aria-label="Excluir mídia atual"
                title="Excluir esta mídia"
                className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-black/65 hover:bg-red-600 text-white backdrop-blur-sm flex items-center justify-center transition-colors shadow-sm"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              {/* Navegação lateral (< >) quando há múltiplas fotos/vídeos */}
              {items.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((i) => (i - 1 + items.length) % items.length)}
                    data-testid="media-stage-prev"
                    aria-label="Mídia anterior"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm flex items-center justify-center transition-colors shadow-sm"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((i) => (i + 1) % items.length)}
                    data-testid="media-stage-next"
                    aria-label="Próxima mídia"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm flex items-center justify-center transition-colors shadow-sm"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-semibold tabular-data backdrop-blur-sm">
                    {activeIndex + 1} / {items.length}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center text-center px-5 py-6 select-none">
              <div className="w-11 h-11 rounded-2xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-subtle)] mb-2">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-[var(--nx-text)]">Sem foto</div>
              <p className="text-[11px] text-[var(--nx-subtle)] mt-0.5 max-w-[200px]">
                Arraste uma imagem ou adicione abaixo
              </p>
            </div>
          )}

          {uploading && (
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center text-white text-xs font-semibold">
              Enviando mídia...
            </div>
          )}
        </div>

        {/* Barra inferior alinhada na exata linha base de 46px da 4ª linha de campos */}
        <div className="flex items-center gap-2 shrink-0">
          <label
            title="Enviar foto ou vídeo do computador"
            aria-label="Enviar arquivo de mídia"
            data-testid="media-stage-upload-btn"
            className={`w-[46px] h-[46px] rounded-xl border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[var(--nx-text)] flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              uploading ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4" />
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <div className="relative flex-1 min-w-0">
            <Link2 className="w-3.5 h-3.5 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddUrl();
                }
              }}
              placeholder="Cole a URL da foto ou vídeo..."
              data-testid="media-stage-url-input"
              className="w-full h-[46px] pl-8 pr-3 rounded-xl bg-[var(--nx-surface)] border-[1.5px] border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)] transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={handleAddUrl}
            disabled={!urlInput.trim() || uploading}
            data-testid="media-stage-add-btn"
            aria-label="Adicionar URL de mídia"
            title="Adicionar mídia pela URL"
            className="w-[46px] h-[46px] rounded-xl bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:opacity-90 disabled:opacity-40 flex items-center justify-center shrink-0 transition-opacity"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {mediaError && (
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--nx-error)]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{mediaError}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPaste={handlePaste}
      className={`p-3.5 rounded-lg border-2 border-dashed transition-colors space-y-3 ${
        isDragging
          ? 'border-[var(--nx-primary)] bg-[var(--nx-primary-soft)]'
          : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs font-semibold text-[var(--nx-text)]">
          Mídias{' '}
          <span className="font-normal text-[var(--nx-muted)]">
            Arraste direto da internet ou do PC (sem precisar baixar)
          </span>
        </div>
        <span className="text-[11px] text-[var(--nx-subtle)]">
          Foto até {MAX_IMAGE_MB} MB / Vídeo até {MAX_VIDEO_MB} MB ({MAX_VIDEO_SECONDS}s)
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <label className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-medium text-[var(--nx-text)] cursor-pointer shrink-0">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Enviando...' : 'Enviar arquivo'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        <div className="relative flex-1">
          <Link2 className="w-3.5 h-3.5 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Ou cole a URL da foto ou vídeo (.mp4)..."
            className="w-full h-10 pl-8 pr-3 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
          />
        </div>

        <button
          type="button"
          onClick={handleAddUrl}
          className="h-10 px-3.5 rounded-lg text-xs font-semibold bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] hover:opacity-90 shrink-0"
        >
          Inserir
        </button>
      </div>

      {mediaError && (
        <div className="flex items-center gap-1.5 text-xs text-[var(--nx-error)]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{mediaError}</span>
        </div>
      )}

      {(imageUrl || videoUrl) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {imageUrl && (
            <div className="flex items-center gap-2.5 p-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)]">
              <img
                src={imageUrl}
                alt="Preview foto"
                className="w-11 h-11 rounded object-cover border border-[var(--nx-border)] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-text)]">
                  <ImageIcon className="w-3 h-3" /> Foto
                </div>
                <div className="text-[10px] text-[var(--nx-subtle)] truncate">{imageUrl}</div>
              </div>
              <button
                type="button"
                onClick={() => emitGallery(items.filter((u) => u !== imageUrl))}
                className="p-1 text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {videoUrl && (
            <div className="flex items-center gap-2.5 p-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)]">
              <div className="w-11 h-11 rounded bg-black/80 text-white flex items-center justify-center shrink-0">
                <Video className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-text)]">
                  <Video className="w-3 h-3" /> Vídeo
                </div>
                <div className="text-[10px] text-[var(--nx-subtle)] truncate">{videoUrl}</div>
              </div>
              <button
                type="button"
                onClick={() => emitGallery(items.filter((u) => u !== videoUrl))}
                className="p-1 text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MediaFieldBox;
