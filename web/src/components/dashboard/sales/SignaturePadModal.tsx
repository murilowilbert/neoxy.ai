import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eraser, X } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (pngDataUrl: string) => void;
  title?: string;
}

/**
 * Captura de Assinatura do Contratante:
 * - Desktop: modal amplo horizontal branco com borda tracejada, linha guia central e botões Limpar / Confirmar / Sair.
 * - Mobile: tela cheia (fixed inset-0) branca com borda tracejada, projetada para horizontal (landscape).
 *   Caso o aparelho esteja em modo retrato (portrait), o palco rotaciona 90° com mapeamento matemático exato dos toques,
 *   entregando a imagem PNG já normalizada na horizontal!
 */
export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  open,
  onClose,
  onConfirm
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [hasStroke, setHasStroke] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768
  }));

  const isTouchDevice =
    typeof window !== 'undefined' &&
    (window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0);
  // Qualquer dispositivo móvel ou tablet/touch com tela retrato abre tela cheia horizontal
  const isMobile = viewport.w < 1024 || isTouchDevice;
  const forceRotateLandscape = isMobile && viewport.h > viewport.w;

  useEffect(() => {
    if (!open) return;
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    // Tenta lock nativo de orientação em dispositivos que suportam (PWA / Android Chrome)
    try {
      const ori: any = window.screen?.orientation;
      if (isMobile && ori && typeof ori.lock === 'function') {
        ori.lock('landscape').catch(() => {});
      }
    } catch {
      // fallback CSS rotation abaixo cuida do caso portrait
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('keydown', onKeyDown);
      try {
        const ori: any = window.screen?.orientation;
        if (ori && typeof ori.unlock === 'function') ori.unlock();
      } catch {
        // noop
      }
    };
  }, [open, isMobile, onClose]);

  useEffect(() => {
    if (!open) return;
    setHasStroke(false);

    const setupCanvas = () => {
      const canvas = canvasRef.current;
      const box = stageRef.current;
      if (!canvas || !box) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // box.clientWidth / box.clientHeight já estão na orientação horizontal do palco interno
      // (mesmo quando rotacionado 90° via CSS, pois o wrapper pai define width = viewport.h e height = viewport.w)
      const logicalW = Math.max(320, box.clientWidth);
      const logicalH = Math.max(180, box.clientHeight);

      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#0A0A0B';
        ctx.lineWidth = 2.6;
        ctx.clearRect(0, 0, logicalW, logicalH);
      }
    };

    const raf = requestAnimationFrame(setupCanvas);
    return () => cancelAnimationFrame(raf);
  }, [open, forceRotateLandscape, viewport.w, viewport.h]);

  if (!open) return null;

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalW = canvas.width / dpr;
    const logicalH = canvas.height / dpr;

    if (forceRotateLandscape) {
      // Palco rotacionado +90deg horário:
      // tela Y (topo->baixo) mapeia para canvas X (esq->dir)
      // tela X (dir->esq) mapeia para canvas Y (topo->baixo)
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      return {
        x: relY * logicalW,
        y: (1 - relX) * logicalH
      };
    }

    const scaleX = logicalW / Math.max(1, rect.width);
    const scaleY = logicalH / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(e);
    isDrawingRef.current = true;
    lastPtRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = '#0A0A0B';
      ctx.fill();
    }
    setHasStroke(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasCoords(e);
    const prev = lastPtRef.current || pt;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    isDrawingRef.current = false;
    lastPtRef.current = null;
  }

  function handleClear() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    setHasStroke(false);
  }

  function handleConfirm() {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    // Exporta fundo branco transparente/limpo em PNG
    const dataUrl = canvas.toDataURL('image/png');
    onConfirm(dataUrl);
  }

  // Conteúdo interno da prancheta horizontal (idêntico tanto rotacionado quanto nativo)
  const padContent = (
    <div
      data-testid="signature-pad-stage"
      className="w-full h-full bg-white text-zinc-900 flex flex-col p-3 sm:p-5 select-none"
    >
      {/* Topo: Texto orientativo + Botões Limpar, Confirmar e Sair com ícones */}
      <div className="flex items-center justify-between gap-3 pb-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="signature-orientation-hint"
            className="text-xs sm:text-sm font-bold text-zinc-700 tracking-tight truncate"
          >
            Assine nesse sentido →
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="signature-clear-btn"
            onClick={handleClear}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <Eraser className="w-3.5 h-3.5 shrink-0" />
            <span>Limpar</span>
          </button>

          <button
            type="button"
            data-testid="signature-confirm-btn"
            disabled={!hasStroke}
            onClick={handleConfirm}
            className="h-9 px-3.5 rounded-xl bg-[#0A0A0B] text-[#D4FF00] hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Confirmar</span>
          </button>

          <button
            type="button"
            data-testid="signature-exit-btn"
            onClick={onClose}
            className="h-9 px-3 rounded-xl border border-zinc-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-600 text-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>Sair</span>
          </button>
        </div>
      </div>

      {/* Área branca com borda tracejada + linha guia no meio */}
      <div
        ref={stageRef}
        className="relative flex-1 w-full rounded-2xl border-2 border-dashed border-zinc-300 bg-white overflow-hidden"
      >
        {/* Linha guia central de base para assinatura */}
        <div
          aria-hidden="true"
          data-testid="signature-guideline"
          className="pointer-events-none absolute left-8 right-8 top-1/2 -translate-y-1/2 border-b-2 border-dashed border-zinc-300/90"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-8 top-[calc(50%+8px)] text-[10px] font-medium uppercase tracking-wider text-zinc-400"
        >
          Assinatura do contratante
        </span>

        <canvas
          ref={canvasRef}
          data-testid="signature-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block touch-none cursor-crosshair relative z-10"
        />
      </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Assinatura do contratante"
        data-testid="signature-fullscreen-mobile"
        className="fixed inset-0 z-[10050] bg-white overflow-hidden"
      >
        {forceRotateLandscape ? (
          <div
            style={{
              position: 'fixed',
              width: `${viewport.h}px`,
              height: `${viewport.w}px`,
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%) rotate(90deg)',
              transformOrigin: 'center center'
            }}
          >
            {padContent}
          </div>
        ) : (
          padContent
        )}
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Assinatura do contratante"
        className="w-full max-w-[760px] h-[420px] rounded-2xl overflow-hidden shadow-2xl border border-zinc-200 bg-white"
      >
        {padContent}
      </div>
    </div>,
    document.body
  );
};
