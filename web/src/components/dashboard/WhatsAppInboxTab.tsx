import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Loader2,
  MapPin,
  Mic,
  Pause,
  PauseCircle,
  Play,
  PlayCircle,
  Search,
  Send,
  ThumbsUp,
  Minimize2,
  Maximize2
} from 'lucide-react';
import { apiDownloadBlob, getToken } from '../../lib/api';
import { QuickReplyItem } from './QuickRepliesAndRadarTab';

interface WhatsAppInboxTabProps {
  tenantSlug?: string;
  sessions: any[];
  quickReplies: QuickReplyItem[];
  highlightedPhone: string | null;
  onClearHighlight: () => void;
  inboxReplyDrafts: Record<string, string>;
  onChangeDraft: (phone: string, text: string) => void;
  sendingInboxPhone: string | null;
  onSendReply: (phone: string) => void;
  onToggleHandoff: (phone: string, pauseForHuman: boolean) => void;
  onSendLocation: (phone: string) => void;
  onSendReview: (phone: string) => void;
  isLive?: boolean;
}

function getInitials(name?: string | null, phone?: string) {
  const clean = String(name || '').trim();
  if (clean && !/^\+?\d+$/.test(clean)) {
    const parts = clean.split(/\s+/).filter(Boolean);
    return parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : clean.slice(0, 2).toUpperCase();
  }
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  return digits.slice(-2) || 'WA';
}

const InboxAvatar: React.FC<{
  src?: string | null;
  alt: string;
  fallbackText: string;
  sizeClass: string;
  textClass: string;
}> = ({ src, alt, fallbackText, sizeClass, textClass }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  return (
    <div
      className={`${sizeClass} rounded-full overflow-hidden border border-black/10 bg-[#00A884]/15 flex items-center justify-center`}
    >
      {src && !imgError ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className={`${textClass} font-bold text-[#008069] dark:text-[#25D366]`}>
          {fallbackText}
        </span>
      )}
    </div>
  );
};

function formatWaTime(iso?: string) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function renderWhatsAppInline(text: string, depth = 0): React.ReactNode {
  const safe = String(text || '');
  if (!safe || depth > 4) return safe;

  const patterns: Array<{
    type: 'bold' | 'italic' | 'strike' | 'code';
    regex: RegExp;
  }> = [
    { type: 'bold', regex: /(?<![\w*])\*(?!\s)([^\n*]+?)(?<!\s)\*(?!\w)/ },
    { type: 'italic', regex: /(?<![\w_])_(?!\s)([^\n_]+?)(?<!\s)_(?!\w)/ },
    { type: 'strike', regex: /(?<![\w~])~(?!\s)([^\n~]+?)(?<!\s)~(?!\w)/ },
    { type: 'code', regex: /`([^\n`]+)`/ }
  ];

  let best: { type: 'bold' | 'italic' | 'strike' | 'code'; match: RegExpExecArray } | null = null;
  for (const p of patterns) {
    const m = p.regex.exec(safe);
    if (m && (!best || m.index < best.match.index)) {
      best = { type: p.type, match: m };
    }
  }

  if (!best) return safe;

  const idx = best.match.index;
  const full = best.match[0];
  const inner = best.match[1];
  const before = safe.slice(0, idx);
  const after = safe.slice(idx + full.length);

  let node: React.ReactNode;
  if (best.type === 'bold') {
    node = (
      <strong key={`b-${depth}-${idx}`} className="font-semibold">
        {renderWhatsAppInline(inner, depth + 1)}
      </strong>
    );
  } else if (best.type === 'italic') {
    node = (
      <em key={`i-${depth}-${idx}`} className="italic">
        {renderWhatsAppInline(inner, depth + 1)}
      </em>
    );
  } else if (best.type === 'strike') {
    node = (
      <span key={`s-${depth}-${idx}`} className="line-through opacity-80">
        {renderWhatsAppInline(inner, depth + 1)}
      </span>
    );
  } else {
    node = (
      <code
        key={`c-${depth}-${idx}`}
        className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[11px] font-mono"
      >
        {inner}
      </code>
    );
  }

  return (
    <>
      {before}
      {node}
      {after ? renderWhatsAppInline(after, depth) : null}
    </>
  );
}

function renderWhatsAppText(text: string) {
  const safe = String(text || '');
  const lines = safe.split(/\r?\n/);
  return lines.map((line, i) => (
    <React.Fragment key={`ln-${i}`}>
      {i > 0 && <br />}
      {renderWhatsAppInline(line, 0)}
    </React.Fragment>
  ));
}

interface ParsedAttachment {
  name: string;
  docId?: string;
  kind?: string;
  direction?: 'sent' | 'received';
}

function extractMessagePresentation(msg: any): {
  displayText: string;
  attachments: ParsedAttachment[];
  isAudio: boolean;
} {
  let text = String(msg?.content || '').trim();
  const attachments: ParsedAttachment[] = [];

  let parsedMeta: any = null;
  if (msg?.metadata) {
    if (typeof msg.metadata === 'string') {
      try {
        parsedMeta = JSON.parse(msg.metadata);
      } catch {
        parsedMeta = null;
      }
    } else if (typeof msg.metadata === 'object') {
      parsedMeta = msg.metadata;
    }
  }

  if (Array.isArray(parsedMeta?.attachments)) {
    for (const item of parsedMeta.attachments) {
      if (item?.name) {
        attachments.push({
          name: String(item.name).trim(),
          docId: item.docId ? String(item.docId) : undefined,
          kind: item.kind ? String(item.kind) : undefined,
          direction: 'sent'
        });
      }
    }
  }

  // Remove texto bruto legado de "📎 Anexos enviados: ..."
  const sentFooterMatch = text.match(/(?:\r?\n){1,2}(?:📎\s*)?Anexos enviados:\s*(.+)$/i);
  if (sentFooterMatch) {
    if (attachments.length === 0) {
      const names = sentFooterMatch[1]
        .split(/,\s*(?=[^,]*\.[a-zA-Z0-9]{2,5}(?:,|$))/g)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const name of names) {
        attachments.push({ name, direction: 'sent' });
      }
    }
    text = text.slice(0, sentFooterMatch.index).trim();
  }

  // Extrai placeholder de documento recebido "[Documento enviado: ...]" / "[Documento PDF enviado: ...]"
  const incomingDocMatch = text.match(/^\[Documento(?:\s+PDF)?\s+enviado:\s*([^\]]+)\]$/i);
  if (incomingDocMatch) {
    if (attachments.length === 0) {
      attachments.push({
        name: incomingDocMatch[1].trim() || 'Documento.pdf',
        direction: 'received'
      });
    }
    text = '';
  }

  const isAudioPlaceholder = /^\[Áudio(?:\s+de\s+voz)?\s+enviado[^\]]*\]$/i.test(text);
  const isAudio = msg?.mediaType === 'audio' || isAudioPlaceholder;
  if (isAudioPlaceholder) {
    text = '';
  }

  return { displayText: text, attachments, isAudio };
}

const WAVEFORM_BARS = [30, 55, 40, 75, 92, 48, 65, 88, 52, 36, 70, 95, 60, 42, 78, 50, 84, 62, 44, 32];

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const ChatAudioBubble: React.FC<{ mediaUrl?: string | null }> = ({ mediaUrl }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rates = [1, 1.5, 2];

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  async function ensureLoaded(): Promise<HTMLAudioElement | null> {
    if (!mediaUrl) return null;
    if (audioRef.current && objectUrlRef.current) return audioRef.current;

    setLoadingAudio(true);
    setLoadError(null);
    try {
      const token = getToken();
      const res = await fetch(mediaUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        throw new Error('Áudio indisponível');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      objectUrlRef.current = objUrl;

      const audio = new Audio(objUrl);
      audio.playbackRate = rates[rateIdx];
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      };
      audio.ontimeupdate = () => {
        setCurrentTime(audio.currentTime || 0);
      };
      audio.onended = () => {
        setPlaying(false);
        setCurrentTime(0);
      };
      audioRef.current = audio;
      return audio;
    } catch {
      setLoadError('Não foi possível carregar este áudio.');
      return null;
    } finally {
      setLoadingAudio(false);
    }
  }

  async function handleTogglePlay() {
    if (!mediaUrl) return;
    const audio = await ensureLoaded();
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      await audio.play().catch(() => setLoadError('Formato de áudio não suportado neste navegador.'));
      setPlaying(true);
    }
  }

  function handleCycleRate() {
    const nextIdx = (rateIdx + 1) % rates.length;
    setRateIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = rates[nextIdx];
    }
  }

  function handleSeek(ratio: number) {
    if (!audioRef.current || !duration) return;
    const target = Math.max(0, Math.min(duration, duration * ratio));
    audioRef.current.currentTime = target;
    setCurrentTime(target);
  }

  if (!mediaUrl) {
    return (
      <div className="flex items-center gap-2.5 py-1 min-w-[205px]">
        <div className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0">
          <Mic className="w-4 h-4 text-[var(--nx-muted)]" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-[2px] h-4 opacity-45">
            {WAVEFORM_BARS.map((h, idx) => (
              <span
                key={idx}
                className="w-[3px] rounded-full bg-[var(--nx-muted)]"
                style={{ height: `${Math.max(22, h * 0.85)}%` }}
              />
            ))}
          </div>
          <div className="text-[10.5px] text-[var(--nx-muted)]">
            Mensagem de voz (histórico)
          </div>
        </div>
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="w-[228px] sm:w-[244px] py-1 space-y-1" data-testid="inbox-audio-player">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={loadingAudio}
          aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
          className="w-8 h-8 rounded-full bg-[#00A884] hover:bg-[#008F6F] text-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
        >
          {loadingAudio ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : playing ? (
            <Pause className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1">
          <div
            role="slider"
            aria-label="Progresso do áudio"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 0)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
              handleSeek(ratio);
            }}
            className="flex items-center gap-[3px] h-5 cursor-pointer select-none"
          >
            {WAVEFORM_BARS.map((h, idx) => {
              const barRatio = (idx + 1) / WAVEFORM_BARS.length;
              const filled = progress >= barRatio;
              return (
                <span
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    filled ? 'bg-[#00A884]' : 'bg-black/20 dark:bg-white/25'
                  }`}
                  style={{ height: `${Math.max(22, h)}%` }}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[10px] nx-wa-meta tabular-data">
            <span>
              {playing || currentTime > 0
                ? formatAudioSeconds(currentTime)
                : duration > 0
                ? formatAudioSeconds(duration)
                : 'Áudio'}
            </span>
            <button
              type="button"
              onClick={handleCycleRate}
              className="px-1.5 py-0.5 rounded-full bg-black/10 dark:bg-white/10 text-[9.5px] font-bold hover:bg-black/15 dark:hover:bg-white/20"
              title="Alterar velocidade de reprodução"
            >
              {rates[rateIdx]}x
            </button>
          </div>
        </div>
      </div>
      {loadError && <div className="text-[10px] text-rose-600 dark:text-rose-400">{loadError}</div>}
    </div>
  );
};

const ChatAttachmentCard: React.FC<{
  attachment: ParsedAttachment;
  tenantSlug?: string;
}> = ({ attachment, tenantSlug }) => {
  const [downloading, setDownloading] = useState(false);
  const extMatch = attachment.name.match(/\.([a-zA-Z0-9]{2,5})$/);
  const ext = (extMatch?.[1] || 'PDF').toUpperCase();
  const canDownload = Boolean(
    tenantSlug && attachment.docId && (attachment.kind === 'NF' || attachment.kind === 'BOLETO')
  );

  const badgeTone =
    ext === 'PDF'
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25'
      : ext === 'XML'
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
      : 'bg-black/10 dark:bg-white/10 text-[var(--nx-text)] border-black/10 dark:border-white/15';

  const subtitle =
    attachment.kind === 'NF'
      ? 'Nota Fiscal • Anexo enviado'
      : attachment.kind === 'BOLETO'
      ? 'Boleto bancário • Anexo enviado'
      : attachment.direction === 'received'
      ? `Documento ${ext} recebido`
      : `Documento ${ext} enviado`;

  async function handleDownload() {
    if (!canDownload || !tenantSlug || !attachment.docId) return;
    setDownloading(true);
    try {
      const kindRoute = attachment.kind === 'NF' ? 'nf' : 'boleto';
      await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/${attachment.docId}/download/${kindRoute}`,
        {},
        attachment.name
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      data-testid="inbox-attachment-card"
      className="mt-2 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.045] dark:bg-black/25 px-2.5 py-2 flex items-center gap-2.5"
    >
      <div
        className={`w-8 h-8 rounded-lg border flex flex-col items-center justify-center shrink-0 ${badgeTone}`}
      >
        <FileText className="w-3.5 h-3.5" />
        <span className="text-[7.5px] font-bold leading-none mt-0.5">{ext.slice(0, 4)}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-semibold text-[var(--nx-text)] truncate">
          {attachment.name}
        </div>
        <div className="text-[10px] nx-wa-meta truncate">{subtitle}</div>
      </div>
      {canDownload && (
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          title="Baixar documento"
          aria-label={`Baixar ${attachment.name}`}
          className="w-7 h-7 rounded-lg border border-black/10 dark:border-white/15 bg-[var(--nx-surface)]/80 hover:bg-[var(--nx-surface)] text-[var(--nx-text)] flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
        >
          {downloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
        </button>
      )}
    </div>
  );
};

export const WhatsAppInboxTab: React.FC<WhatsAppInboxTabProps> = ({
  tenantSlug,
  sessions,
  quickReplies,
  highlightedPhone,
  onClearHighlight,
  inboxReplyDrafts,
  onChangeDraft,
  sendingInboxPhone,
  onSendReply,
  onToggleHandoff,
  onSendLocation,
  onSendReview,
  isLive = false
}) => {
  const [search, setSearch] = useState('');
  // Todas as conversas iniciam minimizadas por padrão (somente sessões em `expandedIds` ficam abertas)
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const scrollRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const messageFingerprint = useMemo(
    () => sessions.map((s) => `${s.id}:${Array.isArray(s.messages) ? s.messages.length : 0}`).join('|'),
    [sessions]
  );

  useEffect(() => {
    for (const s of sessions) {
      if (!expandedIds[s.id]) continue;
      const el = scrollRefs.current[s.id];
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [messageFingerprint, expandedIds]);

  // Ao abrir via "Ver conversa" em Oportunidades, expande automaticamente aquela conversa
  useEffect(() => {
    if (!highlightedPhone) return;
    const match = sessions.find((s) => s.customerPhone === highlightedPhone);
    if (match) {
      setExpandedIds((prev) => ({ ...prev, [match.id]: true }));
    }
  }, [highlightedPhone, sessions]);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...sessions]
      .filter((s) => {
        if (!q) return true;
        return (
          String(s.customerName || '').toLowerCase().includes(q) ||
          String(s.pushName || '').toLowerCase().includes(q) ||
          String(s.customerPhone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (highlightedPhone && a.customerPhone === highlightedPhone) return -1;
        if (highlightedPhone && b.customerPhone === highlightedPhone) return 1;
        const score = (x: any) =>
          x.sentiment === 'URGENT' ? 2 : x.sentiment === 'FRUSTRATED' ? 1 : 0;
        return score(b) - score(a);
      });
  }, [sessions, search, highlightedPhone]);

  const expandedSessions = useMemo(
    () => sortedAndFiltered.filter((s) => Boolean(expandedIds[s.id])),
    [sortedAndFiltered, expandedIds]
  );

  const minimizedSessions = useMemo(
    () => sortedAndFiltered.filter((s) => !expandedIds[s.id]),
    [sortedAndFiltered, expandedIds]
  );

  const allCollapsed =
    sortedAndFiltered.length > 0 && expandedSessions.length === 0;

  function toggleOne(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleAll() {
    if (expandedSessions.length > 0) {
      setExpandedIds({});
      return;
    }
    const map: Record<string, boolean> = {};
    for (const s of sortedAndFiltered) {
      map[s.id] = true;
    }
    setExpandedIds(map);
  }

  return (
    <div className="space-y-4 animate-fade-up" data-testid="whatsapp-inbox-tab">
      {/* Barra superior da Inbox */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-[var(--nx-text)]">
              Conversas
            </h2>
            {isLive && (
              <span
                data-testid="inbox-live-badge"
                className="inline-flex items-center gap-1.5 h-6 pl-[7px] pr-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10.5px] font-bold leading-none text-emerald-700 dark:text-emerald-300"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="leading-none">Ao vivo</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome ou número..."
              className="nx-search-input w-full"
            />
          </div>

          {sortedAndFiltered.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="inline-flex items-center justify-center gap-2 h-11 sm:h-10 pl-3 pr-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-medium leading-none text-[var(--nx-text)] transition-colors whitespace-nowrap shrink-0"
            >
              {allCollapsed ? (
                <>
                  <Maximize2 className="w-4 h-4 text-[var(--nx-primary)] shrink-0" />
                  <span className="leading-none">Expandir todas</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-4 h-4 text-[var(--nx-primary)] shrink-0" />
                  <span className="leading-none">Minimizar todas</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {highlightedPhone && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--nx-primary-soft)] border border-[var(--nx-primary)]/40 flex items-center justify-between gap-3 text-xs">
          <span className="text-[var(--nx-text)]">
            Exibindo conversa destacada de{' '}
            <strong className="tabular-data">+{highlightedPhone}</strong>
          </span>
          <button
            type="button"
            onClick={onClearHighlight}
            className="text-[var(--nx-primary)] font-semibold hover:underline"
          >
            Limpar destaque
          </button>
        </div>
      )}

      {sortedAndFiltered.length === 0 ? (
        <div className="bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-xl p-10 text-center text-xs text-[var(--nx-subtle)]">
          Nenhuma conversa encontrada. Use o simulador na aba Resumo ou aguarde mensagens no WhatsApp.
        </div>
      ) : (
        <div className="space-y-5">
          {/* CONVERSAS ABERTAS EM FORMATO VERTICAL DE CELULAR */}
          {expandedSessions.length > 0 && (
            <div
              className="flex flex-wrap gap-5 items-start"
              data-testid="inbox-phone-grid"
            >
              {expandedSessions.map((session) => {
                const isPaused = session.state === 'HUMAN_HANDOFF';
                const isSentimentRed =
                  session.sentiment === 'URGENT' || session.sentiment === 'FRUSTRATED';
                const isHighlighted = Boolean(
                  highlightedPhone && session.customerPhone === highlightedPhone
                );
                const displayName =
                  session.customerName || session.pushName || `Cliente +${session.customerPhone}`;
                const msgs: any[] = Array.isArray(session.messages) ? session.messages : [];

                return (
                  <div
                    key={session.id}
                    data-testid="inbox-phone-card"
                    className={`w-full sm:w-[375px] max-w-full rounded-[28px] border-2 overflow-hidden flex flex-col bg-[var(--nx-surface)] transition-shadow ${
                      isSentimentRed
                        ? 'border-[var(--nx-error)] ring-2 ring-[var(--nx-error)]/25 shadow-lg'
                        : isHighlighted
                        ? 'border-[var(--nx-primary)] ring-2 ring-[var(--nx-primary-ring)] shadow-lg'
                        : 'border-[var(--nx-border-strong)] shadow-md'
                    }`}
                  >
                    {/* Top Notch + Cabeçalho estilo Celular WhatsApp */}
                    <div className="nx-wa-header px-3.5 pt-2.5 pb-2.5 border-b border-black/10 dark:border-white/10 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleOne(session.id)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          title="Minimizar conversa"
                        >
                          <div className="relative w-9 h-9 shrink-0">
                            <InboxAvatar
                              src={session.avatarUrl}
                              alt={displayName}
                              fallbackText={getInitials(displayName, session.customerPhone)}
                              sizeClass="w-full h-full"
                              textClass="text-[11px]"
                            />
                            <span
                              className={`w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -right-0.5 ring-2 ring-white dark:ring-[#202C33] ${
                                isSentimentRed
                                  ? 'bg-red-500'
                                  : isPaused
                                  ? 'bg-amber-500'
                                  : 'bg-[#25D366]'
                              }`}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-bold text-[var(--nx-text)] truncate">
                                {displayName}
                              </span>
                              {isSentimentRed && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-[var(--nx-error)] text-white text-[9px] font-bold shrink-0"
                                  title={session.sentimentReason || undefined}
                                >
                                  {session.sentiment === 'URGENT' ? 'Urgente' : 'Alerta'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10.5px] text-[var(--nx-muted)] tabular-data truncate">
                              <span>+{session.customerPhone}</span>
                              <span>·</span>
                              <span
                                className={
                                  isPaused
                                    ? 'text-amber-600 dark:text-amber-300 font-semibold'
                                    : 'text-[#008069] dark:text-[#25D366] font-semibold'
                                }
                              >
                                {isPaused ? 'Humano' : 'IA Ativa'}
                              </span>
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleOne(session.id)}
                          className="w-8 h-8 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] flex items-center justify-center shrink-0 transition-colors"
                          title="Minimizar conversa"
                        >
                          <ChevronUp className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Ações compactas do aparelho */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSendLocation(session.customerPhone)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[#00A884] text-[11px] font-medium text-[var(--nx-text)] transition-colors"
                          title="Enviar Pin de Localização"
                        >
                          <MapPin className="w-3 h-3 text-[#008069] dark:text-[#25D366]" />
                          Pin
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendReview(session.customerPhone)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[#00A884] text-[11px] font-medium text-[var(--nx-text)] transition-colors"
                          title="Enviar link de avaliação"
                        >
                          <ThumbsUp className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          Avaliar
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleHandoff(session.customerPhone, !isPaused)}
                          className={`ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                            isPaused
                              ? 'bg-[#00A884] hover:bg-[#008F6F] text-white'
                              : 'bg-[var(--nx-primary)] hover:bg-[var(--nx-primary-hover)] text-[var(--nx-primary-fg)]'
                          }`}
                        >
                          {isPaused ? (
                            <>
                              <PlayCircle className="w-3 h-3" />
                              Devolver IA
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3 h-3" />
                              Assumir
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Área Vertical de Mensagens (proporção de celular) */}
                    <div
                      ref={(el) => {
                        scrollRefs.current[session.id] = el;
                      }}
                      className="nx-wa-canvas px-3 py-3 space-y-2 h-[400px] overflow-y-auto"
                    >
                      {msgs.length === 0 ? (
                        <div className="text-center text-xs nx-wa-meta py-10">
                          Nenhuma mensagem nesta conversa ainda.
                        </div>
                      ) : (
                        msgs.map((m: any) => {
                          const isUser = m.role === 'user';
                          const isHuman = m.role === 'human_agent';
                          const bubbleClass = isUser
                            ? 'nx-wa-bubble-in mr-auto'
                            : isHuman
                            ? 'nx-wa-bubble-human ml-auto'
                            : 'nx-wa-bubble-out ml-auto';
                          const presentation = extractMessagePresentation(m);

                          return (
                            <div
                              key={m.id}
                              className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}
                            >
                              <div className={`${bubbleClass} px-3 py-1.5 max-w-[86%] text-[12.5px] leading-snug`}>
                                <div className="flex items-center justify-between gap-2 mb-0.5">
                                  <span
                                    className={`text-[10px] font-bold ${
                                      isUser
                                        ? 'text-[#008069] dark:text-[#25D366]'
                                        : isHuman
                                        ? 'text-[#075E54] dark:text-[#53BDEB]'
                                        : 'text-[#075E54] dark:text-[#A7F3D0]'
                                    }`}
                                  >
                                    {isUser
                                      ? displayName
                                      : isHuman
                                      ? 'Você (Atendente)'
                                      : 'IA NEO'}
                                  </span>
                                </div>

                                {presentation.isAudio && (
                                  <ChatAudioBubble mediaUrl={m.mediaUrl} />
                                )}

                                {presentation.displayText && (
                                  <div className="whitespace-pre-wrap break-words">
                                    {renderWhatsAppText(presentation.displayText)}
                                  </div>
                                )}

                                {presentation.attachments.length > 0 && (
                                  <div className="space-y-1.5">
                                    {presentation.attachments.map((att, attIdx) => (
                                      <ChatAttachmentCard
                                        key={`${m.id}-att-${attIdx}`}
                                        attachment={att}
                                        tenantSlug={tenantSlug}
                                      />
                                    ))}
                                  </div>
                                )}

                                <div className="mt-1 flex items-center justify-end gap-1 text-[9.5px] nx-wa-meta tabular-data">
                                  <span>{formatWaTime(m.createdAt)}</span>
                                  {!isUser && (
                                    <span
                                      className="font-bold text-[#53BDEB] tracking-tighter"
                                      aria-label="Entregue"
                                    >
                                      ✓✓
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Composer compacto do celular */}
                    <div className="nx-wa-composer px-3 py-2.5 space-y-2 border-t border-black/10 dark:border-white/10">
                      {quickReplies.length > 0 && (
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                          {quickReplies.slice(0, 6).map((qr) => (
                            <button
                              key={qr.id}
                              type="button"
                              onClick={() => onChangeDraft(session.customerPhone, qr.content)}
                              className="px-2 py-0.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] hover:border-[#00A884] tabular-data text-[10px] text-[var(--nx-text)] shrink-0 transition-colors"
                              title={qr.title}
                            >
                              {qr.shortcut}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={inboxReplyDrafts[session.customerPhone] || ''}
                          onChange={(e) => onChangeDraft(session.customerPhone, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              onSendReply(session.customerPhone);
                            }
                          }}
                          placeholder="Mensagem..."
                          className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[#00A884]"
                        />
                        <button
                          type="button"
                          disabled={sendingInboxPhone === session.customerPhone}
                          onClick={() => onSendReply(session.customerPhone)}
                          aria-label="Enviar mensagem"
                          className="w-9 h-9 rounded-full bg-[#00A884] hover:bg-[#008F6F] text-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* CONVERSAS MINIMIZADAS (LISTA COMPACTA) */}
          {minimizedSessions.length > 0 && (
            <div className="space-y-2.5" data-testid="inbox-minimized-list">
              {minimizedSessions.map((session) => {
                const isPaused = session.state === 'HUMAN_HANDOFF';
                const isSentimentRed =
                  session.sentiment === 'URGENT' || session.sentiment === 'FRUSTRATED';
                const isHighlighted = Boolean(
                  highlightedPhone && session.customerPhone === highlightedPhone
                );
                const displayName =
                  session.customerName || session.pushName || `Cliente +${session.customerPhone}`;
                const msgs: any[] = Array.isArray(session.messages) ? session.messages : [];
                const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;

                return (
                  <div
                    key={session.id}
                    data-testid="inbox-minimized-row"
                    className={`rounded-xl border overflow-hidden transition-shadow ${
                      isSentimentRed
                        ? 'border-[var(--nx-error)] ring-1 ring-[var(--nx-error)]/25'
                        : isHighlighted
                        ? 'border-[var(--nx-primary)] ring-1 ring-[var(--nx-primary-ring)]'
                        : 'border-[var(--nx-border-strong)] shadow-sm'
                    }`}
                  >
                    <div className="nx-wa-header px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleOne(session.id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left group"
                        title="Abrir conversa"
                      >
                        <div className="relative w-10 h-10 shrink-0">
                          <InboxAvatar
                            src={session.avatarUrl}
                            alt={displayName}
                            fallbackText={getInitials(displayName, session.customerPhone)}
                            sizeClass="w-full h-full"
                            textClass="text-xs"
                          />
                          <span
                            className={`w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -right-0.5 ring-2 ring-white dark:ring-[#202C33] ${
                              isSentimentRed
                                ? 'bg-red-500'
                                : isPaused
                                ? 'bg-amber-500'
                                : 'bg-[#25D366]'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-[var(--nx-text)] truncate">
                              {displayName}
                            </span>
                            <span className="text-[11px] text-[var(--nx-muted)] tabular-data">
                              +{session.customerPhone}
                            </span>
                            {isSentimentRed && (
                              <span
                                className="px-2 py-0.5 rounded bg-[var(--nx-error)] text-white text-[10px] font-bold"
                                title={session.sentimentReason || undefined}
                              >
                                {session.sentiment === 'URGENT'
                                  ? 'Alerta Urgente'
                                  : 'Cliente Insatisfeito'}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                                isPaused
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#25D366]/15 text-[#008069] dark:text-[#25D366]'
                              }`}
                            >
                              {isPaused ? 'Atendimento Humano' : 'IA Ativa'}
                            </span>
                          </div>

                          {lastMsg && (
                            <div className="text-xs text-[var(--nx-muted)] truncate mt-0.5 max-w-2xl">
                              <span className="font-medium">
                                {lastMsg.role === 'user'
                                  ? 'Cliente: '
                                  : lastMsg.role === 'human_agent'
                                  ? 'Você: '
                                  : 'IA: '}
                              </span>
                              {lastMsg.content}
                            </div>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleHandoff(session.customerPhone, !isPaused)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            isPaused
                              ? 'bg-[#00A884] hover:bg-[#008F6F] text-white'
                              : 'bg-[var(--nx-primary)] hover:bg-[var(--nx-primary-hover)] text-[var(--nx-primary-fg)]'
                          }`}
                        >
                          {isPaused ? (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" />
                              Devolver para IA
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" />
                              Assumir conversa
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleOne(session.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-medium text-[var(--nx-text)] transition-colors"
                          title="Abrir conversa"
                        >
                          <ChevronDown className="w-4 h-4" />
                          <span className="hidden sm:inline">Abrir</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default WhatsAppInboxTab;
