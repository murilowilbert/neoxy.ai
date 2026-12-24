import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Mail, MessageSquare, Minus, Plus, ShieldCheck, Zap, Eye } from 'lucide-react';
import { PublicPageShell } from '../components/landing/PublicPageShell';
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  getCanonicalBaseUrl,
  NEO_BRAND,
  SEO_CATALOG
} from '../lib/seoCatalog';
import { usePageSeo } from '../lib/usePageSeo';

interface AboutPageProps {
  onNavigate: (path: string) => void;
  onGoToLogin: (prefillEmail?: string) => void;
  onGoToInquiry: () => void;
}

const PILLAR_ICONS = [MessageSquare, Eye, ShieldCheck] as const;

export const AboutPage: React.FC<AboutPageProps> = ({
  onNavigate,
  onGoToLogin,
  onGoToInquiry
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const jsonLd = useMemo(() => {
    const siteUrl = getCanonicalBaseUrl();
    return [
      buildOrganizationJsonLd(siteUrl),
      buildWebSiteJsonLd(siteUrl),
      buildBreadcrumbJsonLd(siteUrl, [
        { name: 'Início', path: '/' },
        { name: 'Sobre', path: '/sobre' }
      ]),
      buildFaqJsonLd(SEO_CATALOG.about.faqs)
    ];
  }, []);

  usePageSeo({
    title: SEO_CATALOG.pages.about.title,
    description: SEO_CATALOG.pages.about.description,
    path: '/sobre',
    ogImage: SEO_CATALOG.pages.about.ogImage,
    ogImageAlt: SEO_CATALOG.pages.about.ogImageAlt,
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
        { label: 'Sobre' }
      ]}
      onNavigate={onNavigate}
      onGoToLogin={onGoToLogin}
      onGoToInquiry={onGoToInquiry}
    >
      <section className="max-w-3xl space-y-5 pb-14 border-b border-[var(--nx-border)]">
        <span className="inline-flex items-center px-3 py-1 rounded-full nx-volt-badge text-xs font-bold">
          Sobre a NEO
        </span>
        <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.12]">
          Tecnologia, software e IA humanizada para negócios reais.
        </h1>
        <p className="text-base text-[var(--nx-muted)] leading-relaxed">
          {SEO_CATALOG.about.directAnswer}
        </p>
        <p className="text-sm sm:text-base text-[var(--nx-muted)] leading-relaxed">
          {SEO_CATALOG.about.mission}
        </p>
      </section>

      <section className="py-14 border-b border-[var(--nx-border)] space-y-8">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
          Nossos pilares técnicos
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {SEO_CATALOG.about.pillars.map((pillar, idx) => {
            const Icon = PILLAR_ICONS[idx] || Zap;
            return (
              <article
                key={pillar.title}
                className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 space-y-4"
              >
                <div className="nx-icon-tile">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-[var(--nx-text)]">{pillar.title}</h3>
                  <p className="text-sm text-[var(--nx-muted)] leading-relaxed">{pillar.body}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="py-14 border-b border-[var(--nx-border)] space-y-8">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
          Como trabalhamos
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {SEO_CATALOG.about.howWeWork.map((item, idx) => (
            <div
              key={item.title}
              className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 space-y-2.5"
            >
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-xs font-bold tabular-data">
                0{idx + 1}
              </span>
              <h3 className="text-base font-bold text-[var(--nx-text)]">{item.title}</h3>
              <p className="text-sm text-[var(--nx-muted)] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="py-14 border-b border-[var(--nx-border)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
            Canais oficiais de contato
          </h2>
          <p className="text-sm text-[var(--nx-muted)] leading-relaxed">
            Atendemos empresas em todo o Brasil. Horário comercial: {NEO_BRAND.hoursDisplay}.
          </p>
          <div className="space-y-2.5 text-sm">
            <a
              href={NEO_BRAND.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 p-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-[var(--nx-volt-ink)] shrink-0" />
              <span className="font-semibold text-[var(--nx-text)] tabular-data">
                WhatsApp: {NEO_BRAND.phoneDisplay}
              </span>
              <ArrowUpRight className="w-4 h-4 ml-auto text-[var(--nx-muted)]" />
            </a>
            <a
              href={`mailto:${NEO_BRAND.email}`}
              className="flex items-center gap-3 p-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] transition-colors"
            >
              <Mail className="w-4 h-4 text-[var(--nx-volt-ink)] shrink-0" />
              <span className="font-semibold text-[var(--nx-text)]">{NEO_BRAND.email}</span>
              <ArrowUpRight className="w-4 h-4 ml-auto text-[var(--nx-muted)]" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 space-y-4">
          <h2 className="text-xl font-bold text-[var(--nx-text)]">Explore nossos serviços</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SEO_CATALOG.services.map((svc) => (
              <li key={svc.slug}>
                <a
                  href={svc.path}
                  onClick={handleLink(svc.path)}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] transition-colors"
                >
                  <span>{svc.shortName}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                </a>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onGoToInquiry} className="nx-btn-primary w-full h-11 text-xs inline-flex items-center justify-center gap-1.5">
            <span>Projetos sob medida</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      <section className="pt-14 max-w-3xl space-y-6">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--nx-text)]">
          Perguntas frequentes sobre a NEO
        </h2>
        <div className="divide-y divide-[var(--nx-border)] border-t border-b border-[var(--nx-border)]">
          {SEO_CATALOG.about.faqs.map((item, idx) => {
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
    </PublicPageShell>
  );
};

export default AboutPage;
