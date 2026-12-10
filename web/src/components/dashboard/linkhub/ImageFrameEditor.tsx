import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Move, RotateCcw, Trash2, Upload, ZoomIn } from 'lucide-react';
import { apiFetch } from '../../../lib/api';

interface ImageFrameEditorProps {
  tenantSlug: string;
  imageUrl?: string;
  imagePosX?: number;
  imagePosY?: number;
  imageZoom?: number;
  aspectClass?: string;
  label?: string;
  onChange: (patch: {
    imageUrl?: string;
    imagePosX?: number;
    imagePosY?: number;
    imageZoom?: number;
  }) => void;
  onNotify?: (msg: string) => void;
}

/**
 * Editor de imagem com upload direto, URL, remoção e enquadramento interativo
 * (arrastar ponto focal X/Y + slider de zoom sem destruir a imagem original).
 */
export const ImageFrameEditor: React.FC<ImageFrameEditorProps> = ({
  tenantSlug,
  imageUrl = '',
  imagePosX = 50,
  imagePosY = 50,
  imageZoom = 1,
  aspectClass = 'aspect-[16/11]',
  label = 'Imagem',
  onChange,
  onNotify
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; posX: number; posY: number } | null>(null);

  const posX = Number.isFinite(Number(imagePosX)) ? Math.max(0, Math.min(100, Number(imagePosX))) : 50;
  const posY = Number.isFinite(Number(imagePosY)) ? Math.max(0, Math.min(100, Number(imagePosY))) : 50;
  const zoom = Number.isFinite(Number(imageZoom)) ? Math.max(1, Math.min(2.2, Number(imageZoom))) : 1;

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.('Selecione um arquivo de imagem (JPG, PNG ou WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify?.('A imagem deve ter no máximo 5 MB.');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch(`/api/tenants/${tenantSlug}/media/upload`, {
        method: 'POST',
        body: JSON.stringify({
          mimeType: file.type,
          fileBase64: dataUrl
        })
      });

      if (res.url) {
        onChange({ imageUrl: res.url, imagePosX: 50, imagePosY: 50, imageZoom: 1 });
        onNotify?.('Imagem enviada! Arraste para ajustar o enquadramento.');
      }
    } catch (err: any) {
      onNotify?.(err.message || 'Erro ao enviar imagem.');
    } finally {
      setUploading(false);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!imageUrl || !stageRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      posX,
      posY
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !dragStartRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxPct = ((e.clientX - dragStartRef.current.x) / rect.width) * 100;
    const dyPct = ((e.clientY - dragStartRef.current.y) / rect.height) * 100;
    // Arrastar a foto para a direita mostra mais da esquerda (inverso do object-position)
    const nextX = Math.round(Math.max(0, Math.min(100, dragStartRef.current.posX - dxPct)));
    const nextY = Math.round(Math.max(0, Math.min(100, dragStartRef.current.posY - dyPct)));
    onChange({ imagePosX: nextX, imagePosY: nextY });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }
    setDragging(false);
    dragStartRef.current = null;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[var(--nx-muted)]">{label}</span>
        {imageUrl && (
          <div className="flex items-center gap-1.5">
            {(posX !== 50 || posY !== 50 || zoom !== 1) && (
              <button
                type="button"
                onClick={() => onChange({ imagePosX: 50, imagePosY: 50, imageZoom: 1 })}
                className="h-6 px-2 rounded-lg text-[10.5px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] bg-[var(--nx-surface-alt)] inline-flex items-center gap-1 transition-colors"
                title="Centralizar enquadramento"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Resetar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onChange({ imageUrl: '', imagePosX: 50, imagePosY: 50, imageZoom: 1 })}
              className="h-6 px-2 rounded-lg text-[10.5px] font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 transition-colors"
              title="Remover imagem"
            >
              <Trash2 className="w-3 h-3" />
              <span>Remover</span>
            </button>
          </div>
        )}
      </div>

      {/* Palco interativo de enquadramento (arrastar foco + zoom) */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full ${aspectClass} max-h-[210px] rounded-xl overflow-hidden border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] select-none ${
          imageUrl ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        style={{ touchAction: imageUrl ? 'none' : 'auto' }}
      >
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt=""
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
              style={{
                objectPosition: `${posX}% ${posY}%`,
                transformOrigin: `${posX}% ${posY}%`,
                transform: zoom > 1.005 ? `scale(${zoom})` : undefined
              }}
            />
            <div className="pointer-events-none absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-black/65 backdrop-blur-md text-[10px] font-semibold text-white inline-flex items-center gap-1.5">
              <Move className="w-3 h-3" />
              <span>Arraste para enquadrar ({posX}% · {posY}%)</span>
            </div>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-[var(--nx-subtle)] p-4 text-center">
            <ImageIcon className="w-6 h-6 opacity-60" />
            <span className="text-[11px] font-medium">Sem imagem selecionada</span>
          </div>
        )}
      </div>

      {/* Controle de zoom quando há imagem */}
      {imageUrl && (
        <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)]">
          <ZoomIn className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
          <input
            type="range"
            min={1}
            max={2.2}
            step={0.05}
            value={zoom}
            onChange={(e) => onChange({ imageZoom: Number(e.target.value) })}
            className="w-full accent-[#0A0A0B] dark:accent-[#D4FF00] cursor-pointer"
            aria-label="Zoom da imagem"
          />
          <span className="text-[11px] font-semibold text-[var(--nx-muted)] tabular-data w-10 text-right shrink-0">
            {zoom.toFixed(1)}×
          </span>
        </div>
      )}

      {/* Barra compacta de upload + URL */}
      <div className="flex items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileSelect}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          aria-label="Enviar imagem do computador ou celular"
          title="Enviar imagem"
          className="w-10 h-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[var(--nx-text)] flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
        >
          <Upload className={`w-4 h-4 ${uploading ? 'animate-pulse' : ''}`} />
        </button>

        <input
          type="url"
          value={imageUrl}
          onChange={(e) => onChange({ imageUrl: e.target.value })}
          placeholder="Cole a URL da imagem (https://...)"
          className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
        />
      </div>
    </div>
  );
};

export default ImageFrameEditor;
