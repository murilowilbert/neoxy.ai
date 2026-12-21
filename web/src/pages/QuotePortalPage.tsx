import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  Loader2,
  LogOut,
  Plus,
  QrCode,
  Send
} from 'lucide-react';
import { apiDownloadBlob, apiFetch, getToken, setToken } from '../lib/api';
import ThemeToggle from '../components/ThemeToggle';
import NeoxyLogo from '../components/NeoxyLogo';
import { SaleQuoteModal } from '../components/dashboard/sales/SaleQuoteModal';
import { PixQrCodeModal } from '../components/dashboard/sales/PixQrCodeModal';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  EquipmentItem,
  SalesQuoteConfig,
  SalesQuoteItem
} from '../components/dashboard/sales/types';
import { ClientItem } from '../components/dashboard/ClientsTab';
import { WhatsAppContactItem } from '../components/dashboard/WhatsAppContactsTab';
import { formatCurrencyFromNumberBrl } from '../components/NumberField';

interface QuotePortalPageProps {
  slug: string;
  user?: any;
  onAuthSuccess?: (authData: any) => void;
  onLogout?: () => void;
  onGoToDashboard?: () => void;
}

interface PublicPortalInfo {
  name: string;
  slug: string;
  hasLogo: boolean;
  logoUrl: string | null;
  businessProfileType?: string;
}

export const QuotePortalPage: React.FC<QuotePortalPageProps> = ({
  slug,
  user: externalUser,
  onAuthSuccess,
  onLogout,
  onGoToDashboard
}) => {
  const [portalInfo, setPortalInfo] = useState<PublicPortalInfo | null>(null);
  const [portalLoading, setPortalLoading] = useState(true);
  const [portalNotFound, setPortalNotFound] = useState(false);

  const [currentUser, setCurrentUser] = useState<any>(externalUser || null);
  const [authChecking, setAuthChecking] = useState(!externalUser && Boolean(getToken()));

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Tenant operational state
  const [tenantLoading, setTenantLoading] = useState(false);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [memberRole, setMemberRole] = useState<string>('QUOTE_ONLY');
  const [salesConfig, setSalesConfig] = useState<SalesQuoteConfig>(DEFAULT_SALES_QUOTE_CONFIG);
  const [services, setServices] = useState<Array<{ id: string; name: string; price?: number; active?: boolean }>>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [professionals, setProfessionals] = useState<Array<{ id: string; name: string; role?: string; active?: boolean }>>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [whatsappContacts, setWhatsappContacts] = useState<WhatsAppContactItem[]>([]);

  // Modal & post-save feedback state
  const [modalOpen, setModalOpen] = useState(false);
  const [lastSavedQuote, setLastSavedQuote] = useState<SalesQuoteItem | null>(null);
  const [pixOpen, setPixOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState<'pdf' | 'wa' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  useEffect(() => {
    setCurrentUser(externalUser || null);
  }, [externalUser]);

  // 1. Load public tenant branding
  useEffect(() => {
    let active = true;
    setPortalLoading(true);
    setPortalNotFound(false);
    apiFetch(`/api/public/tenants/${slug}/quote-portal`, { timeoutMs: 8000 })
      .then((res) => {
        if (!active) return;
        if (res?.tenant) {
          setPortalInfo(res.tenant);
        } else {
          setPortalNotFound(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setPortalNotFound(true);
      })
      .finally(() => {
        if (active) setPortalLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  // 2. Restore auth session if token exists and externalUser wasn't passed
  useEffect(() => {
    if (externalUser) {
      setAuthChecking(false);
      return;
    }
    const token = getToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    let active = true;
    setAuthChecking(true);
    apiFetch('/api/auth/me', { timeoutMs: 5000 })
      .then((res) => {
        if (!active) return;
        setCurrentUser(res.user);
        onAuthSuccess?.(res);
      })
      .catch(() => {
        if (!active) return;
        setToken(null);
        setCurrentUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [externalUser]);

  // 3. Load quote dependencies once authenticated
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    setTenantLoading(true);
    setAccessDenied(null);

    (async () => {
      try {
        const tenantRes = await apiFetch(`/api/tenants/${slug}`, { timeoutMs: 10000 });
        if (!active) return;
        const t = tenantRes?.tenant;
        setMemberRole(t?.memberRole || 'QUOTE_ONLY');
        if (t?.salesQuoteConfig) {
          setSalesConfig({ ...DEFAULT_SALES_QUOTE_CONFIG, ...t.salesQuoteConfig });
        }

        const [cfgRes, srvRes, eqRes, profRes, cliRes, waRes] = await Promise.allSettled([
          apiFetch(`/api/tenants/${slug}/sales/config`),
          apiFetch(`/api/tenants/${slug}/services`),
          apiFetch(`/api/tenants/${slug}/equipment`),
          apiFetch(`/api/tenants/${slug}/professionals`),
          apiFetch(`/api/tenants/${slug}/clients`),
          apiFetch(`/api/tenants/${slug}/contacts`)
        ]);

        if (!active) return;
        if (cfgRes.status === 'fulfilled' && cfgRes.value?.config) {
          setSalesConfig({ ...DEFAULT_SALES_QUOTE_CONFIG, ...cfgRes.value.config });
        }
        if (srvRes.status === 'fulfilled') setServices(srvRes.value?.services || []);
        if (eqRes.status === 'fulfilled') setEquipment(eqRes.value?.equipment || []);
        if (profRes.status === 'fulfilled') setProfessionals(profRes.value?.professionals || []);
        if (cliRes.status === 'fulfilled') setClients(cliRes.value?.clients || []);
        if (waRes.status === 'fulfilled') setWhatsappContacts(waRes.value?.contacts || []);

        setModalOpen(true);
      } catch (err: any) {
        if (!active) return;
        setAccessDenied(err?.message || 'Sua conta não possui permissão para acessar os orçamentos desta empresa.');
      } finally {
        if (active) setTenantLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [currentUser, slug]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password })
      });
      if (res?.token) {
        setToken(res.token);
      }
      setCurrentUser(res.user);
      onAuthSuccess?.(res);
    } catch (err: any) {
      setLoginError(err?.message || 'E-mail ou senha inválidos.');
    } finally {
      setLoginBusy(false);
    }
  }

  function handleSignOut() {
    setToken(null);
    setCurrentUser(null);
    setAccessDenied(null);
    setLastSavedQuote(null);
    setModalOpen(false);
    onLogout?.();
  }

  async function handleDownloadSavedPdf() {
    if (!lastSavedQuote) return;
    setActionBusy('pdf');
    try {
      const codeClean = String(lastSavedQuote.code || '0000').replace('#', '');
      const savedName = await apiDownloadBlob(
        `/api/tenants/${slug}/sales/${lastSavedQuote.id}/pdf`,
        { method: 'GET' },
        `Orcamento_${codeClean}.pdf`
      );
      notify(`PDF baixado: ${savedName}`);
    } catch (err: any) {
      notify(err?.message || 'Erro ao baixar PDF.');
    } finally {
      setActionBusy(null);
    }
  }

  async function handleSendSavedWhatsApp() {
    if (!lastSavedQuote?.customerPhone) return;
    setActionBusy('wa');
    try {
      await apiFetch(`/api/tenants/${slug}/sales/${lastSavedQuote.id}/send-whatsapp`, {
        method: 'POST',
        timeoutMs: 30000
      });
      notify(`Orçamento ${lastSavedQuote.code} enviado no WhatsApp!`);
    } catch (err: any) {
      notify(err?.message || 'Não foi possível enviar no WhatsApp agora.');
    } finally {
      setActionBusy(null);
    }
  }

  const companyName = portalInfo?.name || slug;

  if (portalLoading || authChecking) {
    return (
      <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--nx-text)]" />
          <p className="text-xs font-medium text-[var(--nx-muted)]">Carregando portal de orçamentos...</p>
        </div>
      </div>
    );
  }

  if (portalNotFound) {
    return (
      <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center p-6">
        <div className="max-w-md w-full nx-spotlight-card p-6 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold">Portal não encontrado</h1>
          <p className="text-xs text-[var(--nx-muted)]">
            Não encontramos nenhuma empresa ativa com o endereço informado. Verifique o link com seu administrador.
          </p>
          <a href="/" className="nx-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs">
            <ArrowLeft className="w-4 h-4" /> Ir para página inicial
          </a>
        </div>
      </div>
    );
  }

  // Unauthenticated -> Company-branded Employee Login
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-between p-4 sm:p-6">
        <div className="flex items-center justify-between max-w-md w-full mx-auto pt-2">
          <div className="flex items-center gap-2">
            <NeoxyLogo className="w-6 h-6" />
            <span className="text-xs font-bold tracking-tight text-[var(--nx-muted)]">NEO Orçamentos</span>
          </div>
          <ThemeToggle />
        </div>

        <div className="max-w-md w-full mx-auto my-auto py-6">
          <div className="nx-spotlight-card p-6 sm:p-8 space-y-6">
            <div className="flex flex-col items-center text-center space-y-3">
              {portalInfo?.hasLogo && portalInfo.logoUrl ? (
                <img
                  src={portalInfo.logoUrl}
                  alt={companyName}
                  className="w-16 h-16 rounded-2xl object-contain bg-white border border-[var(--nx-border)] p-1.5 shadow-xs"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center">
                  <FileText className="w-6 h-6 text-[var(--nx-text)]" />
                </div>
              )}
              <div>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border border-[var(--nx-border)] mb-2">
                  Acesso da Equipe
                </span>
                <h1 className="text-xl font-bold tracking-tight">{companyName}</h1>
                <p className="text-xs text-[var(--nx-muted)] mt-1">
                  Entre com sua conta de colaborador para criar novos orçamentos.
                </p>
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--nx-text)] block">E-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  data-testid="quote-portal-email"
                  className="nx-input w-full"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--nx-text)] block">Senha</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    data-testid="quote-portal-password"
                    className="nx-input w-full pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
                    aria-label="Mostrar ou ocultar senha"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginBusy}
                data-testid="quote-portal-login-btn"
                className="nx-btn-primary w-full h-11 text-xs font-bold flex items-center justify-center gap-2"
              >
                {loginBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loginBusy ? 'Entrando...' : 'Entrar e Criar Orçamento'}</span>
              </button>
            </form>
          </div>
        </div>

        <p className="text-center text-[11px] text-[var(--nx-subtle)] pb-2">
          Acesso restrito a orçamentos · Plataforma NEO
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--nx-border)] bg-[var(--nx-surface)]/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {portalInfo?.hasLogo && portalInfo.logoUrl ? (
              <img
                src={portalInfo.logoUrl}
                alt={companyName}
                className="w-8 h-8 rounded-lg object-contain bg-white border border-[var(--nx-border)] p-0.5 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-[var(--nx-text)]" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold truncate leading-tight">{companyName}</p>
              <p className="text-[11px] text-[var(--nx-muted)] truncate">Portal de Orçamentos</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-block text-xs font-medium text-[var(--nx-muted)]">
              {currentUser?.name || currentUser?.email}
            </span>
            {memberRole !== 'QUOTE_ONLY' && onGoToDashboard && (
              <button
                type="button"
                onClick={onGoToDashboard}
                className="px-3 h-8 rounded-lg border border-[var(--nx-border-strong)] text-xs font-semibold hover:bg-[var(--nx-surface-alt)] transition-colors"
              >
                Painel Completo
              </button>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={handleSignOut}
              data-testid="quote-portal-logout-btn"
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[var(--nx-border-strong)] text-xs font-semibold hover:bg-[var(--nx-surface-alt)] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-8 flex items-center justify-center">
        {tenantLoading ? (
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--nx-text)]" />
            <p className="text-xs text-[var(--nx-muted)]">Preparando formulário de orçamento...</p>
          </div>
        ) : accessDenied ? (
          <div className="nx-spotlight-card p-6 w-full text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-base font-bold">Acesso não autorizado</h2>
            <p className="text-xs text-[var(--nx-muted)]">{accessDenied}</p>
            <button type="button" onClick={handleSignOut} className="nx-btn-primary px-4 py-2 text-xs">
              Entrar com outra conta
            </button>
          </div>
        ) : lastSavedQuote ? (
          <div className="nx-spotlight-card p-6 sm:p-8 w-full space-y-5" data-testid="quote-portal-saved-card">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Orçamento Salvo
                </span>
                <h2 className="text-lg font-bold truncate">
                  {lastSavedQuote.code} · {lastSavedQuote.customerName}
                </h2>
                <p className="text-sm font-semibold text-[var(--nx-muted)] mt-0.5">
                  Valor total: {formatCurrencyFromNumberBrl(Number(lastSavedQuote.totalAmount) || 0)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={handleDownloadSavedPdf}
                className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {actionBusy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                <span>Baixar PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setPixOpen(true)}
                className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <QrCode className="w-4 h-4" />
                <span>QR Code PIX</span>
              </button>

              <button
                type="button"
                disabled={!lastSavedQuote.customerPhone || actionBusy !== null}
                onClick={handleSendSavedWhatsApp}
                className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {actionBusy === 'wa' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>WhatsApp</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[var(--nx-border)]">
              <button
                type="button"
                data-testid="quote-portal-new-btn"
                onClick={() => {
                  setLastSavedQuote(null);
                  setModalOpen(true);
                }}
                className="nx-btn-primary w-full h-11 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Novo Orçamento</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="nx-spotlight-card p-6 sm:p-8 w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6 text-[var(--nx-text)]" />
            </div>
            <div>
              <h2 className="text-base font-bold">Novo Orçamento · {companyName}</h2>
              <p className="text-xs text-[var(--nx-muted)] mt-1">
                Clique abaixo para iniciar o preenchimento de um novo orçamento.
              </p>
            </div>
            <button
              type="button"
              data-testid="quote-portal-open-modal-btn"
              onClick={() => setModalOpen(true)}
              className="nx-btn-primary px-6 h-11 text-xs font-bold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Criar Novo Orçamento</span>
            </button>
          </div>
        )}
      </main>

      <SaleQuoteModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        tenantSlug={slug}
        editingQuote={null}
        salesConfig={salesConfig}
        clients={clients}
        whatsappContacts={whatsappContacts}
        services={services}
        professionals={professionals}
        equipment={equipment}
        onSaved={async (saved) => {
          setLastSavedQuote(saved);
          setModalOpen(false);
        }}
        onNotify={notify}
      />

      {lastSavedQuote && (
        <PixQrCodeModal
          open={pixOpen}
          onClose={() => setPixOpen(false)}
          tenantSlug={slug}
          amount={Number(lastSavedQuote.totalAmount) || 0}
          code={lastSavedQuote.code}
          onNotify={notify}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-[10050] px-4 py-2.5 rounded-xl bg-[#0A0A0B] text-white dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
