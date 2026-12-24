import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sliders,
  Terminal,
  Wrench,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { CustomSelect } from '../../CustomSelect';

export type AfterHoursBehavior =
  | 'inform_and_triage'
  | 'handoff'
  | 'collect_only'
  | 'custom_message';

export interface AiBehaviorConfig {
  attendantName: string;
  tone: string;
  botIdentity: string;
  greeting: string;
  useEmojis: boolean;
  serviceHoursNote: string;
  afterHoursBehavior: AfterHoursBehavior;
  afterHoursMessage: string;
  deliveryPolicy: string;
  paymentMethods: string;
  instructions: string;
  handoffRules: string;
  handoffTriggers: string[];
  forbiddenWords: string[];
  discountHandoffMessage?: string;
}

interface ToolsEvaluated {
  declared: string[];
  executed: Array<{ name: string; args?: unknown; result?: unknown }>;
}

interface SimulatedTags {
  isHandoff?: boolean;
  isNoResponse?: boolean;
  sentiment?: string;
  missedDemands?: unknown[];
  photoCodes?: unknown[];
  triageData?: Record<string, unknown> | null;
  docExtract?: Record<string, unknown> | null;
  bookAppointment?: Record<string, unknown> | null;
  sendLocation?: boolean;
  sendVcard?: boolean;
  poll?: Record<string, unknown> | null;
  sendReview?: boolean;
  sendBillingFiles?: boolean;
  sendQuotePdf?: unknown;
  simulatedActions?: Array<{ tool?: string; args?: unknown; simulated?: boolean; [k: string]: unknown }>;
  [key: string]: unknown;
}

interface ReplyDiagnostics {
  toolsEvaluated: ToolsEvaluated;
  blockedTools: string[];
  simulatedTags: SimulatedTags;
  appliedBehavior: Partial<AiBehaviorConfig> & Record<string, unknown>;
}

interface EphemeralMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  createdAt: string;
  isDraftTurn?: boolean;
  diagnostics?: ReplyDiagnostics;
}

interface AdminAiBehaviorTabProps {
  tenantSlug: string;
  tenantName?: string;
  onNotify: (msg: string) => void;
  onRefreshSession: () => Promise<void> | void;
}

const DEFAULT_FORBIDDEN_WORDS = [
  'sistema',
  'robô',
  'planilha',
  'banco de dados',
  'inteligência artificial'
];

const DEFAULT_BEHAVIOR: AiBehaviorConfig = {
  attendantName: 'Atendente',
  tone: 'humano, prestativo, ágil e focado em resolver o problema do cliente',
  botIdentity: '',
  greeting: '',
  useEmojis: true,
  serviceHoursNote: '',
  afterHoursBehavior: 'inform_and_triage',
  afterHoursMessage: '',
  deliveryPolicy: 'Atendimento presencial e digital.',
  paymentMethods: 'PIX, Cartão e Boleto.',
  instructions: '',
  handoffRules: '',
  handoffTriggers: [],
  forbiddenWords: [...DEFAULT_FORBIDDEN_WORDS],
  discountHandoffMessage: ''
};

const AFTER_HOURS_OPTIONS: Array<{ value: AfterHoursBehavior; label: string }> = [
  { value: 'inform_and_triage', label: 'Informar horário e seguir triagem' },
  { value: 'handoff', label: 'Informar fechamento e transferir para humano' },
  { value: 'collect_only', label: 'Apenas coletar dados para retorno' },
  { value: 'custom_message', label: 'Enviar mensagem personalizada fora do horário' }
];

function normalizeStringArray(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const trimmed = String(item ?? '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function normalizeBehavior(raw: unknown): AiBehaviorConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawAfter = String(src.afterHoursBehavior || DEFAULT_BEHAVIOR.afterHoursBehavior);
  const validAfter: AfterHoursBehavior =
    rawAfter === 'inform_and_triage' ||
    rawAfter === 'handoff' ||
    rawAfter === 'collect_only' ||
    rawAfter === 'custom_message'
      ? rawAfter
      : 'inform_and_triage';

  return {
    attendantName: typeof src.attendantName === 'string' ? src.attendantName : DEFAULT_BEHAVIOR.attendantName,
    tone: typeof src.tone === 'string' ? src.tone : DEFAULT_BEHAVIOR.tone,
    botIdentity: typeof src.botIdentity === 'string' ? src.botIdentity : DEFAULT_BEHAVIOR.botIdentity,
    greeting: typeof src.greeting === 'string' ? src.greeting : DEFAULT_BEHAVIOR.greeting,
    useEmojis: typeof src.useEmojis === 'boolean' ? src.useEmojis : DEFAULT_BEHAVIOR.useEmojis,
    serviceHoursNote: typeof src.serviceHoursNote === 'string' ? src.serviceHoursNote : DEFAULT_BEHAVIOR.serviceHoursNote,
    afterHoursBehavior: validAfter,
    afterHoursMessage: typeof src.afterHoursMessage === 'string' ? src.afterHoursMessage : DEFAULT_BEHAVIOR.afterHoursMessage,
    deliveryPolicy: typeof src.deliveryPolicy === 'string' ? src.deliveryPolicy : DEFAULT_BEHAVIOR.deliveryPolicy,
    paymentMethods: typeof src.paymentMethods === 'string' ? src.paymentMethods : DEFAULT_BEHAVIOR.paymentMethods,
    instructions: typeof src.instructions === 'string' ? src.instructions : DEFAULT_BEHAVIOR.instructions,
    handoffRules: typeof src.handoffRules === 'string' ? src.handoffRules : DEFAULT_BEHAVIOR.handoffRules,
    handoffTriggers: normalizeStringArray(src.handoffTriggers, []),
    forbiddenWords: normalizeStringArray(src.forbiddenWords, DEFAULT_FORBIDDEN_WORDS),
    discountHandoffMessage:
      typeof src.discountHandoffMessage === 'string' ? src.discountHandoffMessage : ''
  };
}

function buildBehaviorPayload(cfg: AiBehaviorConfig): AiBehaviorConfig {
  const payload: AiBehaviorConfig = {
    attendantName: cfg.attendantName.trim().slice(0, 80) || DEFAULT_BEHAVIOR.attendantName,
    tone: cfg.tone.trim().slice(0, 240) || DEFAULT_BEHAVIOR.tone,
    botIdentity: cfg.botIdentity.trim().slice(0, 160),
    greeting: cfg.greeting.trim().slice(0, 400),
    useEmojis: Boolean(cfg.useEmojis),
    serviceHoursNote: cfg.serviceHoursNote.trim().slice(0, 400),
    afterHoursBehavior: cfg.afterHoursBehavior,
    afterHoursMessage: cfg.afterHoursMessage.trim().slice(0, 500),
    deliveryPolicy: cfg.deliveryPolicy.trim().slice(0, 500),
    paymentMethods: cfg.paymentMethods.trim().slice(0, 300),
    instructions: cfg.instructions.trim().slice(0, 2500),
    handoffRules: cfg.handoffRules.trim().slice(0, 1200),
    handoffTriggers: cfg.handoffTriggers.slice(0, 25).map((s) => s.trim().slice(0, 120)).filter(Boolean),
    forbiddenWords: cfg.forbiddenWords.slice(0, 50).map((s) => s.trim().slice(0, 60)).filter(Boolean)
  };
  if (cfg.discountHandoffMessage !== undefined) {
    payload.discountHandoffMessage = cfg.discountHandoffMessage.trim().slice(0, 300);
  }
  return payload;
}

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const INPUT_CLASS =
  'w-full h-10 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] transition-colors';

const TEXTAREA_CLASS =
  'w-full px-3 py-2.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] transition-colors resize-y leading-relaxed';

export const AdminAiBehaviorTab: React.FC<AdminAiBehaviorTabProps> = ({
  tenantSlug,
  tenantName,
  onNotify,
  onRefreshSession
}) => {
  const [form, setForm] = useState<AiBehaviorConfig>(() => ({ ...DEFAULT_BEHAVIOR }));
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(DEFAULT_BEHAVIOR));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Chip inputs
  const [triggerDraft, setTriggerDraft] = useState('');
  const [forbiddenDraft, setForbiddenDraft] = useState('');

  // Ephemeral Test Chat state
  const [useDraftBehavior, setUseDraftBehavior] = useState(false);
  const [history, setHistory] = useState<EphemeralMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const [openDiagnostics, setOpenDiagnostics] = useState<Record<string, boolean>>({});

  const requestSeqRef = useRef(0);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const isDirty = useMemo(() => JSON.stringify(form) !== savedSnapshot, [form, savedSnapshot]);

  const loadBehavior = useCallback(async () => {
    if (!tenantSlug) return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiFetch(`/api/admin/tenants/${encodeURIComponent(tenantSlug)}/ai-behavior`);
      if (reqId !== requestSeqRef.current) return;
      const normalized = normalizeBehavior(res.behavior);
      setForm(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
    } catch (err: any) {
      if (reqId !== requestSeqRef.current) return;
      const msg = err?.message || 'Erro ao carregar comportamento da IA.';
      setLoadError(msg);
      onNotify(msg);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [tenantSlug, onNotify]);

  useEffect(() => {
    setHistory([]);
    setOpenDiagnostics({});
    setChatInput('');
    setChatError('');
    setTriggerDraft('');
    setForbiddenDraft('');
    void loadBehavior();
  }, [tenantSlug, loadBehavior]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [history.length, sendingChat]);

  function updateField<K extends keyof AiBehaviorConfig>(key: K, value: AiBehaviorConfig[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleAddChip(
    field: 'handoffTriggers' | 'forbiddenWords',
    rawValue: string,
    clearInput: () => void,
    maxItems: number,
    maxChars: number
  ) {
    const cleaned = rawValue.trim().slice(0, maxChars);
    if (!cleaned) return;
    setForm((prev) => {
      const existing = prev[field];
      if (existing.length >= maxItems) {
        onNotify(`Limite máximo de ${maxItems} itens atingido.`);
        return prev;
      }
      if (existing.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return { ...prev, [field]: [...existing, cleaned] };
    });
    clearInput();
  }

  function handleRemoveChip(field: 'handoffTriggers' | 'forbiddenWords', idx: number) {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== idx)
    }));
  }

  async function handleSaveBehavior(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!tenantSlug || saving) return;
    setSaving(true);
    try {
      const payload = buildBehaviorPayload(form);
      const res = await apiFetch(`/api/admin/tenants/${encodeURIComponent(tenantSlug)}/ai-behavior`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      const updated = normalizeBehavior(res.behavior || payload);
      setForm(updated);
      setSavedSnapshot(JSON.stringify(updated));
      onNotify(`Comportamento da IA salvo para ${tenantName || tenantSlug}.`);
      await onRefreshSession();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar comportamento da IA.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTestMessage(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const text = chatInput.trim();
    if (!text || !tenantSlug || sendingChat) return;

    setChatError('');
    const priorHistory = history
      .slice(-20)
      .map((m) => ({
        role: m.role,
        content: String(m.content || '').slice(0, 2000)
      }));

    const userMsg: EphemeralMessage = {
      id: makeLocalId('u'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString()
    };

    setHistory((prev) => [...prev, userMsg]);
    setChatInput('');
    setSendingChat(true);

    try {
      const body: Record<string, unknown> = {
        message: text,
        history: priorHistory
      };
      if (useDraftBehavior) {
        body.draftBehavior = buildBehaviorPayload(form);
      }

      const res = await apiFetch(`/api/admin/tenants/${encodeURIComponent(tenantSlug)}/test-chat`, {
        method: 'POST',
        timeoutMs: 30000,
        body: JSON.stringify(body)
      });

      const simulatedTags: SimulatedTags =
        res.simulatedTags && typeof res.simulatedTags === 'object' ? res.simulatedTags : {};
      const rawReply =
        typeof res.replyText === 'string'
          ? res.replyText
          : typeof res.response?.replyText === 'string'
          ? res.response.replyText
          : '';
      const displayReply =
        rawReply.trim() ||
        (simulatedTags.isNoResponse
          ? '[Sem resposta automática simulada — fluxo encerrado em silêncio]'
          : '[Resposta vazia retornada pelo modelo]');

      const diagnostics: ReplyDiagnostics = {
        toolsEvaluated: {
          declared: Array.isArray(res.toolsEvaluated?.declared) ? res.toolsEvaluated.declared : [],
          executed: Array.isArray(res.toolsEvaluated?.executed) ? res.toolsEvaluated.executed : []
        },
        blockedTools: Array.isArray(res.blockedTools) ? res.blockedTools : [],
        simulatedTags,
        appliedBehavior:
          res.appliedBehavior && typeof res.appliedBehavior === 'object' ? res.appliedBehavior : {}
      };

      const msgId = makeLocalId('m');
      const modelMsg: EphemeralMessage = {
        id: msgId,
        role: 'model',
        content: displayReply,
        createdAt: new Date().toISOString(),
        isDraftTurn: useDraftBehavior,
        diagnostics
      };

      setHistory((prev) => [...prev, modelMsg]);
      // Auto-expand diagnostics if tools were executed/blocked or handoff triggered
      if (
        diagnostics.blockedTools.length > 0 ||
        diagnostics.toolsEvaluated.executed.length > 0 ||
        Boolean(simulatedTags.isHandoff)
      ) {
        setOpenDiagnostics((prev) => ({ ...prev, [msgId]: true }));
      }
    } catch (err: any) {
      const msg = err?.message || 'Erro ao executar simulação efêmera.';
      setChatError(msg);
      onNotify(msg);
    } finally {
      setSendingChat(false);
    }
  }

  function handleResetConversation() {
    setHistory([]);
    setOpenDiagnostics({});
    setChatError('');
  }

  if (!tenantSlug) {
    return (
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-8 text-center text-xs text-[var(--nx-muted)]">
        Selecione uma empresa acima para editar o comportamento da IA.
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start"
      data-testid="admin-ai-behavior-tab"
    >
      {/* COLUNA ESQUERDA: Formulário de Comportamento por Empresa */}
      <form
        onSubmit={handleSaveBehavior}
        className="xl:col-span-7 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs sm:text-sm font-bold text-[var(--nx-text)]">
                  Comportamento da IA
                </h3>
                {isDirty && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35">
                    Alterações não salvas
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--nx-muted)] truncate">
                Empresa: <strong className="text-[var(--nx-text)]">{tenantName || tenantSlug}</strong>
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || saving}
            data-testid="admin-behavior-save-btn"
            className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all disabled:opacity-50 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Salvando...' : 'Salvar comportamento'}</span>
          </button>
        </div>

        {loadError && (
          <div className="m-4 p-3 rounded-xl border border-rose-300/70 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-500/10 flex items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {loadError}
            </span>
            <button
              type="button"
              onClick={() => void loadBehavior()}
              className="px-2.5 py-1 rounded-lg border border-rose-300 dark:border-rose-500/40 text-[11px] font-semibold"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Carregando configurações de comportamento...</span>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-5">
            {/* Bloco 1: Identidade, Tom & Saudação */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                <Bot className="w-3.5 h-3.5" />
                <span>Identidade & Tom de Voz</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Nome do atendente
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.attendantName}
                    onChange={(e) => updateField('attendantName', e.target.value)}
                    placeholder="Ex: Ana, Lucas, Equipe Guri"
                    data-testid="behavior-attendant-name"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Identidade da empresa / papel
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={form.botIdentity}
                    onChange={(e) => updateField('botIdentity', e.target.value)}
                    placeholder="Ex: Consultora técnica da Desentupidora Guri"
                    data-testid="behavior-bot-identity"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Tom de comunicação
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={form.tone}
                  onChange={(e) => updateField('tone', e.target.value)}
                  placeholder="Ex: humano, direto, acolhedor e resolutivo"
                  data-testid="behavior-tone"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Saudação inicial preferida
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={form.greeting}
                  onChange={(e) => updateField('greeting', e.target.value)}
                  placeholder="Ex: Olá! Aqui é da equipe de atendimento. Como posso te ajudar hoje?"
                  data-testid="behavior-greeting"
                  className={TEXTAREA_CLASS}
                />
              </div>

              <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--nx-text)]">
                    Permitir emojis nas respostas
                  </div>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Quando desligado, a IA evita 100% qualquer emoji nas mensagens enviadas ao cliente.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.useEmojis}
                  data-testid="behavior-use-emojis"
                  onClick={() => updateField('useEmojis', !form.useEmojis)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    form.useEmojis
                      ? 'bg-[var(--nx-primary)] border-transparent'
                      : 'bg-[var(--nx-surface-alt)] border-[var(--nx-border-strong)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      form.useEmojis
                        ? 'translate-x-6 bg-[var(--nx-primary-fg)]'
                        : 'translate-x-1 bg-[var(--nx-muted)]'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Bloco 2: Horários, Fora de Horário & Políticas */}
            <section className="pt-4 border-t border-[var(--nx-border)] space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                <Clock className="w-3.5 h-3.5" />
                <span>Horário de Atendimento & Políticas</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Observação de horário de atendimento
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={form.serviceHoursNote}
                    onChange={(e) => updateField('serviceHoursNote', e.target.value)}
                    placeholder="Ex: Plantão 24h para emergências; agendamentos 08h–18h"
                    data-testid="behavior-service-hours-note"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Comportamento fora do horário
                  </label>
                  <CustomSelect
                    variant="compact"
                    className="w-full"
                    buttonClassName="w-full h-10 rounded-xl border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs"
                    value={form.afterHoursBehavior}
                    onChange={(val) => updateField('afterHoursBehavior', val as AfterHoursBehavior)}
                    options={AFTER_HOURS_OPTIONS}
                    placeholder="Selecionar comportamento"
                    testId="behavior-after-hours-select"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Mensagem / orientação fora do horário
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={form.afterHoursMessage}
                  onChange={(e) => updateField('afterHoursMessage', e.target.value)}
                  placeholder="Ex: Estamos fora do horário comercial no momento, mas já vou registrar seu contato para retornarmos logo pela manhã."
                  data-testid="behavior-after-hours-message"
                  className={TEXTAREA_CLASS}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Política de entrega / atendimento
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={form.deliveryPolicy}
                    onChange={(e) => updateField('deliveryPolicy', e.target.value)}
                    placeholder="Ex: Atendimento presencial e visita técnica na região."
                    data-testid="behavior-delivery-policy"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Formas de pagamento
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={form.paymentMethods}
                    onChange={(e) => updateField('paymentMethods', e.target.value)}
                    placeholder="Ex: PIX, Cartão de Crédito/Débito e Boleto."
                    data-testid="behavior-payment-methods"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </section>

            {/* Bloco 3: Instruções, Handoff & Palavras Proibidas */}
            <section className="pt-4 border-t border-[var(--nx-border)] space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Instruções, Transbordo & Restrições</span>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Instruções específicas da empresa
                </label>
                <textarea
                  rows={4}
                  maxLength={2500}
                  value={form.instructions}
                  onChange={(e) => updateField('instructions', e.target.value)}
                  placeholder="Regras operacionais, scripts obrigatórios de triagem, perguntas essenciais ou restrições de preço..."
                  data-testid="behavior-instructions"
                  className={TEXTAREA_CLASS}
                />
                <div className="text-[10px] text-right text-[var(--nx-subtle)] tabular-data">
                  {form.instructions.length}/2500
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Regras de transferência para humano (Handoff)
                </label>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={form.handoffRules}
                  onChange={(e) => updateField('handoffRules', e.target.value)}
                  placeholder="Descreva quando a IA deve encerrar a coleta e acionar a equipe humana."
                  data-testid="behavior-handoff-rules"
                  className={TEXTAREA_CLASS}
                />
              </div>

              {/* Gatilhos de Handoff (Chips) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Gatilhos de transferência ({form.handoffTriggers.length}/25)
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={triggerDraft}
                    onChange={(e) => setTriggerDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChip(
                          'handoffTriggers',
                          triggerDraft,
                          () => setTriggerDraft(''),
                          25,
                          120
                        );
                      }
                    }}
                    placeholder="Ex: reclamação, falar com gerente, desconto especial"
                    data-testid="behavior-handoff-trigger-input"
                    className={INPUT_CLASS}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleAddChip(
                        'handoffTriggers',
                        triggerDraft,
                        () => setTriggerDraft(''),
                        25,
                        120
                      )
                    }
                    data-testid="behavior-handoff-trigger-add"
                    className="h-10 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
                {form.handoffTriggers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {form.handoffTriggers.map((trigger, idx) => (
                      <span
                        key={`${trigger}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)]"
                      >
                        <span>{trigger}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveChip('handoffTriggers', idx)}
                          aria-label={`Remover gatilho ${trigger}`}
                          className="text-[var(--nx-muted)] hover:text-rose-500 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Palavras Proibidas (Chips) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Palavras proibidas ({form.forbiddenWords.length}/50)
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={forbiddenDraft}
                    onChange={(e) => setForbiddenDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChip(
                          'forbiddenWords',
                          forbiddenDraft,
                          () => setForbiddenDraft(''),
                          50,
                          60
                        );
                      }
                    }}
                    placeholder="Ex: robô, inteligência artificial, sistema"
                    data-testid="behavior-forbidden-word-input"
                    className={INPUT_CLASS}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleAddChip(
                        'forbiddenWords',
                        forbiddenDraft,
                        () => setForbiddenDraft(''),
                        50,
                        60
                      )
                    }
                    data-testid="behavior-forbidden-word-add"
                    className="h-10 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>
                {form.forbiddenWords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {form.forbiddenWords.map((word, idx) => (
                      <span
                        key={`${word}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300"
                      >
                        <Ban className="w-3 h-3 shrink-0" />
                        <span>{word}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveChip('forbiddenWords', idx)}
                          aria-label={`Remover palavra ${word}`}
                          className="opacity-70 hover:opacity-100 transition-opacity"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Rodapé Salvar */}
            <div className="pt-4 border-t border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-[var(--nx-muted)]">
                {isDirty ? 'Você possui edições pendentes para salvar.' : 'Configuração sincronizada com o banco.'}
              </span>
              <button
                type="submit"
                disabled={loading || saving}
                className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{saving ? 'Salvando...' : 'Salvar alterações'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* COLUNA DIREITA: Chat de Teste Efêmero & Diagnóstico */}
      <div className="xl:col-span-5 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-col overflow-hidden xl:sticky xl:top-4 max-h-[calc(100dvh-120px)]">
        {/* Cabeçalho + Badge Efêmero */}
        <div className="px-4 py-3.5 border-b border-[var(--nx-border)] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35">
                <Eye className="w-3 h-3 shrink-0" />
                <span>Chat de Teste Efêmero (0 gravações, 0 envios reais)</span>
              </div>
              <p className="text-[11px] text-[var(--nx-muted)] mt-1.5">
                Executa prompt, ferramentas e bloqueios reais em memória sem gravar sessões ou disparar mensagens.
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetConversation}
              disabled={history.length === 0 && !chatError}
              data-testid="test-chat-reset-btn"
              className="h-8 px-2.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 shrink-0 disabled:opacity-45"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpar conversa</span>
            </button>
          </div>

          {/* Toggle Rascunho Atual */}
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] px-3 py-2 cursor-pointer select-none">
            <div className="min-w-0">
              <div className="text-[11.5px] font-semibold text-[var(--nx-text)]">
                Testar rascunho atual (sem salvar)
              </div>
              <div className="text-[10.5px] text-[var(--nx-muted)]">
                {useDraftBehavior
                  ? 'Enviando alterações atuais do formulário em memória'
                  : isDirty
                  ? 'Usando versão salva · ative para testar o rascunho'
                  : 'Usando comportamento salvo desta empresa'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={useDraftBehavior}
              onChange={(e) => setUseDraftBehavior(e.target.checked)}
              data-testid="test-chat-draft-toggle"
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                useDraftBehavior
                  ? 'bg-[var(--nx-primary)] border-transparent'
                  : 'bg-[var(--nx-surface-alt)] border-[var(--nx-border-strong)]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                  useDraftBehavior
                    ? 'translate-x-4 bg-[var(--nx-primary-fg)]'
                    : 'translate-x-0.5 bg-[var(--nx-muted)]'
                }`}
              />
            </span>
          </label>
        </div>

        {/* Lista de Mensagens em Memória */}
        <div
          ref={chatScrollRef}
          className="flex-1 min-h-[320px] max-h-[500px] overflow-y-auto p-4 space-y-3 bg-[var(--nx-bg)]/60"
          data-testid="test-chat-history"
        >
          {history.length === 0 ? (
            <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 space-y-2">
              <div className="w-10 h-10 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-center text-[var(--nx-muted)]">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="text-xs font-bold text-[var(--nx-text)]">
                Nenhuma mensagem simulada ainda
              </div>
              <p className="text-[11px] text-[var(--nx-muted)] max-w-xs leading-relaxed">
                Envie uma mensagem como se fosse um cliente no WhatsApp para validar tom, saudação, regras e ferramentas da empresa.
              </p>
            </div>
          ) : (
            history.map((msg) => {
              const isUser = msg.role === 'user';
              const diag = msg.diagnostics;
              const isDiagOpen = Boolean(openDiagnostics[msg.id]);
              const executedCount = diag?.toolsEvaluated?.executed?.length || 0;
              const blockedCount = diag?.blockedTools?.length || 0;
              const isHandoff = Boolean(diag?.simulatedTags?.isHandoff);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1.5`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] rounded-br-sm'
                        : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] rounded-bl-sm'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {!isUser && diag && (
                    <div className="w-full max-w-[95%] rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenDiagnostics((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        data-testid={`test-chat-diagnostics-toggle-${msg.id}`}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]/60 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5 flex-wrap">
                          <Terminal className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                          <span>Diagnóstico</span>
                          {msg.isDraftTurn && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] text-[9.5px] font-bold">
                              Rascunho
                            </span>
                          )}
                          {executedCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-bold tabular-data">
                              {executedCount} tool(s)
                            </span>
                          )}
                          {blockedCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9.5px] font-bold tabular-data">
                              {blockedCount} bloqueada(s)
                            </span>
                          )}
                          {isHandoff && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[9.5px] font-bold">
                              HANDOFF
                            </span>
                          )}
                        </span>
                        {isDiagOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                        )}
                      </button>

                      {isDiagOpen && (
                        <div className="px-3 pb-3 pt-1 border-t border-[var(--nx-border)] space-y-2.5 text-[11px]">
                          {/* Ferramentas Avaliadas */}
                          <div>
                            <div className="font-bold text-[var(--nx-text)] inline-flex items-center gap-1 mb-1">
                              <Wrench className="w-3 h-3 text-[var(--nx-muted)]" />
                              <span>toolsEvaluated</span>
                            </div>
                            <div className="text-[10.5px] text-[var(--nx-muted)]">
                              Declaradas:{' '}
                              <span className="text-[var(--nx-text)] font-mono">
                                {diag.toolsEvaluated.declared.length > 0
                                  ? diag.toolsEvaluated.declared.join(', ')
                                  : 'nenhuma'}
                              </span>
                            </div>
                            {diag.toolsEvaluated.executed.length > 0 && (
                              <pre className="mt-1 p-2 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[10px] text-[var(--nx-text)] overflow-x-auto font-mono">
                                {JSON.stringify(diag.toolsEvaluated.executed, null, 2)}
                              </pre>
                            )}
                          </div>

                          {/* Ferramentas Bloqueadas */}
                          <div>
                            <div className="font-bold text-[var(--nx-text)] mb-0.5">blockedTools</div>
                            {diag.blockedTools.length === 0 ? (
                              <span className="text-[10.5px] text-[var(--nx-muted)]">Nenhuma</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {diag.blockedTools.map((toolName, i) => (
                                  <span
                                    key={`${toolName}-${i}`}
                                    className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-mono"
                                  >
                                    {toolName}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Tags Simuladas */}
                          <div>
                            <div className="font-bold text-[var(--nx-text)] mb-1">simulatedTags</div>
                            <pre className="p-2 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[10px] text-[var(--nx-text)] overflow-x-auto font-mono">
                              {JSON.stringify(diag.simulatedTags, null, 2)}
                            </pre>
                          </div>

                          {/* Comportamento Aplicado */}
                          <div>
                            <div className="font-bold text-[var(--nx-text)] mb-1">appliedBehavior</div>
                            <pre className="p-2 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[10px] text-[var(--nx-text)] overflow-x-auto font-mono max-h-40">
                              {JSON.stringify(diag.appliedBehavior, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sendingChat && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--nx-muted)] px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Simulando resposta no pipeline real...</span>
            </div>
          )}
        </div>

        {/* Erro de Chat */}
        {chatError && (
          <div className="mx-4 mt-2 p-2.5 rounded-xl border border-rose-300/70 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-500/10 text-[11px] text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{chatError}</span>
          </div>
        )}

        {/* Input de Envio */}
        <form
          onSubmit={handleSendTestMessage}
          className="p-3 border-t border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-end gap-2"
        >
          <textarea
            rows={2}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendTestMessage();
              }
            }}
            placeholder="Digite uma mensagem simulada do cliente..."
            data-testid="test-chat-input"
            className="flex-1 px-3 py-2 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
          />
          <button
            type="submit"
            disabled={sendingChat || !chatInput.trim()}
            data-testid="test-chat-send-btn"
            className="h-10 px-3.5 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all disabled:opacity-50 shrink-0"
          >
            {sendingChat ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Enviar</span>
          </button>
        </form>
      </div>
    </div>
  );
};

export default AdminAiBehaviorTab;
