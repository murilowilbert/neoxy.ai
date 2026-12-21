import React, { useState, useEffect, Component, ErrorInfo, ReactNode } from 'react';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { PublicLinkHubPage } from './pages/PublicLinkHubPage';
import { QuotePortalPage } from './pages/QuotePortalPage';
import { ServiceInquiryTab } from './components/landing/ServiceInquiryTab';
import { ThemeProvider } from './components/ThemeProvider';
import { LanguageProvider } from './components/LanguageProvider';
import { AppBootSkeleton } from './components/Skeleton';
import { NeoTooltipLayer } from './components/NeoTooltipLayer';
import { ConfirmDialogProvider } from './components/ConfirmDialogProvider';
import { useCardSpotlight } from './hooks/useCardSpotlight';
import { apiFetch, getToken, setToken } from './lib/api';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'Erro inesperado na interface.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Neoxy UI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-xl p-6 space-y-4 shadow-sm">
            <h1 className="text-base font-bold text-[var(--nx-error)]">
              Ocorreu um erro ao renderizar a tela
            </h1>
            <p className="text-xs text-[var(--nx-muted)] break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                setToken(null);
                window.location.reload();
              }}
              className="nx-btn-primary w-full py-2.5 text-xs"
            >
              Limpar sessão e recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function detectPublicLinkHubSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '');
  const matchNeo = path.match(/^\/neo\/([a-z0-9-]+)\/links$/i);
  if (matchNeo) return matchNeo[1].toLowerCase();
  const matchShort = path.match(/^\/([a-z0-9-]+)\/links$/i);
  if (matchShort) return matchShort[1].toLowerCase();
  return null;
}

function detectQuotePortalSlug(): string | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '');
  const matchNeo = path.match(/^\/neo\/([a-z0-9-]+)\/orcamento$/i);
  if (matchNeo) return matchNeo[1].toLowerCase();
  const matchDirect = path.match(/^\/orcamento\/([a-z0-9-]+)$/i);
  if (matchDirect) return matchDirect[1].toLowerCase();
  return null;
}

function isCustomDomainHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'useneo.tech' ||
    host === 'www.useneo.tech' ||
    host.endsWith('.useneo.tech') ||
    host === 'neoxy.ai' ||
    host === 'www.neoxy.ai' ||
    host.endsWith('.neoxy.ai') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.railway.app') ||
    host.endsWith('.onrender.com')
  ) {
    return false;
  }
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === '' || path === '/';
}

export function App() {
  useCardSpotlight();
  const publicLinkSlug = detectPublicLinkHubSlug();
  const quotePortalSlug = !publicLinkSlug ? detectQuotePortalSlug() : null;
  const customDomainMode = !publicLinkSlug && !quotePortalSlug && isCustomDomainHost();
  const [view, setView] = useState<'landing' | 'login' | 'register' | 'inquiry' | 'dashboard'>('landing');
  const [prefillEmail, setPrefillEmail] = useState<string>('');
  const [user, setUser] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [initializing, setInitializing] = useState(!publicLinkSlug && !quotePortalSlug && !customDomainMode);

  async function restoreSession() {
    if (publicLinkSlug || quotePortalSlug || customDomainMode) {
      setInitializing(false);
      return;
    }
    const forceLanding =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('landing') === '1';
    const token = getToken();
    if (!token) {
      setInitializing(false);
      return;
    }
    try {
      const res = await apiFetch('/api/auth/me', { timeoutMs: 4000 });
      setUser(res.user);
      setTenants(res.tenants || []);
      if (!forceLanding) {
        setView('dashboard');
      }
    } catch {
      setToken(null);
    } finally {
      setInitializing(false);
    }
  }

  useEffect(() => {
    restoreSession();
  }, []);

  if (publicLinkSlug || customDomainMode) {
    return (
      <AppErrorBoundary>
        <PublicLinkHubPage slug={publicLinkSlug || undefined} />
      </AppErrorBoundary>
    );
  }

  const isQuoteOnlyUser =
    Boolean(user) &&
    !user?.isSuperAdmin &&
    tenants.length > 0 &&
    tenants.every((t: any) => t.memberRole === 'QUOTE_ONLY');

  const resolvedQuotePortalSlug = quotePortalSlug || (view === 'dashboard' && isQuoteOnlyUser ? tenants[0]?.slug : null);

  return (
    <LanguageProvider>
      <ThemeProvider>
        <ConfirmDialogProvider>
          <NeoTooltipLayer />
          <AppErrorBoundary>
          {resolvedQuotePortalSlug ? (
            <QuotePortalPage
              slug={resolvedQuotePortalSlug}
              user={user}
              onAuthSuccess={(authData) => {
                setUser(authData.user);
                setTenants(authData.tenants || []);
              }}
              onLogout={() => {
                setUser(null);
                setTenants([]);
                setView('landing');
              }}
              onGoToDashboard={() => {
                window.history.pushState({}, '', '/');
                setView('dashboard');
              }}
            />
          ) : initializing ? (
            <AppBootSkeleton />
          ) : view === 'dashboard' && user ? (
            <DashboardPage
              user={user}
              tenants={tenants}
              onLogout={() => {
                setUser(null);
                setTenants([]);
                setView('landing');
              }}
              onRefreshSession={restoreSession}
            />
          ) : view === 'inquiry' || view === 'register' ? (
            <ServiceInquiryTab onBackToLanding={() => setView('landing')} />
          ) : view === 'login' ? (
            <AuthPage
              initialMode="login"
              prefillEmail={prefillEmail}
              onSuccess={(authData) => {
                setUser(authData.user);
                setTenants(authData.tenants || []);
                setView('dashboard');
              }}
              onBackToLanding={() => setView('landing')}
            />
          ) : (
            <LandingPage
              onGoToLogin={(email) => {
                setPrefillEmail(email || '');
                setView('login');
              }}
              onGoToRegister={() => {
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                setView('inquiry');
              }}
              onGoToInquiry={() => {
                window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                setView('inquiry');
              }}
            />
          )}
          </AppErrorBoundary>
        </ConfirmDialogProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
