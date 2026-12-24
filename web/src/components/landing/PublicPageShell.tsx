import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import ThemeToggle from '../ThemeToggle';
import LanguageToggle from '../LanguageToggle';
import NeoxyLogo from '../NeoxyLogo';
import { useTheme } from '../ThemeProvider';
import CardNav, { type CardNavItem } from '../reactbits/CardNav';
import { NEO_BRAND, SEO_CATALOG } from '../../lib/seoCatalog';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PublicPageShellProps {
  breadcrumbs: BreadcrumbItem[];
  onNavigate: (path: string) => void;
  onGoToLogin: (prefillEmail?: string) => void;
  onGoToInquiry: () => void;
  children: React.ReactNode;
}

export const PublicPageShell: React.FC<PublicPageShellProps> = ({
  breadcrumbs,
  onNavigate,
  onGoToLogin,
  onGoToInquiry,
  children
}) => {
  const { theme } = useTheme();

  const handleInternalLink = (path: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  const navItems = useMemo<CardNavItem[]>(
    () => [
      {
        label: 'Soluções NEO',
        description: 'Landing pages, agregador de links, IA multicanal e software sob medida.',
        links: [
          { label: 'Início', href: '/', onClick: handleInternalLink('/') },
          { label: 'Todos os serviços', href: '/servicos', onClick: handleInternalLink('/servicos') },
          { label: 'Sobre a NEO', href: '/sobre', onClick: handleInternalLink('/sobre') },
          { label: 'Veja a IA conversando', href: '/#como-funciona', onClick: handleInternalLink('/#como-funciona') }
        ]
      },
      {
        label: 'Planos & Projetos',
        description: 'Assinatura de IA no WhatsApp ou projetos digitais feitos para sua marca.',
        links: [
          { label: 'Planos IA WhatsApp', href: '/#planos', onClick: handleInternalLink('/#planos') },
          { label: 'Projetos sob medida', onClick: onGoToInquiry },
          { label: 'Dúvidas frequentes', href: '/#duvidas', onClick: handleInternalLink('/#duvidas') }
        ]
      },
      {
        label: 'Painel & Demos',
        description: 'Explore o sistema NEO em funcionamento ou acesse sua conta.',
        links: [
          { label: 'Entrar no painel', onClick: () => onGoToLogin() },
          { label: 'Demo Serviços', onClick: () => onGoToLogin('contato@desentupidoraguri.com.br') },
          { label: 'Demo Comércio', onClick: () => onGoToLogin('contato@ferragensmarlene.com.br') }
        ]
      }
    ],
    [onGoToLogin, onGoToInquiry, onNavigate]
  );

  return (
    <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col transition-colors relative overflow-x-clip">
      <header className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 right-3 sm:top-4 sm:left-4 sm:right-4 z-50 pointer-events-none">
        <CardNav
          theme={theme}
          surface="glass"
          maxWidth={1120}
          cardHeight={156}
          speed={1.45}
          menuOpenText="Menu"
          menuCloseText="Fechar"
          logo={<NeoxyLogo variant="lockup" height={17} />}
          logoAlt="NEO"
          logoHref="/"
          items={navItems}
          cta={{
            label: 'Solicitar projeto',
            onClick: onGoToInquiry
          }}
          rightSlot={
            <>
              <LanguageToggle />
              <ThemeToggle />
              <button
                type="button"
                onClick={() => onGoToLogin()}
                className="inline-flex items-center px-3 sm:px-3.5 h-9 sm:h-10 rounded-full text-xs sm:text-[13.5px] font-semibold sm:font-medium bg-[var(--nx-surface-alt)]/90 sm:bg-transparent border border-[var(--nx-border-strong)] sm:border-transparent text-[var(--nx-text)] sm:text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]/70 transition-colors shrink-0"
              >
                Entrar
              </button>
            </>
          }
        />
      </header>

      <main className="flex-1 pt-24 sm:pt-28 pb-16 sm:pb-24">
        <div className="max-w-6xl mx-auto px-6">
          <nav aria-label="Breadcrumb" className="mb-6">
            <ol className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--nx-muted)]">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[var(--nx-subtle)]" aria-hidden="true" />}
                    {crumb.href && !isLast ? (
                      <a
                        href={crumb.href}
                        onClick={handleInternalLink(crumb.href)}
                        className="hover:text-[var(--nx-text)] transition-colors"
                      >
                        {crumb.label}
                      </a>
                    ) : (
                      <span className={isLast ? 'font-semibold text-[var(--nx-text)]' : undefined} aria-current={isLast ? 'page' : undefined}>
                        {crumb.label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          {children}
        </div>
      </main>

      <footer className="border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
        <div className="max-w-6xl mx-auto px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs text-[var(--nx-muted)]">
          <div className="space-y-3">
            <a href="/" onClick={handleInternalLink('/')} className="inline-flex items-center" aria-label="NEO Início">
              <NeoxyLogo variant="lockup" height={16} />
            </a>
            <p className="text-[var(--nx-subtle)] leading-relaxed">
              Soluções Digitais & IA. IA humanizada, landing pages, agregadores de links e software sob medida.
            </p>
            <div className="space-y-1 text-[12px] tabular-data">
              <div>
                <a href={`mailto:${NEO_BRAND.email}`} className="hover:text-[var(--nx-text)] transition-colors">
                  {NEO_BRAND.email}
                </a>
              </div>
              <div>
                <a
                  href={NEO_BRAND.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  WhatsApp: {NEO_BRAND.phoneDisplay}
                </a>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">Serviços</h2>
            <ul className="space-y-1.5">
              {SEO_CATALOG.services.map((svc) => (
                <li key={svc.slug}>
                  <a
                    href={svc.path}
                    onClick={handleInternalLink(svc.path)}
                    className="hover:text-[var(--nx-text)] transition-colors"
                  >
                    {svc.shortName}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">Empresa</h2>
            <ul className="space-y-1.5">
              <li>
                <a href="/sobre" onClick={handleInternalLink('/sobre')} className="hover:text-[var(--nx-text)] transition-colors">
                  Sobre a NEO
                </a>
              </li>
              <li>
                <a href="/servicos" onClick={handleInternalLink('/servicos')} className="hover:text-[var(--nx-text)] transition-colors">
                  Todos os serviços
                </a>
              </li>
              <li>
                <a href="/#planos" onClick={handleInternalLink('/#planos')} className="hover:text-[var(--nx-text)] transition-colors">
                  Planos IA WhatsApp
                </a>
              </li>
              <li>
                <a href="/#duvidas" onClick={handleInternalLink('/#duvidas')} className="hover:text-[var(--nx-text)] transition-colors">
                  Dúvidas frequentes
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">Acesso</h2>
            <ul className="space-y-1.5">
              <li>
                <button type="button" onClick={() => onGoToLogin()} className="hover:text-[var(--nx-text)] transition-colors">
                  Entrar no painel
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onGoToLogin('contato@desentupidoraguri.com.br')}
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  Demo Serviços
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onGoToLogin('contato@ferragensmarlene.com.br')}
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  Demo Comércio
                </button>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[var(--nx-border)] px-6 py-4 text-center text-[11px] text-[var(--nx-subtle)]">
          © 2026 {NEO_BRAND.name} ({NEO_BRAND.alternateName}) · {NEO_BRAND.siteUrl.replace(/^https?:\/\//, '')}
        </div>
      </footer>
    </div>
  );
};

export default PublicPageShell;
