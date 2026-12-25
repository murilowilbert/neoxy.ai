import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Pause,
  PauseCircle,
  Play,
  PlayCircle,
  QrCode,
  Search,
  Send,
  ShieldAlert,
  SmilePlus,
  Square,
  ThumbsUp,
  User,
  UserCheck,
  UserPlus,
  X
} from 'lucide-react';
import { apiDownloadBlob, apiFetch, getToken } from '../../lib/api';
import { hasProfessionalScope } from '../../lib/professionalScopes';
import { NumberField, parseDecimalNumber } from '../NumberField';
import { QuickReplyItem } from './QuickRepliesAndRadarTab';
import { ClientItem } from './ClientsTab';
import { WhatsAppContactItem } from './WhatsAppContactsTab';

export interface WhatsAppInboxTabProps {
  tenantSlug?: string;
  sessions: any[];
  quickReplies: QuickReplyItem[];
  highlightedPhone: string | null;
  onClearHighlight: () => void;
  inboxReplyDrafts: Record<string, string>;
  onChangeDraft: (phone: string, text: string) => void;
  sendingInboxPhone: string | null;
  onSendReply: (phone: string, attendantName?: string) => void;
  onToggleHandoff: (phone: string, pauseForHuman: boolean) => void;
  onSendLocation: (phone: string) => void;
  onSendReview: (phone: string) => void;
  onRefreshInbox?: (focusPhone?: string) => Promise<void> | void;
  onNotify?: (msg: string) => void;
  userName?: string;
  professionals?: Array<{ id: string; name: string; active?: boolean; availableScopes?: string[] }>;
  clients?: ClientItem[];
  whatsappContacts?: WhatsAppContactItem[];
  isLive?: boolean;
}

type FilterChipKey = 'ALL' | 'AI' | 'WAITING' | 'UNREAD' | 'DISABLED';

const REACTION_EMOJIS = [
  String.fromCodePoint(0x1f44d),
  String.fromCodePoint(0x2764, 0xfe0f),
  String.fromCodePoint(0x1f602),
  String.fromCodePoint(0x1f62e),
  String.fromCodePoint(0x1f622),
  String.fromCodePoint(0x1f64f)
];
const WAVEFORM_BARS = [30, 55, 40, 75, 92, 48, 65, 88, 52, 36, 70, 95, 60, 42, 78, 50, 84, 62, 44, 32];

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

function formatPhoneDisplay(phone?: string | null): string {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/\D/g, '');
  return digits ? `+${digits}` : raw;
}

function formatWaTime(iso?: string): string {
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

function formatListDateOrTime(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const now = new Date();
    const todayKey = now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === todayKey) {
      return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
    if (d.toDateString() === yesterday.toDateString()) {
      return 'Ontem';
    }
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

function formatDateDivider(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const now = new Date();
    const months = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    const dayMonth = `${d.getDate()} de ${months[d.getMonth()]}`;
    if (d.toDateString() === now.toDateString()) return `Hoje, ${dayMonth}`;
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return `Ontem, ${dayMonth}`;
    return `${dayMonth} de ${d.getFullYear()}`;
  } catch {
    return '';
  }
}

function parseMetaSafe(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return {};
  }
}

function serializeComposerDomToWhatsApp(root: HTMLElement): string {
  function walk(node: Node, bold: boolean, italic: boolean, strike: boolean): string {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (!txt) return '';
      if (!txt.trim()) return txt;
      let wrapped = txt;
      if (strike) wrapped = `~${wrapped}~`;
      if (italic) wrapped = `_${wrapped}_`;
      if (bold) wrapped = `*${wrapped}*`;
      return wrapped;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '\n';

    const styleWeight = el.style?.fontWeight;
    const styleItalic = el.style?.fontStyle;
    const styleDeco = `${el.style?.textDecoration || ''} ${el.style?.textDecorationLine || ''}`;
    const isBold =
      bold || tag === 'b' || tag === 'strong' || styleWeight === 'bold' || Number(styleWeight) >= 600;
    const isItalic = italic || tag === 'i' || tag === 'em' || styleItalic === 'italic';
    const isStrike =
      strike || tag === 's' || tag === 'strike' || tag === 'del' || styleDeco.includes('line-through');

    let inner = '';
    el.childNodes.forEach((child) => {
      inner += walk(child, isBold, isItalic, isStrike);
    });

    if ((tag === 'div' || tag === 'p') && el.previousSibling) {
      return `\n${inner}`;
    }
    return inner;
  }

  let out = '';
  root.childNodes.forEach((child) => {
    out += walk(child, false, false, false);
  });
  return out.replace(/\u00A0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function renderWhatsAppInline(text: string, depth = 0): React.ReactNode {
  const safe = String(text || '');
  if (!safe || depth > 5) return safe;

  const patterns: Array<{
    type: 'bold_italic' | 'bold' | 'italic' | 'strike' | 'code';
    regex: RegExp;
  }> = [
    { type: 'bold_italic', regex: /\*_([^\n*_]+?)_\*/ },
    { type: 'bold_italic', regex: /_\*([^\n*_]+?)\*_/ },
    { type: 'bold', regex: /(?<![\w*])\*(?!\s)([^\n*]+?)(?<!\s)\*(?!\w)/ },
    { type: 'italic', regex: /(?<![\w_])_(?!\s)([^\n_]+?)(?<!\s)_(?!\w)/ },
    { type: 'strike', regex: /(?<![\w~])~(?!\s)([^\n~]+?)(?<!\s)~(?!\w)/ },
    { type: 'code', regex: /`([^\n`]+)`/ }
  ];

  let best: { type: 'bold_italic' | 'bold' | 'italic' | 'strike' | 'code'; match: RegExpExecArray } | null = null;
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
  if (best.type === 'bold_italic') {
    node = (
      <strong key={`bi-${depth}-${idx}`} className="font-bold italic">
        {renderWhatsAppInline(inner, depth + 1)}
      </strong>
    );
  } else if (best.type === 'bold') {
    node = (
      <strong key={`b-${depth}-${idx}`} className="font-bold">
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

const InboxAvatar: React.FC<{
  src?: string | null;
  alt: string;
  fallbackText: string;
  sizeClass: string;
  textClass: string;
  statusColorClass?: string;
}> = ({ src, alt, fallbackText, sizeClass, textClass, statusColorClass }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      <div className="w-full h-full rounded-full overflow-hidden border border-black/10 bg-[#00A884]/15 flex items-center justify-center">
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
      {statusColorClass && (
        <span
          className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--nx-surface)] ${statusColorClass}`}
        />
      )}
    </div>
  );
};

interface ParsedAttachment {
  name: string;
  docId?: string;
  url?: string;
  direction?: 'sent' | 'received';
}

function extractMessagePresentation(msg: any): {
  displayText: string;
  attachments: ParsedAttachment[];
  isAudio: boolean;
  isImage: boolean;
  isVideo: boolean;
  meta: Record<string, any>;
} {
  let text = String(msg?.content || '').trim();
  const attachments: ParsedAttachment[] = [];
  const meta = parseMetaSafe(msg?.metadata);

  if (Array.isArray(meta?.attachments)) {
    for (const item of meta.attachments) {
      if (item?.name) {
        attachments.push({
          name: String(item.name).trim(),
          docId: item.docId ? String(item.docId) : undefined,
          url: item.url ? String(item.url) : undefined,
          direction: 'sent'
        });
      }
    }
  }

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

  const incomingDocMatch = text.match(/^\[Documento(?:\s+PDF)?\s+enviado:\s*([^\]]+)\]$/i);
  if (incomingDocMatch) {
    if (attachments.length === 0) {
      attachments.push({
        name: incomingDocMatch[1].trim() || 'Documento.pdf',
        url: msg?.mediaUrl || undefined,
        direction: 'received'
      });
    }
    text = '';
  }

  if (msg?.mediaType === 'document' && attachments.length === 0) {
    attachments.push({
      name: meta?.fileName || 'Documento.pdf',
      url: msg?.mediaUrl || undefined,
      direction: msg?.role === 'user' ? 'received' : 'sent'
    });
    if (/^\[.+\]$/.test(text)) text = '';
  }

  const isAudioPlaceholder = /^\[Áudio(?:\s+de\s+voz)?\s+enviado[^\]]*\]$/i.test(text);
  const isAudio = msg?.mediaType === 'audio' || isAudioPlaceholder;
  if (isAudioPlaceholder || (isAudio && /^\[.+\]$/.test(text))) {
    text = '';
  }

  const isImage =
    msg?.mediaType === 'image' ||
    Boolean(msg?.mediaUrl && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(String(msg.mediaUrl)));
  const isVideo =
    msg?.mediaType === 'video' ||
    Boolean(msg?.mediaUrl && /\.(mp4|mov|webm)(\?|$)/i.test(String(msg.mediaUrl)));

  if ((isImage || isVideo) && /^\[.+\]$/.test(text)) {
    text = '';
  }

  return { displayText: text, attachments, isAudio, isImage, isVideo, meta };
}

function formatAudioSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const AuthenticatedChatMedia: React.FC<{
  mediaUrl: string;
  kind: 'image' | 'video';
  alt?: string;
  onZoom?: (resolvedUrl: string) => void;
}> = ({ mediaUrl, kind, alt = 'Mídia', onZoom }) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    const needsAuth = mediaUrl.startsWith('/api/');

    if (!needsAuth) {
      setResolvedUrl(mediaUrl);
      return;
    }

    const token = getToken();
    fetch(mediaUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((res) => {
        if (!res.ok) throw new Error('Falha ao carregar mídia');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objUrl = URL.createObjectURL(blob);
        setResolvedUrl(objUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [mediaUrl]);

  if (failed) {
    return (
      <div className="px-3 py-2 rounded-lg bg-black/5 dark:bg-white/5 text-[11px] text-[var(--nx-muted)]">
        Mídia indisponível
      </div>
    );
  }

  if (!resolvedUrl) {
    return (
      <div className="w-48 h-32 rounded-lg bg-black/5 dark:bg-white/5 flex items-center justify-center">
        <Loader2 className="w-4 h-4 animate-spin text-[var(--nx-muted)]" />
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <video
        src={resolvedUrl}
        controls
        className="max-w-full max-h-64 rounded-lg border border-black/10 bg-black"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => onZoom?.(resolvedUrl)}
      className="block rounded-lg overflow-hidden border border-black/10 hover:opacity-95 transition-opacity"
    >
      <img src={resolvedUrl} alt={alt} className="max-w-[260px] max-h-64 object-cover block" />
    </button>
  );
};

const ChatAudioBubble: React.FC<{
  mediaUrl?: string | null;
  messageId?: string;
  tenantSlug?: string;
  initialTranscript?: string | null;
  isIncoming: boolean;
}> = ({ mediaUrl, messageId, tenantSlug, initialTranscript, isIncoming }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string | null>(initialTranscript || null);
  const [transcribing, setTranscribing] = useState(false);
  const [showTranscript, setShowTranscript] = useState(Boolean(initialTranscript));
  const rates = [1, 1.5, 2];

  useEffect(() => {
    if (initialTranscript) setTranscript(initialTranscript);
  }, [initialTranscript]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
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
      if (!res.ok) throw new Error('Áudio indisponível');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      objectUrlRef.current = objUrl;

      const audio = new Audio(objUrl);
      audio.playbackRate = rates[rateIdx];
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      };
      audio.ontimeupdate = () => setCurrentTime(audio.currentTime || 0);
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
      await audio.play().catch(() => setLoadError('Formato não suportado neste navegador.'));
      setPlaying(true);
    }
  }

  async function handleTranscribe() {
    if (transcript) {
      setShowTranscript((v) => !v);
      return;
    }
    if (!tenantSlug || !messageId) return;
    setTranscribing(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/inbox/messages/${messageId}/transcribe`, {
        method: 'POST',
        timeoutMs: 30000
      });
      if (res?.transcript) {
        setTranscript(res.transcript);
        setShowTranscript(true);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Falha ao transcrever áudio.');
    } finally {
      setTranscribing(false);
    }
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="space-y-1.5 min-w-[210px] sm:min-w-[240px]">
      <div
        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl border ${
          isIncoming
            ? 'bg-zinc-50 dark:bg-white/5 border-zinc-200 dark:border-white/10'
            : 'bg-black/5 dark:bg-black/20 border-black/10'
        }`}
      >
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={!mediaUrl || loadingAudio}
          className="w-8 h-8 rounded-full bg-[#0A0A0B] text-white dark:bg-[#D4FF00] dark:text-[#0A0A0B] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity disabled:opacity-50"
          aria-label={playing ? 'Pausar áudio' : 'Ouvir áudio'}
        >
          {loadingAudio ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : playing ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-[2px] h-5">
            {WAVEFORM_BARS.map((h, idx) => {
              const filled = idx / WAVEFORM_BARS.length <= progress && progress > 0;
              return (
                <span
                  key={idx}
                  style={{ height: `${Math.max(22, h)}%` }}
                  className={`flex-1 rounded-full transition-colors ${
                    filled ? 'bg-[#00A884]' : 'bg-zinc-400/50 dark:bg-white/25'
                  }`}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10px] text-[var(--nx-muted)] mt-0.5">
            <span>{playing || currentTime > 0 ? formatAudioSeconds(currentTime) : duration > 0 ? formatAudioSeconds(duration) : 'Áudio'}</span>
            <button
              type="button"
              onClick={() => {
                const next = (rateIdx + 1) % rates.length;
                setRateIdx(next);
                if (audioRef.current) audioRef.current.playbackRate = rates[next];
              }}
              className="font-bold hover:underline"
            >
              {rates[rateIdx]}x
            </button>
          </div>
        </div>
      </div>

      {tenantSlug && messageId && mediaUrl && (
        <button
          type="button"
          onClick={handleTranscribe}
          disabled={transcribing}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#008069] dark:text-[#25D366] hover:underline"
        >
          {transcribing && <Loader2 className="w-3 h-3 animate-spin" />}
          <span>{transcribing ? 'Transcrevendo...' : transcript ? (showTranscript ? 'Ocultar transcrição' : 'Ver transcrição') : 'Ver transcrição'}</span>
        </button>
      )}

      {showTranscript && transcript && (
        <div className="text-xs italic text-[var(--nx-text)] bg-black/5 dark:bg-white/5 rounded-lg px-2.5 py-1.5 border border-black/5">
          “{transcript}”
        </div>
      )}

      {loadError && <p className="text-[10px] text-rose-500">{loadError}</p>}
    </div>
  );
};

const AttachmentDownloadCard: React.FC<{
  attachment: ParsedAttachment;
  tenantSlug?: string;
}> = ({ attachment, tenantSlug }) => {
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      const targetUrl = attachment.url
        ? attachment.url
        : attachment.docId && tenantSlug
        ? `/api/tenants/${tenantSlug}/documents/${attachment.docId}/download`
        : null;
      if (!targetUrl) return;
      await apiDownloadBlob(targetUrl, { method: 'GET' }, attachment.name || 'documento.pdf');
    } catch {
      // silent
    } finally {
      setDownloading(false);
    }
  }

  const canDownload = Boolean(attachment.url || (attachment.docId && tenantSlug));

  return (
    <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/5 dark:bg-white/10 border border-black/10 max-w-[260px]">
      <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold truncate text-[var(--nx-text)]">{attachment.name}</p>
        <p className="text-[10px] text-[var(--nx-muted)]">Documento</p>
      </div>
      {canDownload && (
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          title="Baixar arquivo"
          className="w-7 h-7 rounded-lg bg-white dark:bg-black/30 border border-black/10 flex items-center justify-center text-[var(--nx-text)] hover:opacity-80 shrink-0"
        >
          {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};

export const WhatsAppInboxTab: React.FC<WhatsAppInboxTabProps> = ({
  tenantSlug,
  sessions,
  highlightedPhone,
  onClearHighlight,
  inboxReplyDrafts,
  onChangeDraft,
  sendingInboxPhone,
  onSendReply,
  onToggleHandoff,
  onSendLocation,
  onSendReview,
  onRefreshInbox,
  onNotify,
  userName,
  professionals = [],
  clients = [],
  whatsappContacts = []
}) => {
  const [search, setSearch] = useState('');
  const [filterChip, setFilterChip] = useState<FilterChipKey>('ALL');
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  // Portalized floating menus (fixes clipping/stacking-context overlap)
  const attendantBtnRef = useRef<HTMLButtonElement | null>(null);
  const [attendantPos, setAttendantPos] = useState<{ top: number; right: number } | null>(null);
  const overflowBtnRef = useRef<HTMLButtonElement | null>(null);
  const [overflowPos, setOverflowPos] = useState<{ top: number; right: number } | null>(null);

  const [rowMenuState, setRowMenuState] = useState<{ phone: string; top: number; right: number } | null>(null);
  const chatMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const [chatMenuPos, setChatMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [triageOpen, setTriageOpen] = useState(false);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageReport, setTriageReport] = useState<any | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savingTriageClient, setSavingTriageClient] = useState(false);
  const attachBtnRef = useRef<HTMLButtonElement | null>(null);
  const [attachMenuPos, setAttachMenuPos] = useState<{ bottom: number; left: number } | null>(null);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Pending file upload modal (with optional caption!)
  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    previewUrl: string | null;
    caption: string;
  } | null>(null);

  // Modals for Contact & PIX send
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contactNameInput, setContactNameInput] = useState('');
  const [contactPhoneInput, setContactPhoneInput] = useState('');
  const [pixModalOpen, setPixModalOpen] = useState(false);
  const [pixAmountInput, setPixAmountInput] = useState('');
  const [sendingAction, setSendingAction] = useState(false);

  // Audio recording
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // File & WYSIWYG composer refs
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [composerHasText, setComposerHasText] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [attendantShake, setAttendantShake] = useState(false);
  const [selectionToolbar, setSelectionToolbar] = useState<{
    top: number;
    left: number;
    bold: boolean;
    italic: boolean;
    strike: boolean;
  } | null>(null);

  // Read tracking in localStorage
  const readStorageKey = `neo_inbox_last_read_${tenantSlug || 'default'}`;
  const [readMap, setReadMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(readStorageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Lista estritamente com membros ativos da Equipe liberados para a aba Conversas (escopo "inbox")
  const attendantOptions = useMemo(() => {
    const names: string[] = [];
    for (const p of professionals) {
      if (p?.name?.trim() && p.active !== false && hasProfessionalScope(p, 'inbox')) {
        names.push(p.name.trim());
      }
    }
    return Array.from(new Set(names));
  }, [professionals]);

  const attendantStorageKey = `neo_attendant_name_${tenantSlug || 'default'}`;
  const [attendantName, setAttendantName] = useState<string>(() => {
    try {
      return localStorage.getItem(attendantStorageKey) || '';
    } catch {
      return '';
    }
  });

  // Carrega operador salvo ao trocar de empresa (tenantSlug)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(attendantStorageKey) || '';
      setAttendantName(stored);
    } catch {
      setAttendantName('');
    }
  }, [attendantStorageKey]);

  // Só invalida o operador salvo depois que professionals carregar de verdade
  useEffect(() => {
    if (professionals.length === 0) return;
    if (attendantName && !attendantOptions.includes(attendantName)) {
      setAttendantName('');
      try {
        localStorage.removeItem(attendantStorageKey);
      } catch {
        // ignore
      }
    }
  }, [professionals.length, attendantOptions, attendantName, attendantStorageKey]);

  function handleSelectAttendant(name: string) {
    setAttendantName(name);
    setAttendantPos(null);
    try {
      if (name) {
        localStorage.setItem(attendantStorageKey, name);
      } else {
        localStorage.removeItem(attendantStorageKey);
      }
    } catch {
      // ignore
    }
  }

  function requireSelectedAttendant(): boolean {
    if (attendantName.trim()) return true;
    onNotify?.('Selecione quem está atendendo em "Atendendo como" antes de enviar mensagens.');
    setAttendantShake(false);
    requestAnimationFrame(() => setAttendantShake(true));
    window.setTimeout(() => setAttendantShake(false), 380);
    const rect = attendantBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setAttendantPos({
        top: rect.bottom + 6,
        right: Math.max(12, window.innerWidth - rect.right)
      });
    }
    return false;
  }

  function updateSelectionToolbar() {
    const el = composerRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setSelectionToolbar(null);
      return;
    }
    if (!el.contains(sel.anchorNode) || !el.contains(sel.focusNode)) {
      setSelectionToolbar(null);
      return;
    }
    const selectedText = sel.toString();
    if (!selectedText || !selectedText.trim()) {
      setSelectionToolbar(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setSelectionToolbar(null);
      return;
    }
    setSelectionToolbar({
      top: Math.max(12, rect.top - 46),
      left: Math.max(72, Math.min(window.innerWidth - 72, rect.left + rect.width / 2)),
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      strike: document.queryCommandState('strikeThrough')
    });
  }

  function applyComposerFormat(command: 'bold' | 'italic' | 'strikeThrough') {
    const el = composerRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false);
    const txt = (el.textContent || '').trim();
    setComposerHasText(Boolean(txt));
    window.requestAnimationFrame(updateSelectionToolbar);
  }

  useEffect(() => {
    const onSelectionChange = () => updateSelectionToolbar();
    document.addEventListener('selectionchange', onSelectionChange);
    window.addEventListener('scroll', onSelectionChange, true);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('scroll', onSelectionChange, true);
    };
  }, []);

  function markSessionRead(phone: string) {
    const now = Date.now();
    setReadMap((prev) => {
      const next = { ...prev, [phone]: now };
      try {
        localStorage.setItem(readStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Enrich sessions
  const enrichedSessions = useMemo(() => {
    return (sessions || []).map((s) => {
      const msgs = Array.isArray(s.messages) ? s.messages : [];
      const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      const isPaused = Boolean(s.pausedUntil && new Date(s.pausedUntil) > new Date());
      const isAiDisabled = Boolean(s.aiBlocked);
      const isUrgentOrFrustrated = s.sentiment === 'URGENT' || s.sentiment === 'FRUSTRATED';
      const isWaiting = !isAiDisabled && (isPaused || isUrgentOrFrustrated);
      const lastReadTs = readMap[s.customerPhone] || 0;
      const unreadCount = msgs.filter(
        (m: any) => m.role === 'user' && new Date(m.createdAt).getTime() > lastReadTs
      ).length;

      let statusCategory: 'AI' | 'WAITING' | 'DISABLED' = 'AI';
      if (isAiDisabled) statusCategory = 'DISABLED';
      else if (isWaiting) statusCategory = 'WAITING';

      const statusDotClass =
        statusCategory === 'DISABLED'
          ? 'bg-zinc-400'
          : statusCategory === 'WAITING'
          ? 'bg-rose-500'
          : 'bg-[#22C55E]';

      let lastMessagePreview = 'Sem mensagens ainda';
      if (lastMsg) {
        const pres = extractMessagePresentation(lastMsg);
        const prefix =
          lastMsg.role === 'user'
            ? ''
            : lastMsg.role === 'model'
            ? 'IA: '
            : pres.meta?.firstName
            ? `${pres.meta.firstName}: `
            : 'Equipe: ';
        if (pres.isAudio) lastMessagePreview = `${prefix}Áudio`;
        else if (pres.isImage) lastMessagePreview = `${prefix}Foto${pres.displayText ? ` · ${pres.displayText}` : ''}`;
        else if (pres.isVideo) lastMessagePreview = `${prefix}Vídeo`;
        else if (pres.attachments.length > 0) lastMessagePreview = `${prefix}${pres.attachments[0].name}`;
        else lastMessagePreview = `${prefix}${pres.displayText.replace(/\*/g, '')}`;
      }

      return {
        ...s,
        msgs,
        lastMsg,
        isPaused,
        isAiDisabled,
        isWaiting,
        unreadCount,
        statusCategory,
        statusDotClass,
        lastMessagePreview
      };
    });
  }, [sessions, readMap]);

  const counts = useMemo(() => {
    let ai = 0;
    let waiting = 0;
    let unread = 0;
    let disabled = 0;
    for (const s of enrichedSessions) {
      if (s.statusCategory === 'AI') ai += 1;
      if (s.statusCategory === 'WAITING') waiting += 1;
      if (s.unreadCount > 0) unread += 1;
      if (s.statusCategory === 'DISABLED') disabled += 1;
    }
    return { all: enrichedSessions.length, ai, waiting, unread, disabled };
  }, [enrichedSessions]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedSessions.filter((s) => {
      if (filterChip === 'AI' && s.statusCategory !== 'AI') return false;
      if (filterChip === 'WAITING' && s.statusCategory !== 'WAITING') return false;
      if (filterChip === 'UNREAD' && s.unreadCount === 0) return false;
      if (filterChip === 'DISABLED' && s.statusCategory !== 'DISABLED') return false;
      if (q) {
        const hay = `${s.customerName || ''} ${s.pushName || ''} ${s.customerPhone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedSessions, filterChip, search]);

  useEffect(() => {
    if (highlightedPhone) {
      setSelectedPhone(highlightedPhone);
      setMobileShowChat(true);
      markSessionRead(highlightedPhone);
      onClearHighlight();
      return;
    }
    if (!selectedPhone && filteredSessions.length > 0) {
      setSelectedPhone(filteredSessions[0].customerPhone);
    }
  }, [highlightedPhone, filteredSessions]);

  const activeSession = useMemo(
    () => enrichedSessions.find((s) => s.customerPhone === selectedPhone) || null,
    [enrichedSessions, selectedPhone]
  );

  // Sync composer contentEditable when switching conversations
  useEffect(() => {
    if (!composerRef.current || !activeSession) return;
    const saved = inboxReplyDrafts[activeSession.customerPhone] || '';
    if (!saved && composerRef.current.innerHTML) {
      composerRef.current.innerHTML = '';
      setComposerHasText(false);
    } else if (saved && !composerRef.current.textContent) {
      composerRef.current.textContent = saved;
      setComposerHasText(Boolean(saved.trim()));
    }
  }, [activeSession?.customerPhone]);

  useEffect(() => {
    if (activeSession) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeSession?.customerPhone, activeSession?.msgs?.length]);

  // Sincronização contínua da conversa ativa (mantém mensagens recebidas do WhatsApp sempre ao vivo)
  useEffect(() => {
    if (!tenantSlug || !onRefreshInbox) return;
    if (selectedPhone) {
      void onRefreshInbox(selectedPhone);
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void onRefreshInbox(selectedPhone || undefined);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [tenantSlug, selectedPhone]);

  // Close popovers on outside click or scroll
  useEffect(() => {
    const close = () => {
      setAttendantPos(null);
      setOverflowPos(null);
      setRowMenuState(null);
      setChatMenuPos(null);
      setAttachMenuPos(null);
      setReactionTargetId(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // Combined contacts list with avatars for "Enviar Contato" modal
  const searchableContacts = useMemo(() => {
    const map = new Map<string, { name: string; phone: string; avatarUrl?: string | null }>();
    for (const w of whatsappContacts) {
      const phone = String(w.phone || '').trim();
      const name = String(w.name || w.pushName || phone).trim();
      if (phone) map.set(phone, { name, phone, avatarUrl: w.avatarUrl });
    }
    for (const c of clients) {
      const phone = String(c.phone || c.linkedContactPhone || '').trim();
      const name = String(c.tradeName || phone).trim();
      if (phone && !map.has(phone)) {
        map.set(phone, { name, phone, avatarUrl: c.avatarUrl });
      }
    }
    const list = Array.from(map.values());
    const q = contactSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) => i.name.toLowerCase().includes(q) || i.phone.toLowerCase().includes(q)
    );
  }, [whatsappContacts, clients, contactSearch]);

  async function handleToggleAiBlock(phone: string, nextBlocked: boolean) {
    if (!tenantSlug) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/contacts/${encodeURIComponent(phone)}/ai-block`, {
        method: 'PATCH',
        body: JSON.stringify({ aiBlocked: nextBlocked })
      });
      await onRefreshInbox?.();
      onNotify?.(nextBlocked ? 'IA desativada para este contato.' : 'IA reativada para este contato.');
    } catch (err: any) {
      onNotify?.(err?.message || 'Erro ao atualizar bloqueio da IA.');
    }
  }

  function openUploadPreview(file: File | null) {
    if (!file) return;
    if (!requireSelectedAttendant()) return;
    const isImg = file.type.startsWith('image/');
    const previewUrl = isImg ? URL.createObjectURL(file) : null;
    setPendingUpload({ file, previewUrl, caption: '' });
  }

  async function uploadMediaFile(file: File, caption = '') {
    if (!tenantSlug || !activeSession) return;
    if (!requireSelectedAttendant()) return;
    setSendingAction(true);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo'));
        reader.readAsDataURL(file);
      });
      await apiFetch(`/api/tenants/${tenantSlug}/inbox/send-media`, {
        method: 'POST',
        timeoutMs: 30000,
        body: JSON.stringify({
          customerPhone: activeSession.customerPhone,
          fileBase64: base64,
          mimeType: file.type || 'application/octet-stream',
          fileName: file.name,
          caption: caption.trim(),
          attendantName
        })
      });
      await onRefreshInbox?.();
      onNotify?.(`Arquivo enviado: ${file.name}`);
    } catch (err: any) {
      onNotify?.(err?.message || 'Erro ao enviar arquivo.');
    } finally {
      setSendingAction(false);
    }
  }

  async function handleConfirmUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingUpload) return;
    if (!requireSelectedAttendant()) return;
    const { file, previewUrl, caption } = pendingUpload;
    setPendingUpload(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    await uploadMediaFile(file, caption);
  }

  async function handleToggleRecording() {
    if (!activeSession || !tenantSlug) return;
    if (!recording && !requireSelectedAttendant()) return;
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        const file = new File([blob], `audio-${Date.now()}.webm`, { type: blob.type });
        await uploadMediaFile(file, '');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      onNotify?.('Permissão de microfone negada ou indisponível neste navegador.');
    }
  }

  async function handleReactMessage(messageId: string, emoji: string) {
    if (!tenantSlug) return;
    setReactionTargetId(null);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/inbox/messages/${messageId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji })
      });
      await onRefreshInbox?.();
    } catch (err: any) {
      onNotify?.(err?.message || 'Erro ao reagir à mensagem.');
    }
  }

  async function handleSendContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantSlug || !activeSession || !contactNameInput.trim() || !contactPhoneInput.trim()) return;
    if (!requireSelectedAttendant()) return;
    setSendingAction(true);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/inbox/send-contact`, {
        method: 'POST',
        body: JSON.stringify({
          customerPhone: activeSession.customerPhone,
          contactName: contactNameInput.trim(),
          contactPhone: contactPhoneInput.trim(),
          attendantName
        })
      });
      setContactModalOpen(false);
      setContactNameInput('');
      setContactPhoneInput('');
      setContactSearch('');
      await onRefreshInbox?.();
      onNotify?.('Contato enviado na conversa!');
    } catch (err: any) {
      onNotify?.(err?.message || 'Erro ao enviar contato.');
    } finally {
      setSendingAction(false);
    }
  }

  async function handleSendPixSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantSlug || !activeSession) return;
    if (!requireSelectedAttendant()) return;
    setSendingAction(true);
    try {
      const parsed = parseDecimalNumber(pixAmountInput);
      const amount = Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
      await apiFetch(`/api/tenants/${tenantSlug}/inbox/send-pix`, {
        method: 'POST',
        body: JSON.stringify({
          customerPhone: activeSession.customerPhone,
          amount,
          attendantName
        })
      });
      setPixModalOpen(false);
      setPixAmountInput('');
      await onRefreshInbox?.();
      onNotify?.('Chave PIX enviada na conversa!');
    } catch (err: any) {
      onNotify?.(err?.message || 'Erro ao enviar PIX.');
    } finally {
      setSendingAction(false);
    }
  }

  function handleSendComposerMessage() {
    if (!activeSession || !composerRef.current) return;
    if (!requireSelectedAttendant()) return;
    const markdown = serializeComposerDomToWhatsApp(composerRef.current);
    if (!markdown) return;
    const phone = activeSession.customerPhone;
    onChangeDraft(phone, markdown);
    // Clear composer visually right away
    composerRef.current.innerHTML = '';
    setComposerHasText(false);
    setSelectionToolbar(null);
    void (async () => {
      try {
        await apiFetch(`/api/tenants/${tenantSlug}/inbox/reply`, {
          method: 'POST',
          body: JSON.stringify({ customerPhone: phone, text: markdown, attendantName })
        });
        onChangeDraft(phone, '');
        await onRefreshInbox?.();
      } catch (err: any) {
        onNotify?.(err?.message || 'Erro ao enviar mensagem.');
      }
    })();
  }

  // Primary visible chips (no wrapping, no truncation)
  const mainRowChips: Array<{ key: FilterChipKey; label: string; count: number; dotClass?: string }> = [
    { key: 'ALL', label: 'Todas', count: counts.all },
    { key: 'AI', label: 'IA Ativa', count: counts.ai, dotClass: 'bg-[#22C55E]' },
    { key: 'WAITING', label: 'Aguardando', count: counts.waiting, dotClass: 'bg-rose-500' }
  ];

  // All filters inside `>` popover (including Não lidas & Desativado)
  const allFilterChips: Array<{ key: FilterChipKey; label: string; count: number; dotClass?: string }> = [
    ...mainRowChips,
    { key: 'UNREAD', label: 'Não lidas', count: counts.unread, dotClass: 'bg-amber-400' },
    { key: 'DISABLED', label: 'Desativado', count: counts.disabled, dotClass: 'bg-zinc-400' }
  ];

  const isOverflowFilterActive = filterChip === 'UNREAD' || filterChip === 'DISABLED';

  return (
    <div className="space-y-4">
      {/* 1. CABEÇALHO SUPERIOR FULL-WIDTH */}
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-[var(--nx-text)] shrink-0" />
          <h2 className="text-lg font-bold text-[var(--nx-text)]">Conversas</h2>
        </div>

        {/* Seletor "Atendendo como: [Nome]" (Dropdown via Portal p/ nunca ficar atrás dos cards) */}
        <div onClick={(e) => e.stopPropagation()}>
          <button
            ref={attendantBtnRef}
            type="button"
            data-testid="inbox-attendant-selector"
            onClick={() => {
              if (attendantPos) {
                setAttendantPos(null);
                return;
              }
              const rect = attendantBtnRef.current?.getBoundingClientRect();
              if (rect) {
                setAttendantPos({
                  top: rect.bottom + 6,
                  right: Math.max(12, window.innerWidth - rect.right)
                });
              }
            }}
            className={`inline-flex items-center gap-2 h-9 px-3 rounded-xl border bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] transition-colors ${
              attendantName
                ? 'border-[var(--nx-border-strong)]'
                : 'border-amber-500/60 dark:border-amber-400/50'
            } ${attendantShake ? 'nx-shake' : ''}`}
          >
            <User className={`w-3.5 h-3.5 shrink-0 ${attendantName ? 'text-[var(--nx-muted)]' : 'text-amber-600 dark:text-amber-400'}`} />
            <span className="text-[var(--nx-muted)] hidden sm:inline">Atendendo como:</span>
            <span className={`font-bold ${attendantName ? '' : 'text-amber-600 dark:text-amber-400'}`}>
              {attendantName || 'A definir'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
          </button>

          {attendantPos &&
            createPortal(
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ top: attendantPos.top, right: attendantPos.right }}
                className="fixed w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl py-1.5 z-[10050]"
              >
                <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                  Operador nesta sessão
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectAttendant('')}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-[var(--nx-surface-alt)] ${
                    !attendantName ? 'font-bold text-amber-600 dark:text-amber-400' : 'text-[var(--nx-muted)]'
                  }`}
                >
                  <span className="truncate">A definir</span>
                  {!attendantName && <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />}
                </button>
                <div className="my-1 border-t border-[var(--nx-border)]" />
                {attendantOptions.length === 0 ? (
                  <p className="px-3 py-2 text-[11px] text-[var(--nx-subtle)] leading-snug">
                    Cadastre operadores em Pessoas → Equipe para enviar mensagens identificadas.
                  </p>
                ) : (
                  attendantOptions.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleSelectAttendant(name)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-[var(--nx-surface-alt)] ${
                        attendantName === name ? 'font-bold text-[var(--nx-text)]' : 'text-[var(--nx-muted)]'
                      }`}
                    >
                      <span className="truncate">{name}</span>
                      {attendantName === name && <span className="w-2 h-2 rounded-full bg-[#22C55E] shrink-0" />}
                    </button>
                  ))
                )}
              </div>,
              document.body
            )}
        </div>
      </div>

      {/* 2. LAYOUT SPLIT-PANE DUAS COLUNAS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-220px)] lg:min-h-[560px] lg:max-h-[780px]">
        {/* COLUNA ESQUERDA (~33%): CARD ÚNICO DE CONTATOS */}
        <div
          className={`lg:col-span-4 nx-spotlight-card flex flex-col overflow-hidden ${
            mobileShowChat ? 'hidden lg:flex' : 'flex h-[72vh] lg:h-full'
          }`}
        >
          {/* Busca + Chips em linha única */}
          <div className="p-3.5 border-b border-[var(--nx-border)] space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nome ou número..."
                data-testid="inbox-search-input"
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-border-strong)]"
              />
            </div>

            {/* Chips em linha única + botão > (Popover via Portal) */}
            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap">
                {mainRowChips.map((chip) => {
                  const active = filterChip === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setFilterChip(chip.key)}
                      className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] font-semibold shrink-0 transition-colors border ${
                        active
                          ? 'bg-[#0A0A0B] text-white border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-border-strong)] hover:bg-[var(--nx-surface-alt)]'
                      }`}
                    >
                      {chip.dotClass && <span className={`w-1.5 h-1.5 rounded-full ${chip.dotClass}`} />}
                      <span>{chip.label}</span>
                      <span className={`text-[10px] ${active ? 'opacity-80' : 'text-[var(--nx-muted)]'}`}>
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                ref={overflowBtnRef}
                type="button"
                aria-label="Mais filtros"
                data-testid="inbox-filter-overflow-btn"
                onClick={() => {
                  if (overflowPos) {
                    setOverflowPos(null);
                    return;
                  }
                  const rect = overflowBtnRef.current?.getBoundingClientRect();
                  if (rect) {
                    setOverflowPos({
                      top: rect.bottom + 6,
                      right: Math.max(12, window.innerWidth - rect.right)
                    });
                  }
                }}
                className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                  isOverflowFilterActive
                    ? 'bg-[#0A0A0B] text-white border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                    : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                }`}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {overflowPos &&
                createPortal(
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ top: overflowPos.top, right: overflowPos.right }}
                    className="fixed w-52 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl py-1.5 z-[10050]"
                  >
                    {allFilterChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => {
                          setFilterChip(chip.key);
                          setOverflowPos(null);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-[var(--nx-surface-alt)] ${
                          filterChip === chip.key ? 'font-bold text-[var(--nx-text)]' : 'text-[var(--nx-muted)]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${chip.dotClass || 'bg-[var(--nx-text)]'}`} />
                          {chip.label}
                        </span>
                        <span className="text-[11px]">{chip.count}</span>
                      </button>
                    ))}
                  </div>,
                  document.body
                )}
            </div>
          </div>

          {/* Lista de Contatos (divisórias finas) */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--nx-border)]">
            {filteredSessions.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--nx-muted)]">
                Nenhuma conversa encontrada para este filtro.
              </div>
            ) : (
              filteredSessions.map((s) => {
                const isSelected = activeSession?.customerPhone === s.customerPhone;
                const displayName =
                  s.customerName || s.pushName || formatPhoneDisplay(s.customerPhone);
                return (
                  <div
                    key={s.customerPhone}
                    onClick={() => {
                      setSelectedPhone(s.customerPhone);
                      setMobileShowChat(true);
                      markSessionRead(s.customerPhone);
                    }}
                    className={`relative px-3.5 py-3 flex items-center gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[var(--nx-surface-alt)]' : 'hover:bg-[var(--nx-bg)]'
                    }`}
                  >
                    <InboxAvatar
                      src={s.avatarUrl}
                      alt={displayName}
                      fallbackText={getInitials(displayName, s.customerPhone)}
                      sizeClass="w-11 h-11"
                      textClass="text-xs"
                      statusColorClass={s.statusDotClass}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-bold text-[var(--nx-text)] truncate">{displayName}</p>
                          {s.prospectLead && (
                            <span
                              title={s.prospectLead.aiSummary || 'Lead promovido da Prospecção Regional'}
                              className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#D4FF00]/80 text-[#0A0A0B] dark:bg-[#D4FF00]/25 dark:text-[#D4FF00] shrink-0"
                            >
                              {s.prospectLead.status === 'HOT' ? 'Quente' : 'Lead'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-[var(--nx-muted)]">
                            {formatListDateOrTime(s.lastMsg?.createdAt || s.lastInteraction)}
                          </span>
                          <button
                            type="button"
                            aria-label="Opções da conversa"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (rowMenuState?.phone === s.customerPhone) {
                                setRowMenuState(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              setRowMenuState({
                                phone: s.customerPhone,
                                top: rect.bottom + 4,
                                right: Math.max(12, window.innerWidth - rect.right)
                              });
                            }}
                            className="w-5 h-5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[var(--nx-muted)]"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-[11px] text-[var(--nx-muted)] truncate">
                          {s.lastMessagePreview}
                        </p>
                        {s.unreadCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#22C55E] text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                            {s.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {rowMenuState?.phone === s.customerPhone &&
                      createPortal(
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{ top: rowMenuState.top, right: rowMenuState.right }}
                          className="fixed w-44 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl py-1 z-[10050]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onToggleHandoff(s.customerPhone, !s.isPaused);
                              setRowMenuState(null);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
                          >
                            {s.isPaused ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                            <span>{s.isPaused ? 'Reativar IA' : 'Assumir conversa'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleToggleAiBlock(s.customerPhone, !s.isAiDisabled);
                              setRowMenuState(null);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{s.isAiDisabled ? 'Habilitar IA' : 'Desativar IA'}</span>
                          </button>
                          {s.prospectLead && !s.prospectLead.convertedClientId && tenantSlug && (
                            <button
                              type="button"
                              onClick={async () => {
                                setRowMenuState(null);
                                try {
                                  const res = await apiFetch(
                                    `/api/tenants/${tenantSlug}/prospecting/leads/${s.prospectLead.id}/convert`,
                                    { method: 'POST' }
                                  );
                                  onNotify?.(
                                    res.alreadyExisted
                                      ? `Vinculado ao cliente ${res.client?.tradeName || ''}.`
                                      : `Lead convertido em cliente: ${res.client?.tradeName || ''}!`
                                  );
                                  await onRefreshInbox?.(s.customerPhone);
                                } catch (err: any) {
                                  onNotify?.(err?.message || 'Erro ao converter lead em cliente.');
                                }
                              }}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2 text-emerald-700 dark:text-emerald-300 border-t border-[var(--nx-border)] mt-1 pt-2"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Converter em Cliente</span>
                            </button>
                          )}
                        </div>,
                        document.body
                      )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* COLUNA DIREITA (~67%): CHAT ATIVO */}
        <div
          className={`lg:col-span-8 nx-spotlight-card flex flex-col overflow-hidden ${
            mobileShowChat ? 'flex h-[76vh] lg:h-full' : 'hidden lg:flex'
          }`}
        >
          {!activeSession ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="w-10 h-10 text-[var(--nx-subtle)]" />
              <p className="text-sm font-bold text-[var(--nx-text)]">Selecione uma conversa</p>
              <p className="text-xs text-[var(--nx-muted)] max-w-xs">
                Escolha um contato à esquerda para visualizar o histórico, ouvir áudios ou responder pelo WhatsApp.
              </p>
            </div>
          ) : (
            <>
              {/* Cabeçalho do Chat */}
              <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between gap-3 shrink-0 bg-[var(--nx-surface)]">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden w-8 h-8 rounded-lg border border-[var(--nx-border)] flex items-center justify-center shrink-0"
                    aria-label="Voltar para contatos"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <InboxAvatar
                    src={activeSession.avatarUrl}
                    alt={activeSession.customerName || activeSession.customerPhone}
                    fallbackText={getInitials(activeSession.customerName || activeSession.pushName, activeSession.customerPhone)}
                    sizeClass="w-10 h-10"
                    textClass="text-xs"
                    statusColorClass={activeSession.statusDotClass}
                  />

                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--nx-text)] truncate">
                      {activeSession.customerName || activeSession.pushName || formatPhoneDisplay(activeSession.customerPhone)}
                    </p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] text-[var(--nx-muted)]">
                        {formatPhoneDisplay(activeSession.customerPhone)}
                      </span>
                      <span
                        title={
                          activeSession.isAiDisabled
                            ? 'IA desativada permanentemente para este contato'
                            : activeSession.isPaused
                            ? 'IA pausada hoje (atendimento humano ativo) · Retorna automaticamente amanhã'
                            : activeSession.isWaiting
                            ? 'Conversa marcada como urgente/frustrada aguardando atenção da equipe'
                            : 'IA atendendo esta conversa automaticamente'
                        }
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          activeSession.isAiDisabled
                            ? 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300'
                            : activeSession.isPaused
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : activeSession.isWaiting
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {activeSession.isAiDisabled
                          ? 'IA Desativada'
                          : activeSession.isPaused
                          ? 'Pausado hoje'
                          : activeSession.isWaiting
                          ? 'Aguardando atenção'
                          : 'IA Ativa'}
                      </span>
                      {activeSession.prospectLead && (
                        <span
                          title={activeSession.prospectLead.aiSummary || 'Lead promovido da Prospecção Regional'}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#D4FF00]/85 text-[#0A0A0B] border border-[#99B800]/50 dark:bg-[#D4FF00]/25 dark:text-[#D4FF00] dark:border-[#D4FF00]/45"
                        >
                          {activeSession.prospectLead.status === 'HOT' ? 'Lead Quente' : 'Lead Prospecção'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    data-testid="inbox-handoff-btn"
                    onClick={() => onToggleHandoff(activeSession.customerPhone, !activeSession.isPaused)}
                    className="h-9 px-3.5 rounded-xl bg-[#0A0A0B] text-white dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                  >
                    {activeSession.isPaused ? (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Reativar IA</span>
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Assumir conversa</span>
                      </>
                    )}
                  </button>

                  {/* Botão de Relatório de Dados Coletados na Triagem */}
                  <button
                    type="button"
                    data-testid="inbox-triage-report-btn"
                    aria-label="Relatório de dados da triagem"
                    title="Relatório de dados coletados"
                    onClick={async () => {
                      if (!tenantSlug) return;
                      setTriageOpen(true);
                      setTriageLoading(true);
                      setTriageReport(null);
                      try {
                        const res = await apiFetch(
                          `/api/tenants/${tenantSlug}/inbox/${encodeURIComponent(activeSession.customerPhone)}/triage-report`
                        );
                        setTriageReport(res.report || null);
                      } catch (err: any) {
                        onNotify?.(err?.message || 'Erro ao carregar relatório da conversa.');
                      } finally {
                        setTriageLoading(false);
                      }
                    }}
                    className="w-9 h-9 rounded-lg border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
                  >
                    <ClipboardList className="w-4 h-4" />
                  </button>

                  <div>
                    <button
                      ref={chatMenuBtnRef}
                      type="button"
                      onClick={() => {
                        if (chatMenuPos) {
                          setChatMenuPos(null);
                          return;
                        }
                        const rect = chatMenuBtnRef.current?.getBoundingClientRect();
                        if (rect) {
                          setChatMenuPos({
                            top: rect.bottom + 6,
                            right: Math.max(12, window.innerWidth - rect.right)
                          });
                        }
                      }}
                      aria-label="Ações da conversa"
                      className="w-9 h-9 rounded-lg border-0 bg-transparent hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {chatMenuPos &&
                      createPortal(
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{ top: chatMenuPos.top, right: chatMenuPos.right }}
                          className="fixed w-52 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl py-1 z-[10050]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSendLocation(activeSession.customerPhone);
                              setChatMenuPos(null);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Enviar Localização</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSendReview(activeSession.customerPhone);
                              setChatMenuPos(null);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>Solicitar Avaliação</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleToggleAiBlock(activeSession.customerPhone, !activeSession.isAiDisabled);
                              setChatMenuPos(null);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{activeSession.isAiDisabled ? 'Habilitar IA' : 'Desativar IA'}</span>
                          </button>
                        </div>,
                        document.body
                      )}
                  </div>
                </div>
              </div>

              {/* Área de Mensagens com textura de bolinhas padrão Login / Solicitar Projeto */}
              <div className="relative flex-1 min-h-0 bg-[#F4F5F6] dark:bg-[#0D0E10]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-[0.075] dark:opacity-[0.09]"
                  style={{
                    backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
                    backgroundSize: '24px 24px'
                  }}
                />
                <div className="relative z-10 h-full overflow-y-auto px-4 py-4 space-y-2.5">
                {activeSession.msgs.map((msg: any, idx: number) => {
                  const prevMsg = idx > 0 ? activeSession.msgs[idx - 1] : null;
                  const showDateDivider =
                    !prevMsg ||
                    new Date(prevMsg.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

                  const isIncoming = msg.role === 'user';
                  const pres = extractMessagePresentation(msg);
                  const reactions: Array<{ emoji: string; by?: string }> = Array.isArray(pres.meta?.reactions)
                    ? pres.meta.reactions
                    : [];

                  const showAiPrefix =
                    msg.role === 'model' &&
                    pres.displayText &&
                    !/^\*?[A-Za-zÀ-ÿ]+:\*/.test(pres.displayText);

                  return (
                    <React.Fragment key={msg.id || idx}>
                      {showDateDivider && (
                        <div className="flex justify-center py-1">
                          <span className="px-3 py-1 rounded-full bg-white/90 dark:bg-white/10 border border-black/5 text-[11px] font-medium text-[var(--nx-muted)] shadow-2xs">
                            {formatDateDivider(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      <div className={`flex flex-col ${isIncoming ? 'items-start' : 'items-end'} group`}>
                        <div className="relative max-w-[85%] sm:max-w-[74%]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReactionTargetId((prev) => (prev === msg.id ? null : msg.id));
                            }}
                            aria-label="Reagir à mensagem"
                            className={`opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1.5 ${
                              isIncoming ? '-right-7' : '-left-7'
                            } w-6 h-6 rounded-full bg-white dark:bg-zinc-800 border border-black/10 shadow-xs flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)]`}
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>

                          {reactionTargetId === msg.id && msg.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute -top-9 ${
                                isIncoming ? 'left-0' : 'right-0'
                              } flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-zinc-900 border border-[var(--nx-border-strong)] shadow-lg z-30`}
                            >
                              {REACTION_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => handleReactMessage(msg.id, em)}
                                  className="w-6 h-6 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-sm flex items-center justify-center transition-transform hover:scale-125"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}

                          <div
                            className={`px-3.5 py-2.5 rounded-2xl space-y-2 ${
                              isIncoming
                                ? 'nx-chat-bubble text-[var(--nx-text)] rounded-tl-xs'
                                : 'nx-chat-bubble nx-chat-bubble--out text-[#111B21] dark:text-white rounded-tr-xs'
                            }`}
                          >
                            {pres.isImage && msg.mediaUrl && (
                              <AuthenticatedChatMedia
                                mediaUrl={msg.mediaUrl}
                                kind="image"
                                onZoom={(url) => setLightboxUrl(url)}
                              />
                            )}

                            {pres.isVideo && msg.mediaUrl && (
                              <AuthenticatedChatMedia mediaUrl={msg.mediaUrl} kind="video" />
                            )}

                            {pres.isAudio && (
                              <ChatAudioBubble
                                mediaUrl={msg.mediaUrl}
                                messageId={msg.id}
                                tenantSlug={tenantSlug}
                                initialTranscript={pres.meta?.transcript}
                                isIncoming={isIncoming}
                              />
                            )}

                            {pres.attachments.map((att, aIdx) => (
                              <AttachmentDownloadCard
                                key={`${att.name}-${aIdx}`}
                                attachment={att}
                                tenantSlug={tenantSlug}
                              />
                            ))}

                            {pres.displayText && (
                              <div className="text-[13px] leading-relaxed break-words">
                                {showAiPrefix && <strong className="font-bold mr-1">IA:</strong>}
                                {renderWhatsAppText(pres.displayText)}
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-1 text-[10px] opacity-65 select-none">
                              <span>{formatWaTime(msg.createdAt)}</span>
                              {!isIncoming && <CheckCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />}
                            </div>
                          </div>

                          {reactions.length > 0 && (
                            <div
                              className={`flex items-center gap-1 mt-0.5 ${
                                isIncoming ? 'justify-start pl-2' : 'justify-end pr-2'
                              }`}
                            >
                              {reactions.map((r, rIdx) => (
                                <span
                                  key={`${r.emoji}-${rIdx}`}
                                  title={r.by || ''}
                                  className="px-1.5 py-0.5 rounded-full bg-white dark:bg-zinc-800 border border-black/10 text-xs shadow-2xs"
                                >
                                  {r.emoji}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
                <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Barra de Envio (Rodapé limpo com editor visual WYSIWYG — Ctrl+B / Ctrl+I) */}
              <div className="border-t border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2.5 shrink-0">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendComposerMessage();
                  }}
                  className="flex items-center gap-2"
                >
                  {/* Botão Clipe (Menu via Portal) */}
                  <div onClick={(e) => e.stopPropagation()}>
                    <button
                      ref={attachBtnRef}
                      type="button"
                      data-testid="inbox-attach-btn"
                      onClick={() => {
                        if (attachMenuPos) {
                          setAttachMenuPos(null);
                          return;
                        }
                        const rect = attachBtnRef.current?.getBoundingClientRect();
                        if (rect) {
                          setAttachMenuPos({
                            bottom: window.innerHeight - rect.top + 8,
                            left: Math.max(12, rect.left)
                          });
                        }
                      }}
                      aria-label="Anexar"
                      className="w-10 h-10 rounded-xl border border-[var(--nx-border)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] shrink-0 transition-colors"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>

                    {attachMenuPos &&
                      createPortal(
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{ bottom: attachMenuPos.bottom, left: attachMenuPos.left }}
                          className="fixed w-52 rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl py-1.5 z-[10050]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuPos(null);
                              docInputRef.current?.click();
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5"
                          >
                            <FileText className="w-4 h-4 text-violet-500" />
                            <span>Documento</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuPos(null);
                              mediaInputRef.current?.click();
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5"
                          >
                            <ImageIcon className="w-4 h-4 text-sky-500" />
                            <span>Fotos e vídeos</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuPos(null);
                              cameraInputRef.current?.click();
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5"
                          >
                            <Camera className="w-4 h-4 text-rose-500" />
                            <span>Câmera</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuPos(null);
                              setContactModalOpen(true);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5"
                          >
                            <UserCheck className="w-4 h-4 text-blue-500" />
                            <span>Contato</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachMenuPos(null);
                              setPixModalOpen(true);
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5"
                          >
                            <QrCode className="w-4 h-4 text-emerald-500" />
                            <span>PIX</span>
                          </button>
                        </div>,
                        document.body
                      )}
                  </div>

                  {/* Hidden file inputs -> abrem modal com legenda opcional */}
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      openUploadPreview(f);
                    }}
                  />
                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      openUploadPreview(f);
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      openUploadPreview(f);
                    }}
                  />

                  {/* Editor WYSIWYG (Negrito/Itálico/Tachado via barra flutuante ou Ctrl+B / Ctrl+I / Ctrl+Shift+X — Ctrl+Z nativo preservado) */}
                  <div className="relative flex-1 min-w-0">
                    {!composerHasText && (
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-[var(--nx-subtle)] truncate max-w-[calc(100%-24px)]">
                        {attendantName
                          ? `Digite uma mensagem como ${attendantName.split(/\s+/)[0]}...`
                          : 'Selecione um operador acima para responder...'}
                      </span>
                    )}
                    <div
                      ref={composerRef}
                      contentEditable
                      role="textbox"
                      aria-multiline="true"
                      data-testid="inbox-composer-input"
                      onInput={(e) => {
                        const txt = (e.currentTarget.textContent || '').trim();
                        setComposerHasText(Boolean(txt));
                      }}
                      onMouseUp={() => window.requestAnimationFrame(updateSelectionToolbar)}
                      onKeyUp={() => window.requestAnimationFrame(updateSelectionToolbar)}
                      onBlur={() => {
                        window.setTimeout(() => {
                          const sel = window.getSelection();
                          if (!sel || !composerRef.current?.contains(sel.anchorNode)) {
                            setSelectionToolbar(null);
                          }
                        }, 120);
                      }}
                      onPaste={(e) => {
                        e.preventDefault();
                        const plain = e.clipboardData.getData('text/plain');
                        document.execCommand('insertText', false, plain);
                        const txt = (e.currentTarget.textContent || '').trim();
                        setComposerHasText(Boolean(txt));
                      }}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
                          e.preventDefault();
                          applyComposerFormat('bold');
                        } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'i') {
                          e.preventDefault();
                          applyComposerFormat('italic');
                        } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
                          e.preventDefault();
                          applyComposerFormat('strikeThrough');
                        } else if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendComposerMessage();
                        }
                      }}
                      className="w-full min-h-[40px] max-h-28 overflow-y-auto px-3.5 py-2.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-border-strong)] leading-relaxed"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleRecording}
                    aria-label={recording ? 'Parar gravação' : 'Gravar áudio'}
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      recording
                        ? 'bg-rose-500 border-rose-500 text-white animate-pulse'
                        : 'border-[var(--nx-border)] hover:bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>

                  <button
                    type="submit"
                    disabled={
                      sendingAction ||
                      sendingInboxPhone === activeSession.customerPhone ||
                      !composerHasText
                    }
                    data-testid="inbox-send-btn"
                    aria-label="Enviar mensagem"
                    className="w-10 h-10 rounded-xl bg-[#0A0A0B] text-white dark:bg-[#D4FF00] dark:text-[#0A0A0B] flex items-center justify-center shrink-0 hover:opacity-90 disabled:opacity-40 transition-opacity"
                  >
                    {sendingAction || sendingInboxPhone === activeSession.customerPhone ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Barra flutuante de formatação ao selecionar texto no composer */}
      {selectionToolbar &&
        createPortal(
          <div
            data-testid="inbox-selection-toolbar"
            style={{
              top: selectionToolbar.top,
              left: selectionToolbar.left,
              transform: 'translateX(-50%)'
            }}
            className="fixed z-[10055] flex items-center gap-0.5 px-1.5 py-1 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <button
              type="button"
              data-testid="inbox-format-bold-btn"
              title="Negrito (Ctrl+B)"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                applyComposerFormat('bold');
              }}
              className={`w-7 h-7 rounded-lg text-xs font-extrabold inline-flex items-center justify-center transition-colors ${
                selectionToolbar.bold
                  ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
              }`}
            >
              B
            </button>
            <button
              type="button"
              data-testid="inbox-format-italic-btn"
              title="Itálico (Ctrl+I)"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                applyComposerFormat('italic');
              }}
              className={`w-7 h-7 rounded-lg text-xs italic font-serif font-bold inline-flex items-center justify-center transition-colors ${
                selectionToolbar.italic
                  ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
              }`}
            >
              I
            </button>
            <button
              type="button"
              data-testid="inbox-format-strike-btn"
              title="Tachado (Ctrl+Shift+X)"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                applyComposerFormat('strikeThrough');
              }}
              className={`w-7 h-7 rounded-lg text-xs line-through font-bold inline-flex items-center justify-center transition-colors ${
                selectionToolbar.strike
                  ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
              }`}
            >
              S
            </button>
          </div>,
          document.body
        )}

      {/* Lightbox de Imagem */}
      {lightboxUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-[10060] bg-black/85 flex items-center justify-center p-4"
            onClick={() => setLightboxUrl(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxUrl}
              alt="Visualização"
              className="max-w-full max-h-[88vh] rounded-xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}

      {/* Modal Preview + Legenda Opcional ao enviar Foto, Vídeo ou Documento */}
      {pendingUpload &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleConfirmUpload}
              className="w-full max-w-md rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">Enviar Anexo</h3>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingUpload.previewUrl) URL.revokeObjectURL(pendingUpload.previewUrl);
                    setPendingUpload(null);
                  }}
                >
                  <X className="w-4 h-4 text-[var(--nx-muted)]" />
                </button>
              </div>

              {pendingUpload.previewUrl ? (
                <div className="rounded-xl overflow-hidden border border-[var(--nx-border)] bg-black/5 flex items-center justify-center max-h-60">
                  <img
                    src={pendingUpload.previewUrl}
                    alt={pendingUpload.file.name}
                    className="max-h-60 w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-3 p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]">
                  <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate text-[var(--nx-text)]">{pendingUpload.file.name}</p>
                    <p className="text-[11px] text-[var(--nx-muted)]">
                      {(pendingUpload.file.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
              )}

              <div className="nx-field">
                <input
                  type="text"
                  autoFocus
                  placeholder=" "
                  value={pendingUpload.caption}
                  onChange={(e) =>
                    setPendingUpload((prev) => (prev ? { ...prev, caption: e.target.value } : null))
                  }
                />
                <label>Legenda (opcional)</label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (pendingUpload.previewUrl) URL.revokeObjectURL(pendingUpload.previewUrl);
                    setPendingUpload(null);
                  }}
                  className="h-9 px-3.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={sendingAction} className="nx-btn-primary h-9 px-4 text-xs">
                  {sendingAction ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Enviar</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal Enviar Contato (Padrão WhatsApp com Fotos + Caixas NEO) */}
      {contactModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleSendContactSubmit}
              className="w-full max-w-md rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">Enviar Contato</h3>
                <button type="button" onClick={() => setContactModalOpen(false)}>
                  <X className="w-4 h-4 text-[var(--nx-muted)]" />
                </button>
              </div>

              {/* Busca com fotos estilo WhatsApp */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder="Pesquisar contato ou cliente..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-border-strong)]"
                  />
                </div>

                {searchableContacts.length > 0 && (
                  <div className="max-h-44 overflow-y-auto border border-[var(--nx-border)] rounded-xl divide-y divide-[var(--nx-border)] bg-[var(--nx-bg)]">
                    {searchableContacts.slice(0, 20).map((item, i) => (
                      <button
                        key={`${item.phone}-${i}`}
                        type="button"
                        onClick={() => {
                          setContactNameInput(item.name);
                          setContactPhoneInput(item.phone);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[var(--nx-surface-alt)] flex items-center gap-2.5 transition-colors"
                      >
                        <InboxAvatar
                          src={item.avatarUrl}
                          alt={item.name}
                          fallbackText={getInitials(item.name, item.phone)}
                          sizeClass="w-8 h-8"
                          textClass="text-[11px]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[var(--nx-text)] truncate">{item.name}</p>
                          <p className="text-[11px] text-[var(--nx-muted)] truncate">
                            {formatPhoneDisplay(item.phone)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Caixas de input no padrão oficial NEO (.nx-field) */}
              <div className="space-y-3">
                <div className="nx-field">
                  <input
                    type="text"
                    required
                    placeholder=" "
                    value={contactNameInput}
                    onChange={(e) => setContactNameInput(e.target.value)}
                  />
                  <label>Nome do contato *</label>
                </div>
                <div className="nx-field">
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    placeholder=" "
                    value={contactPhoneInput}
                    onChange={(e) => setContactPhoneInput(e.target.value)}
                  />
                  <label>Telefone WhatsApp *</label>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setContactModalOpen(false)}
                  className="h-9 px-3.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={sendingAction} className="nx-btn-primary h-9 px-4 text-xs">
                  {sendingAction ? 'Enviando...' : 'Enviar Contato'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal Enviar PIX (Somente Chave PIX / Copia e Cola + NumberField NEO) */}
      {pixModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleSendPixSubmit}
              className="w-full max-w-sm rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">Enviar Chave PIX</h3>
                <button type="button" onClick={() => setPixModalOpen(false)}>
                  <X className="w-4 h-4 text-[var(--nx-muted)]" />
                </button>
              </div>
              <p className="text-xs text-[var(--nx-muted)]">
                Envia a chave PIX oficial da empresa diretamente no WhatsApp (sem imagem de QR Code).
              </p>

              <NumberField
                label="Valor opcional (R$)"
                currency
                value={pixAmountInput}
                onChange={setPixAmountInput}
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPixModalOpen(false)}
                  className="h-9 px-3.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={sendingAction} className="nx-btn-primary h-9 px-4 text-xs">
                  {sendingAction ? 'Enviando...' : 'Enviar Chave PIX'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Modal de Relatório de Dados da Triagem (cópia por campo no hover + adicionar em clientes) */}
      {triageOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setTriageOpen(false);
            }}
          >
            <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--nx-border)]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
                    <ClipboardList className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--nx-text)] truncate">
                      Relatório da conversa
                    </h3>
                    <p className="text-[11px] text-[var(--nx-muted)] truncate">
                      Passe o mouse em qualquer dado para copiar.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTriageOpen(false)}
                  aria-label="Fechar relatório"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {triageLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Reunindo dados coletados pela IA...</span>
                  </div>
                ) : !triageReport ? (
                  <div className="py-10 text-center text-xs text-[var(--nx-muted)]">
                    Não foi possível carregar os dados desta conversa.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                        Dados coletados
                      </div>
                      <div className="divide-y divide-[var(--nx-border)] rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] overflow-hidden">
                        {(triageReport.fields || []).length === 0 ? (
                          <div className="p-4 text-xs text-[var(--nx-muted)] text-center">
                            Ainda não há dados coletados nesta conversa.
                          </div>
                        ) : (
                          triageReport.fields.map((field: any) => {
                            const isCopied = copiedKey === field.key;
                            return (
                              <div
                                key={field.key}
                                className="group px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--nx-surface-alt)]/70 transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--nx-subtle)]">
                                    {field.label}
                                  </div>
                                  <div className="text-xs font-medium text-[var(--nx-text)] break-words">
                                    {field.value}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  data-testid={`triage-copy-${field.key}`}
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(String(field.value || ''));
                                      setCopiedKey(field.key);
                                      window.setTimeout(() => setCopiedKey(null), 1600);
                                    } catch {
                                      onNotify?.('Não foi possível copiar automaticamente.');
                                    }
                                  }}
                                  title={`Copiar ${field.label}`}
                                  className="h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] text-[10.5px] font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-opacity shrink-0"
                                >
                                  {isCopied ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {((triageReport.documents || []).length > 0 ||
                      (triageReport.messageDocExtracts || []).length > 0) && (
                      <div className="space-y-1.5">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                          Documentos & comprovantes
                        </div>
                        <div className="space-y-2">
                          {(triageReport.documents || []).map((doc: any) => (
                            <div
                              key={doc.id}
                              className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[var(--nx-text)] truncate">{doc.title}</span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--nx-border)] bg-[var(--nx-surface)] text-[var(--nx-muted)]">
                                  {doc.docType}
                                </span>
                              </div>
                              {doc.aiSummary && (
                                <p className="text-[11px] text-[var(--nx-muted)]">{doc.aiSummary}</p>
                              )}
                              <div className="flex flex-wrap gap-3 text-[10.5px] text-[var(--nx-muted)] tabular-data">
                                {doc.amount !== null && doc.amount !== undefined && (
                                  <span>Valor: R$ {Number(doc.amount).toFixed(2).replace('.', ',')}</span>
                                )}
                                {doc.dueDate && <span>Venc.: {doc.dueDate}</span>}
                                {doc.customerDocument && <span>Doc.: {doc.customerDocument}</span>}
                                {doc.customerEmail && <span>E-mail: {doc.customerEmail}</span>}
                              </div>
                            </div>
                          ))}
                          {(triageReport.messageDocExtracts || []).map((ext: any, i: number) => (
                            <div
                              key={`ext-${i}`}
                              className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs space-y-1"
                            >
                              <div className="font-bold text-[var(--nx-text)]">{ext.title}</div>
                              {ext.summary && <p className="text-[11px] text-[var(--nx-muted)]">{ext.summary}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {triageReport && (
                <div className="px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--nx-muted)] truncate">
                    {triageReport.existingClient
                      ? `Cliente já cadastrado: ${triageReport.existingClient.tradeName}`
                      : 'Ainda não está em Clientes'}
                  </span>
                  <button
                    type="button"
                    data-testid="triage-add-client-btn"
                    disabled={savingTriageClient || !tenantSlug}
                    onClick={async () => {
                      setSavingTriageClient(true);
                      try {
                        const res = await apiFetch(`/api/tenants/${tenantSlug}/clients`, {
                          method: 'POST',
                          body: JSON.stringify({
                            ...triageReport.clientPrefill,
                            source: 'inbox_triage'
                          })
                        });
                        onNotify?.(
                          res.client?.deduplicated || triageReport.existingClient
                            ? `Cliente atualizado: ${res.client?.tradeName || ''}`
                            : `Adicionado em Clientes: ${res.client?.tradeName || ''}`
                        );
                        setTriageReport((prev: any) =>
                          prev ? { ...prev, existingClient: res.client } : prev
                        );
                      } catch (err: any) {
                        onNotify?.(err?.message || 'Erro ao salvar cliente.');
                      } finally {
                        setSavingTriageClient(false);
                      }
                    }}
                    className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all shrink-0 disabled:opacity-60"
                  >
                    {savingTriageClient ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {triageReport.existingClient ? 'Atualizar cliente' : 'Adicionar em clientes'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
