import React, { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Minus, Plus } from 'lucide-react';
import { PublicPageShell } from '../components/landing/PublicPageShell';
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildOrganizationJsonLd,
  buildServiceJsonLd,
  buildWebSiteJsonLd,
  getCanonicalBaseUrl,
  getServiceBySlug,
  NEO_BRAND,
  SEO_CATALOG
} from '../lib/seoCatalog';
import { usePageSeo } from '../lib/usePageSeo';

interface ServiceDetailPageProps {
  slug: string;
  onNavigate: (path: string) => void;
  onGoToLogin: (prefillEmail?: string) => void;
  onGoToInquiry: () => void;
}

export const ServiceDetailPage: React.FC<ServiceDetailPageProps> = ({
  slug,
  onNavigate,
  onGoToLogin,
  onGoToInquiry
}) => {
  const service = getServiceBySlug(slug) || SEO_CATALOG.services[0];
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const jsonLd = useMemo(() => {
    const siteUrl = getCanonicalBaseUrl();
    return [
      buildOrganizationJsonLd(siteUrl),
      buildWebSiteJsonLd(siteUrl),
      buildServiceJsonLd(siteUrl, service),
      buildBreadcrumbJsonLd(siteUrl, [
        { name: 'Início', path: '/' },
        { name: 'Serviços', path: '/servicos' },
        { name: service.shortName, path: service.path }
      ]),
      buildFaqJsonLd(service.faqs)
    ];
  }, [service]);

  usePageSeo({
    title: service.title,
    description: service.description,
    path: service.path,
    ogImage: service.ogImage,
    ogImageAlt: service.screenAlt,
    jsonLd
  });

  const related = SEO_CATALOG.services.filter((s) => service.relatedSlugs.includes(s.slug));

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
        { label: 'Serviços', href: '/servicos' },
        { label: service.shortName }
      ]}
      onNavigate={onNavigate}
      onGoToLogin={onGoToLogin}
      onGoToInquiry={onGoToInquiry}
    >
      {/* Hero do Serviço */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center pb-14 border-b border-[var(--nx-border)]">
        <div className="lg:col-span-6 space-y-5">
          <span className="inline-flex items-center px-3 py-1 rounded-full nx-volt-badge text-xs font-bold">
            {service.category}
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.12]">
            {service.name}
          </h1>
          <p className="text-base text-[var(--nx-muted)] leading-relaxed">
            {service.directAnswer}
          </p>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] px-3.5 py-2 rounded-full">
            <Clock className="w-3.5 h-3.5 text-[var(--nx-volt-ink)]" />
            <span>{service.timeline.summary}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onGoToInquiry}
              className="nx-btn-primary px-6 py-3 text-sm inline-flex items-center gap-2"
            >
              <span>Solicitar projeto</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <a
              href={NEO_BRAND.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nx-btn-secondary px-6 py-3 text-sm inline-flex items-center gap-2"
            >
              <span>Falar no WhatsApp</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] p-2 shadow-sm overflow-hidden">
            <img
              src={service.screenImage}
              alt={service.screenAlt}
              width={900}
              height={600}
              loading="eager"
              decoding="async"
              className="w-full h-auto rounded-xl object-cover"
            />
          </div>
        </div>
      </section>

      {/* O que é & Para quem é */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 py-14 border-b border-[var(--nx-border)]">
        <article className="lg:col-span-7 space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
            O que é {service.shortName}?
          </h2>
          {service.whatIs.map((paragraph, i) => (
            <p key={i} className="text-sm sm:text-base text-[var(--nx-muted)] leading-relaxed">
              {paragraph}
            </p>
          ))}
        </article>

        <aside className="lg:col-span-5 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 space-y-4">
          <h2 className="text-xl font-bold tracking-tight text-[var(--nx-text)]">Para quem é</h2>
          <ul className="space-y-3">
            {service.forWho.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-[var(--nx-muted)] leading-snug">
                <CheckCircle2 className="w-4 h-4 text-[var(--nx-volt-ink)] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </aside>
      </section>

      {/* Como funciona */}
      <section className="py-14 border-b border-[var(--nx-border)] space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
            Como funciona
          </h2>
          <p className="text-sm sm:text-base text-[var(--nx-muted)]">
            Processo direto em 4 etapas para colocar {service.shortName} em operação sem complicação.
          </p>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {service.howItWorks.map((step, idx) => (
            <li
              key={step.title}
              className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-5 space-y-2.5"
            >
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-xs font-bold tabular-data">
                0{idx + 1}
              </span>
              <h3 className="text-base font-bold text-[var(--nx-text)]">{step.title}</h3>
              <p className="text-xs sm:text-sm text-[var(--nx-muted)] leading-relaxed">{step.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Prazo & Como contratar */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 py-14 border-b border-[var(--nx-border)]">
        <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 space-y-3">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--nx-text)]">
            Prazo de entrega e implantação
          </h2>
          <p className="text-sm font-semibold text-[var(--nx-volt-ink)]">{service.timeline.summary}</p>
          <p className="text-sm text-[var(--nx-muted)] leading-relaxed">{service.timeline.details}</p>
        </div>

        <div className="rounded-2xl border border-[var(--nx-border)] bg-[#0A0A0B] text-white p-6 space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Como contratar</h2>
            <p className="text-xs font-semibold text-[#D4FF00]">{service.howToHire.priceSummary}</p>
            <p className="text-sm text-zinc-300 leading-relaxed">{service.howToHire.summary}</p>
          </div>
          <ol className="space-y-2 text-xs sm:text-sm text-zinc-200 list-decimal list-inside">
            {service.howToHire.steps.map((st) => (
              <li key={st} className="leading-snug">{st}</li>
            ))}
          </ol>
          <div className="pt-1 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onGoToInquiry}
              className="nx-btn-primary h-10 px-5 text-xs inline-flex items-center gap-1.5"
            >
              <span>Solicitar agora</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <a
              href="/#planos"
              onClick={handleLink('/#planos')}
              className="h-10 px-5 rounded-full border border-white/20 text-xs font-semibold text-white hover:bg-white/10 inline-flex items-center"
            >
              Ver planos
            </a>
          </div>
        </div>
      </section>

      {/* FAQ Específico do Serviço (100% no DOM para FAQPage JSON-LD) */}
      <section className="py-14 border-b border-[var(--nx-border)] max-w-3xl space-y-6">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
          Perguntas frequentes sobre {service.shortName}
        </h2>
        <div className="divide-y divide-[var(--nx-border)] border-t border-b border-[var(--nx-border)]">
          {service.faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <h3 className="m-0">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left"
                    aria-expanded={isOpen}
                  >
                    <span className="text-sm sm:text-base font-semibold text-[var(--nx-text)]">{item.q}</span>
                    <span className="w-7 h-7 rounded-full bg-[var(--nx-surface-alt)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
                      {isOpen ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </span>
                  </button>
                </h3>
                <div className={`pb-4 pr-6 text-sm text-[var(--nx-muted)] leading-relaxed ${isOpen ? 'block' : 'hidden'}`}>
                  {item.a}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Serviços relacionados */}
      <section className="pt-14 space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--nx-text)]">Serviços relacionados</h2>
          <a
            href="/servicos"
            onClick={handleLink('/servicos')}
            className="text-xs font-semibold text-[var(--nx-text)] hover:text-[var(--nx-volt-ink)] inline-flex items-center gap-1"
          >
            <span>Ver todos os serviços</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {related.map((rel) => (
            <a
              key={rel.slug}
              href={rel.path}
              onClick={handleLink(rel.path)}
              className="group rounded-2xl border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] bg-[var(--nx-surface)] p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-[var(--nx-volt-ink)]">{rel.category}</span>
                <h3 className="text-base font-bold text-[var(--nx-text)] group-hover:underline">{rel.shortName}</h3>
                <p className="text-xs text-[var(--nx-muted)] leading-relaxed line-clamp-3">{rel.directAnswer}</p>
              </div>
              <span className="text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1">
                <span>Ver página</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </a>
          ))}
        </div>
      </section>
    </PublicPageShell>
  );
};

export default ServiceDetailPage;
