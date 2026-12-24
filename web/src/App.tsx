import React, { Suspense, lazy, useEffect, useState, Component, ErrorInfo, ReactNode } from 'react';
import { LandingPage } from './pages/LandingPage';
import { ThemeProvider } from './components/ThemeProvider';
import { LanguageProvider } from './components/LanguageProvider';
import { AppBootSkeleton } from './components/Skeleton';
import { NeoTooltipLayer } from './components/NeoTooltipLayer';
import { ConfirmDialogProvider } from './components/ConfirmDialogProvider';
import { useCardSpotlight } from './hooks/useCardSpotlight';
import { apiFetch, getToken, setToken } from './lib/api';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PublicLinkHubPage = lazy(() => import('./pages/PublicLinkHubPage').then((m) => ({ default: m.PublicLinkHubPage })));
const QuotePortalPage = lazy(() => import('./pages/QuotePortalPage').then((m) => ({ default: m.QuotePortalPage })));
const ServiceInquiryTab = lazy(() => import('./components/landing/ServiceInquiryTab').then((m) => ({ default: m.ServiceInquiryTab })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ServicesIndexPage = lazy(() => import('./pages/ServicesIndexPage').then((m) => ({ default: m.ServicesIndexPage })));
const ServiceDetailPage = lazy(() => import('./pages/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage })));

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

type PublicViewState =
  | { view: 'landing' }
  | { view: 'about' }
  | { view: 'services' }
  | { view: 'service-detail'; slug: string };

function detectPublicRouteFromPath(pathname: string): PublicViewState | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { view: 'landing' };
  if (clean === '/sobre') return { view: 'about' };
  if (clean === '/servicos') return { view: 'services' };
  const svcMatch = clean.match(/^\/servicos\/([a-z0-9-]+)$/i);
  if (svcMatch) return { view: 'service-detail', slug: svcMatch[1].toLowerCase() };
  return null;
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

type AppView = 'landing' | 'about' | 'services' | 'service-detail' | 'login' | 'register' | 'inquiry' | 'dashboard';

export function App() {
  useCardSpotlight();
  const publicLinkSlug = detectPublicLinkHubSlug();
  const quotePortalSlug = !publicLinkSlug ? detectQuotePortalSlug() : null;
  const customDomainMode = !publicLinkSlug && !quotePortalSlug && isCustomDomainHost();

  const initialPublicRoute =
    typeof window !== 'undefined' && !publicLinkSlug && !quotePortalSlug && !customDomainMode
      ? detectPublicRouteFromPath(window.location.pathname)
      : null;

  const [view, setView] = useState<AppView>(initialPublicRoute?.view || 'landing');
  const [serviceSlug, setServiceSlug] = useState<string>(
    initialPublicRoute && initialPublicRoute.view === 'service-detail' ? initialPublicRoute.slug : ''
  );
  const [prefillEmail, setPrefillEmail] = useState<string>('');
  const [user, setUser] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);

  // Visitantes deslogados em páginas públicas renderizam IMEDIATAMENTE (Core Web Vitals: FCP/LCP)
  const hasSavedToken = typeof window !== 'undefined' && Boolean(getToken());
  const [initializing, setInitializing] = useState(
    !publicLinkSlug && !quotePortalSlug && !customDomainMode && hasSavedToken
  );

  // Mantém maximum-scale=1.0 APENAS em login, solicitar projeto e dashboard (não nas páginas públicas)
  useEffect(() => {
    const viewportMeta = document.head.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!viewportMeta) return;
    const isAppView = view === 'login' || view === 'inquiry' || view === 'register' || view === 'dashboard';
    const nextContent = isAppView
      ? 'width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover'
      : 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    if (viewportMeta.getAttribute('content') !== nextContent) {
      viewportMeta.setAttribute('content', nextContent);
    }
  }, [view]);

  function navigatePublic(rawPath: string) {
    if (typeof window === 'undefined') return;
    const [pathPart, hashPart] = rawPath.split('#');
    const cleanPath = pathPart || '/';
    const matched = detectPublicRouteFromPath(cleanPath);

    window.history.pushState({}, '', rawPath);
    if (matched) {
      setView(matched.view);
      if (matched.view === 'service-detail') {
        setServiceSlug(matched.slug);
      }
    } else {
      setView('landing');
    }

    if (hashPart) {
      setTimeout(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }

  useEffect(() => {
    const onPopState = () => {
      const matched = detectPublicRouteFromPath(window.location.pathname);
      if (matched) {
        setView(matched.view);
        if (matched.view === 'service-detail') {
          setServiceSlug(matched.slug);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  async function restoreSession() {
    if (publicLinkSlug || quotePortalSlug || customDomainMode) {
      setInitializing(false);
      return;
    }
    const forceLanding =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('landing') === '1';
    const isDedicatedSeoPage =
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/sobre') ||
        window.location.pathname.startsWith('/servicos'));
    const token = getToken();
    if (!token) {
      setInitializing(false);
      return;
    }
    try {
      const res = await apiFetch('/api/auth/me', { timeoutMs: 4000 });
      setUser(res.user);
      setTenants(res.tenants || []);
      if (!forceLanding && !isDedicatedSeoPage) {
        setView('dashboard');
      }
    } catch {
      setToken(null);
    } finally {
      setInitializing(false);
    }
  }

  useEffect(() => {
    if (hasSavedToken) {
      restoreSession();
    }
  }, []);

  if (publicLinkSlug || customDomainMode) {
    return (
      <AppErrorBoundary>
        <Suspense fallback={<AppBootSkeleton />}>
          <PublicLinkHubPage slug={publicLinkSlug || undefined} />
        </Suspense>
      </AppErrorBoundary>
    );
  }

  const isQuoteOnlyUser =
    Boolean(user) &&
    !user?.isSuperAdmin &&
    tenants.length > 0 &&
    tenants.every((t: any) => t.memberRole === 'QUOTE_ONLY');

  const resolvedQuotePortalSlug =
    quotePortalSlug || (view === 'dashboard' && isQuoteOnlyUser ? tenants[0]?.slug : null);

  return (
    <LanguageProvider>
      <ThemeProvider>
        <ConfirmDialogProvider>
          <NeoTooltipLayer />
          <AppErrorBoundary>
            <Suspense fallback={<AppBootSkeleton />}>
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
                    navigatePublic('/');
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
                    navigatePublic('/');
                  }}
                  onRefreshSession={restoreSession}
                />
              ) : view === 'inquiry' || view === 'register' ? (
                <ServiceInquiryTab onBackToLanding={() => navigatePublic('/')} />
              ) : view === 'login' ? (
                <AuthPage
                  initialMode="login"
                  prefillEmail={prefillEmail}
                  onSuccess={(authData) => {
                    setUser(authData.user);
                    setTenants(authData.tenants || []);
                    setView('dashboard');
                  }}
                  onBackToLanding={() => navigatePublic('/')}
                />
              ) : view === 'about' ? (
                <AboutPage
                  onNavigate={navigatePublic}
                  onGoToLogin={(email) => {
                    setPrefillEmail(email || '');
                    setView('login');
                  }}
                  onGoToInquiry={() => {
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                    setView('inquiry');
                  }}
                />
              ) : view === 'services' ? (
                <ServicesIndexPage
                  onNavigate={navigatePublic}
                  onGoToLogin={(email) => {
                    setPrefillEmail(email || '');
                    setView('login');
                  }}
                  onGoToInquiry={() => {
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                    setView('inquiry');
                  }}
                />
              ) : view === 'service-detail' ? (
                <ServiceDetailPage
                  slug={serviceSlug}
                  onNavigate={navigatePublic}
                  onGoToLogin={(email) => {
                    setPrefillEmail(email || '');
                    setView('login');
                  }}
                  onGoToInquiry={() => {
                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                    setView('inquiry');
                  }}
                />
              ) : (
                <LandingPage
                  onNavigate={navigatePublic}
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
            </Suspense>
          </AppErrorBoundary>
        </ConfirmDialogProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}
