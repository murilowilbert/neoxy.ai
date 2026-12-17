import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  CheckCheck,
  Plus,
  Trash2,
  X,
  Megaphone,
  AlertTriangle,
  Wrench,
  Lightbulb,
  ArrowUpRight,
  Send
} from 'lucide-react';
import { motion, type PanInfo } from 'motion/react';
import { apiFetch } from '../lib/api';

export interface SystemNotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'NEWS' | 'ALERT' | 'MAINTENANCE' | 'TIP' | string;
  targetTenantId: string | null;
  targetTenantName: string;
  targetTenantSlug: string | null;
  linkTab: string | null;
  createdByName: string;
  createdAt: string;
  read: boolean;
}

interface NotificationsPopoverProps {
  isSuperAdmin: boolean;
  selectedTenantSlug?: string;
  tenants: Array<{ id: string; slug: string; name: string }>;
  onNavigateTab: (tab: string) => void;
  onToast?: (msg: string) => void;
  className?: string;
  variant?: 'default' | 'ghost';
}

const CATEGORY_META: Record<
  string,
  { label: string; icon: React.FC<{ className?: string }>; badgeClass: string }
> = {
  NEWS: {
    label: 'Novidade',
    icon: Megaphone,
    badgeClass:
      'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)]'
  },
  ALERT: {
    label: 'Alerta',
    icon: AlertTriangle,
    badgeClass: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
  },
  MAINTENANCE: {
    label: 'Manutenção',
    icon: Wrench,
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
  },
  TIP: {
    label: 'Dica',
    icon: Lightbulb,
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
  }
};

const LINK_TAB_OPTIONS = [
  { value: '', label: 'Sem atalho de página' },
  { value: 'overview', label: 'Resumo' },
  { value: 'inbox', label: 'Conversas' },
  { value: 'whatsapp_sync', label: 'Sincronização WhatsApp' },
  { value: 'ai_settings', label: 'Ajustes da IA' },
  { value: 'promotions', label: 'Promoções & Ofertas' },
  { value: 'catalog', label: 'Produtos & Estoque' },
  { value: 'services', label: 'Grade de Serviços' },
  { value: 'profile_hours', label: 'Dados Comerciais' },
  { value: 'settings', label: 'Módulos' }
];

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `há ${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `há ${diffDay}d`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  isSuperAdmin,
  selectedTenantSlug,
  tenants,
  onNavigateTab,
  onToast,
  className = '',
  variant = 'default'
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SystemNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [composing, setComposing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<'NEWS' | 'ALERT' | 'MAINTENANCE' | 'TIP'>('NEWS');
  const [targetTenantSlug, setTargetTenantSlug] = useState<string>('ALL');
  const [linkTab, setLinkTab] = useState<string>('');

  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  async function fetchNotifications() {
    setLoading(true);
    try {
      const qs = selectedTenantSlug ? `?tenantSlug=${encodeURIComponent(selectedTenantSlug)}` : '';
      const res = await apiFetch(`/api/notifications${qs}`);
      if (res.success) {
        setItems(Array.isArray(res.notifications) ? res.notifications : []);
        setUnreadCount(Number(res.unreadCount || 0));
      }
    } catch {
      // Silencioso para não poluir UI em background
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    const onRealtimeNotif = () => {
      fetchNotifications();
    };
    window.addEventListener('neo:notifications-updated', onRealtimeNotif);
    return () => {
      clearInterval(interval);
      window.removeEventListener('neo:notifications-updated', onRealtimeNotif);
    };
  }, [selectedTenantSlug]);

  const updatePosition = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = Math.min(380, window.innerWidth - 24);
    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = window.innerWidth - popW - 12;
    }
    left = Math.max(12, left);
    const maxTop = Math.max(16, window.innerHeight - 440);
    const top = Math.min(maxTop, rect.bottom + 8);
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, composing]);

  useEffect(() => {
    if (!open) return undefined;
    fetchNotifications();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onResizeOrScroll = () => updatePosition();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open]);

  async function handleMarkRead(item: SystemNotificationItem) {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      apiFetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }).catch(
        () => {}
      );
    }
    if (item.linkTab) {
      onNavigateTab(item.linkTab);
      setOpen(false);
    }
  }

  async function handleMarkAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await apiFetch('/api/notifications/read-all', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: selectedTenantSlug || null })
      });
    } catch {
      fetchNotifications();
    }
  }

  async function handleCreateNotification(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 3 || message.trim().length < 3) {
      setFormError('Preencha título e mensagem (mínimo 3 caracteres).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/admin/notifications', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          category,
          targetTenantSlug,
          linkTab: linkTab || null
        })
      });
      if (res.notification) {
        setItems((prev) => [res.notification, ...prev]);
        setUnreadCount((c) => c + 1);
      }
      setTitle('');
      setMessage('');
      setCategory('NEWS');
      setTargetTenantSlug('ALL');
      setLinkTab('');
      setComposing(false);
      onToast?.('Notificação publicada para os clientes!');
    } catch (err: any) {
      setFormError(err.message || 'Erro ao publicar notificação.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteNotification(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    const target = items.find((n) => n.id === id);
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (target && !target.read) {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await apiFetch(`/api/admin/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onToast?.('Notificação removida.');
    } catch {
      fetchNotifications();
    }
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid="sidebar-notifications-btn"
        onClick={() => setOpen((o) => !o)}
        className={`relative ${
          variant === 'ghost'
            ? `h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors flex items-center justify-center shrink-0 ${
                open ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]' : ''
              }`
            : `h-9 w-9 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)]/80 text-[var(--nx-text)] hover:border-[var(--nx-volt)] hover:shadow-[0_0_0_3px_var(--nx-primary-ring)] transition-all flex items-center justify-center shrink-0 ${
                open ? 'border-[var(--nx-volt)] shadow-[0_0_0_3px_var(--nx-primary-ring)]' : ''
              }`
        } ${className}`}
        aria-label={unreadCount > 0 ? `Notificações (${unreadCount} não lidas)` : 'Notificações'}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={unreadCount > 0 ? `Notificações (${unreadCount} não lidas)` : 'Notificações'}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            data-testid="notifications-unread-dot"
            className={`nx-notif-dot absolute rounded-full bg-rose-500 ${
              variant === 'ghost' ? 'top-1.5 right-1.5 w-2 h-2' : 'top-1 right-1 w-2.5 h-2.5'
            }`}
          />
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[9995] flex flex-col justify-end"
              data-testid="notifications-mobile-overlay"
            >
              <div
                onClick={() => setOpen(false)}
                className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
              />
              <motion.div
                ref={popRef}
                role="dialog"
                aria-modal="true"
                aria-label="Central de Notificações"
                data-testid="notifications-popover"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.08, bottom: 0.4 }}
                onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
                  if (info.offset.y > 80 || info.velocity.y > 320) setOpen(false);
                }}
                className="relative z-10 w-full max-h-[85svh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
              >
                {/* Alça de arrasto + Cabeçalho nativo mobile */}
                <div className="pt-3 pb-3 px-4 border-b border-[var(--nx-border)] shrink-0">
                  <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Bell className="w-4 h-4 text-[var(--nx-text)] shrink-0" />
                      <span className="text-base font-bold text-[var(--nx-text)] truncate">
                        Notificações
                      </span>
                      {unreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500 text-white tabular-data">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {unreadCount > 0 && !composing && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium bg-[var(--nx-surface-alt)] text-[var(--nx-text)]"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>Ler todas</span>
                        </button>
                      )}
                      {isSuperAdmin && (
                        <button
                          type="button"
                          data-testid="btn-new-notification"
                          onClick={() => {
                            setComposing((c) => !c);
                            setFormError(null);
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold ${
                            composing
                              ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                              : 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                          }`}
                        >
                          {composing ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{composing ? 'Cancelar' : 'Nova'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        aria-label="Fechar notificações"
                        className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Formulário Super Admin Mobile */}
                {isSuperAdmin && composing && (
                  <form
                    onSubmit={handleCreateNotification}
                    data-testid="admin-notification-form"
                    className="p-4 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/70 space-y-3 shrink-0"
                  >
                    {formError && (
                      <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
                        {formError}
                      </div>
                    )}
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={120}
                      placeholder="Título da notificação"
                      className="w-full px-3.5 py-2.5 rounded-xl text-[15px] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
                    />
                    <textarea
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      rows={3}
                      maxLength={1000}
                      placeholder="Descreva a novidade ou alerta..."
                      className="w-full px-3.5 py-2.5 rounded-xl text-[15px] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)] resize-none"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as any)}
                        className="px-3 py-2.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)]"
                      >
                        <option value="NEWS">Novidade</option>
                        <option value="ALERT">Alerta</option>
                        <option value="TIP">Dica</option>
                        <option value="MAINTENANCE">Manutenção</option>
                      </select>
                      <select
                        value={targetTenantSlug}
                        onChange={(e) => setTargetTenantSlug(e.target.value)}
                        className="px-3 py-2.5 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)]"
                      >
                        <option value="ALL">Todos</option>
                        {tenants.map((t) => (
                          <option key={t.slug} value={t.slug}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="nx-btn-primary w-full py-3 text-sm"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Publicando...' : 'Enviar notificação'}</span>
                    </button>
                  </form>
                )}

                {/* Lista de Notificações Touch-First */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {loading && items.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[var(--nx-muted)]">
                      Carregando notificações...
                    </div>
                  ) : items.length === 0 ? (
                    <div className="py-12 text-center space-y-2.5">
                      <div className="w-12 h-12 rounded-2xl bg-[var(--nx-surface-alt)] mx-auto flex items-center justify-center text-[var(--nx-subtle)]">
                        <Bell className="w-5 h-5" />
                      </div>
                      <div className="text-sm font-semibold text-[var(--nx-text)]">
                        Nenhuma notificação por enquanto
                      </div>
                      <p className="text-xs text-[var(--nx-muted)] max-w-xs mx-auto">
                        Novidades, alertas e atualizações da plataforma aparecerão aqui.
                      </p>
                    </div>
                  ) : (
                    items.map((item) => {
                      const meta = CATEGORY_META[item.category] || CATEGORY_META.NEWS;
                      const CatIcon = meta.icon;
                      return (
                        <div
                          key={item.id}
                          onClick={() => handleMarkRead(item)}
                          className={`rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                            item.read
                              ? 'bg-[var(--nx-bg)]/60 border-[var(--nx-border)] opacity-85'
                              : 'bg-[var(--nx-volt-surface)]/35 border-[var(--nx-volt-border)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!item.read && (
                                <span className="nx-notif-dot w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${meta.badgeClass}`}
                              >
                                <CatIcon className="w-3 h-3" />
                                {meta.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[11px] text-[var(--nx-subtle)] tabular-data">
                                {formatRelativeTime(item.createdAt)}
                              </span>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteNotification(e, item.id)}
                                  className="p-1.5 rounded-lg text-[var(--nx-subtle)] hover:text-rose-500"
                                  aria-label="Excluir notificação"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-2 text-[13.5px] font-semibold text-[var(--nx-text)] leading-snug">
                            {item.title}
                          </div>
                          <p className="mt-1 text-xs text-[var(--nx-muted)] leading-relaxed whitespace-pre-line">
                            {item.message}
                          </p>
                          {item.linkTab && (
                            <div className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--nx-text)]">
                              <span>Abrir seção</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </div>
          ) : (
            <div
              ref={popRef}
              role="dialog"
              aria-label="Central de Notificações"
              data-testid="notifications-popover"
              className="nx-lang-popover fixed z-[9995] w-[380px] max-w-[calc(100vw-24px)] overflow-hidden"
              style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
            >
            {/* Cabeçalho */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--nx-border)]">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[var(--nx-text)] shrink-0" />
                <span className="text-[13px] font-semibold text-[var(--nx-text)] truncate">
                  Notificações
                </span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white tabular-data">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && !composing && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                    title="Marcar todas como lidas"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Ler todas</span>
                  </button>
                )}
                {isSuperAdmin && (
                  <button
                    type="button"
                    data-testid="btn-new-notification"
                    onClick={() => {
                      setComposing((c) => !c);
                      setFormError(null);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                      composing
                        ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                        : 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:opacity-90'
                    }`}
                  >
                    {composing ? (
                      <>
                        <X className="w-3 h-3" />
                        <span>Fechar</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" />
                        <span>Nova</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Formulário de Criação (Apenas Super Admin) */}
            {isSuperAdmin && composing && (
              <form
                onSubmit={handleCreateNotification}
                data-testid="admin-notification-form"
                className="p-3.5 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/70 space-y-2.5"
              >
                <div className="text-[11px] font-semibold text-[var(--nx-muted)] uppercase tracking-wide">
                  Publicar aviso ou novidade
                </div>

                {formError && (
                  <div className="text-[11px] text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-1.5">
                    {formError}
                  </div>
                )}

                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Título curto (ex: Nova integração disponível)"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
                />

                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="Descreva a novidade, alerta ou instrução para os clientes..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)] resize-none"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-xl text-[11.5px] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                  >
                    <option value="NEWS">Novidade</option>
                    <option value="ALERT">Alerta</option>
                    <option value="TIP">Dica</option>
                    <option value="MAINTENANCE">Manutenção</option>
                  </select>

                  <select
                    value={targetTenantSlug}
                    onChange={(e) => setTargetTenantSlug(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl text-[11.5px] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                  >
                    <option value="ALL">Todos os clientes</option>
                    {tenants.map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={linkTab}
                  onChange={(e) => setLinkTab(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl text-[11.5px] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                >
                  {LINK_TAB_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Publicando...' : 'Enviar notificação'}</span>
                </button>
              </form>
            )}

            {/* Lista de Notificações */}
            <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--nx-border)]">
              {loading && items.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--nx-muted)]">
                  Carregando notificações...
                </div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-[var(--nx-surface-alt)] mx-auto flex items-center justify-center text-[var(--nx-subtle)]">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-semibold text-[var(--nx-text)]">
                    Nenhuma notificação por enquanto
                  </div>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Novidades, alertas e atualizações da plataforma aparecerão aqui.
                  </p>
                </div>
              ) : (
                items.map((item) => {
                  const meta = CATEGORY_META[item.category] || CATEGORY_META.NEWS;
                  const CatIcon = meta.icon;
                  return (
                    <div
                      key={item.id}
                      onClick={() => handleMarkRead(item)}
                      className={`group relative px-4 py-3 transition-colors cursor-pointer ${
                        item.read
                          ? 'hover:bg-[var(--nx-surface-alt)]/60 opacity-85'
                          : 'bg-[var(--nx-volt-surface)]/30 hover:bg-[var(--nx-volt-surface)]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!item.read && (
                            <span
                              className="nx-notif-dot w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"
                              title="Não lida"
                            />
                          )}
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            <CatIcon className="w-2.5 h-2.5" />
                            {meta.label}
                          </span>
                          {isSuperAdmin && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] truncate max-w-[130px]">
                              {item.targetTenantName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[10px] text-[var(--nx-subtle)] tabular-data">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={(e) => handleDeleteNotification(e, item.id)}
                              className="p-1 rounded-md text-[var(--nx-subtle)] hover:text-rose-500 hover:bg-rose-500/10 opacity-70 group-hover:opacity-100 transition-all"
                              title="Excluir notificação"
                              aria-label="Excluir notificação"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-1.5 text-[12.5px] font-semibold text-[var(--nx-text)] leading-snug">
                        {item.title}
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-[var(--nx-muted)] leading-relaxed whitespace-pre-line">
                        {item.message}
                      </p>

                      {item.linkTab && (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--nx-text)] group-hover:underline">
                          <span>Ir para a seção</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
          ),
          document.body
        )}
    </>
  );
};

export default NotificationsPopover;
