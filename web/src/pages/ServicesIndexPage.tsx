import React, { useMemo } from 'react';
import { ArrowUpRight, Clock } from 'lucide-react';
import { PublicPageShell } from '../components/landing/PublicPageShell';
import {
  buildBreadcrumbJsonLd,
  buildOfferCatalogJsonLd,
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  getCanonicalBaseUrl,
  SEO_CATALOG
} from '../lib/seoCatalog';
import { usePageSeo } from '../lib/usePageSeo';

interface ServicesIndexPageProps {
  onNavigate: (path: string) => void;
  onGoToLogin: (prefillEmail?: string) => void;
  onGoToInquiry: () => void;
}

export const ServicesIndexPage: React.FC<ServicesIndexPageProps> = ({
  onNavigate,
  onGoToLogin,
  onGoToInquiry
}) => {
  const jsonLd = useMemo(() => {
    const siteUrl = getCanonicalBaseUrl();
    return [
      buildOrganizationJsonLd(siteUrl),
      buildWebSiteJsonLd(siteUrl),
      buildOfferCatalogJsonLd(siteUrl),
      buildBreadcrumbJsonLd(siteUrl, [
        { name: 'Início', path: '/' },
        { name: 'Serviços', path: '/servicos' }
      ])
    ];
  }, []);

  usePageSeo({
    title: SEO_CATALOG.pages.services.title,
    description: SEO_CATALOG.pages.services.description,
    path: '/servicos',
    ogImage: SEO_CATALOG.pages.services.ogImage,
    ogImageAlt: SEO_CATALOG.pages.services.ogImageAlt,
    jsonLd
  });

  const handleLink = (path: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  return (
    <PublicPageShell
      breadcrumbs={[
        { label: 'Início', href: '/' },
        { label: 'Serviços' }
      ]}
      onNavigate={onNavigate}
      onGoToLogin={onGoToLogin}
      onGoToInquiry={onGoToInquiry}
    >
      <section className="max-w-3xl space-y-4 pb-12 border-b border-[var(--nx-border)]">
        <span className="inline-flex items-center px-3 py-1 rounded-full nx-volt-badge text-xs font-bold">
          Portfólio NEO
        </span>
        <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.12]">
          Serviços de IA, Web e Software Sob Medida
        </h1>
        <p className="text-base text-[var(--nx-muted)] leading-relaxed">
          A NEO oferece seis soluções independentes ou integradas: IA para WhatsApp, Instagram e E-mail, landing pages rápidas, agregador de links personalizado e software web sob medida.
        </p>
      </section>

      <section className="py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {SEO_CATALOG.services.map((svc) => (
          <article
            key={svc.slug}
            className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden flex flex-col justify-between"
          >
            <div>
              <a href={svc.path} onClick={handleLink(svc.path)} className="block bg-[var(--nx-bg)] border-b border-[var(--nx-border)]">
                <img
                  src={svc.screenImage}
                  alt={svc.screenAlt}
                  width={900}
                  height={600}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-44 object-cover"
                />
              </a>
              <div className="p-5 space-y-2.5">
                <span className="text-[11px] font-semibold text-[var(--nx-volt-ink)]">{svc.category}</span>
                <h2 className="text-lg font-bold text-[var(--nx-text)] leading-snug">
                  <a href={svc.path} onClick={handleLink(svc.path)} className="hover:underline">
                    {svc.name}
                  </a>
                </h2>
                <p className="text-xs sm:text-sm text-[var(--nx-muted)] leading-relaxed">
                  {svc.directAnswer}
                </p>
              </div>
            </div>

            <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--nx-subtle)]">
                <Clock className="w-3.5 h-3.5" />
                <span>{svc.timeline.summary}</span>
              </span>
              <a
                href={svc.path}
                onClick={handleLink(svc.path)}
                className="text-xs font-bold text-[var(--nx-text)] hover:text-[var(--nx-volt-ink)] inline-flex items-center gap-1 shrink-0"
              >
                <span>Ver detalhes</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </article>
        ))}
      </section>

      <section className="rounded-2xl bg-[#0A0A0B] text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="text-xl sm:text-2xl font-bold">Não sabe qual frente começar primeiro?</h2>
          <p className="text-sm text-zinc-300 leading-relaxed">
            Conte seu cenário em 2 passos que indicamos o menor caminho para gerar resultados rápidos com investimento claro.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button type="button" onClick={onGoToInquiry} className="nx-btn-primary h-11 px-5 text-xs inline-flex items-center gap-1.5">
            <span>Projetos sob medida</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
          <a
            href="/sobre"
            onClick={handleLink('/sobre')}
            className="h-11 px-5 rounded-full border border-white/20 text-xs font-semibold text-white hover:bg-white/10 inline-flex items-center"
          >
            Sobre a NEO
          </a>
        </div>
      </section>
    </PublicPageShell>
  );
};

export default ServicesIndexPage;
