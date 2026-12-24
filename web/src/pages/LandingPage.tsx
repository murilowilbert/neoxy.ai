import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Globe,
  Code2,
  MessageSquare,
  Plus,
  Minus,
  Check,
  Zap,
  Eye,
  ShieldCheck
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import LanguageToggle from '../components/LanguageToggle';
import NeoxyLogo from '../components/NeoxyLogo';
import { useTheme } from '../components/ThemeProvider';
import { useLanguage } from '../components/LanguageProvider';
import { LANDING_COPY } from '../lib/landingCopy';
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildOfferCatalogJsonLd,
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  getCanonicalBaseUrl,
  NEO_BRAND,
  SEO_CATALOG
} from '../lib/seoCatalog';
import { usePageSeo } from '../lib/usePageSeo';
import AnimatedContent from '../components/reactbits/AnimatedContent';
import CardNav, { type CardNavItem } from '../components/reactbits/CardNav';
import DriftWall from '../components/reactbits/DriftWall';
import GradientBlinds from '../components/reactbits/GradientBlinds';
import RotatingText from '../components/reactbits/RotatingText';
import StarBorder from '../components/reactbits/StarBorder';
import BentoShowcaseSection from '../components/landing/BentoShowcaseSection';
import CommunityContactSection from '../components/landing/CommunityContactSection';
import ElasticCarousel from '../components/mobile/ElasticCarousel';
import DeckLoopCarousel from '../components/mobile/DeckLoopCarousel';
import MobileHeroShowcase from '../components/mobile/MobileHeroShowcase';

interface LandingPageProps {
  onGoToLogin: (prefillEmail?: string) => void;
  onGoToRegister: () => void;
  onGoToInquiry: () => void;
  onNavigate?: (path: string) => void;
}

const FEATURE_ICONS = {
  web: Globe,
  ia: MessageSquare,
  software: Code2
} as const;

const HIGHLIGHT_ICONS = {
  zap: Zap,
  eye: Eye,
  shield: ShieldCheck
} as const;

export const LandingPage: React.FC<LandingPageProps> = ({
  onGoToLogin,
  onGoToRegister,
  onGoToInquiry,
  onNavigate
}) => {
  const { theme } = useTheme();
  const { lang } = useLanguage();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [isDesktopLg, setIsDesktopLg] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );

  const handleInternalLink = (path: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (onNavigate && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  const homeJsonLd = useMemo(() => {
    const siteUrl = getCanonicalBaseUrl();
    return [
      buildOrganizationJsonLd(siteUrl),
      buildWebSiteJsonLd(siteUrl),
      buildOfferCatalogJsonLd(siteUrl),
      buildBreadcrumbJsonLd(siteUrl, [{ name: 'Início', path: '/' }]),
      buildFaqJsonLd(SEO_CATALOG.homeFaqs)
    ];
  }, []);

  usePageSeo({
    title: SEO_CATALOG.pages.home.title,
    description: SEO_CATALOG.pages.home.description,
    path: '/',
    ogImage: SEO_CATALOG.pages.home.ogImage,
    ogImageAlt: SEO_CATALOG.pages.home.ogImageAlt,
    jsonLd: homeJsonLd
  });

  useEffect(() => {
    const mqLg = window.matchMedia('(min-width: 1024px)');
    const mqMob = window.matchMedia('(max-width: 767px)');
    const sync = () => {
      setIsDesktopLg(mqLg.matches);
      setIsMobileViewport(mqMob.matches);
    };
    sync();
    mqLg.addEventListener('change', sync);
    mqMob.addEventListener('change', sync);
    return () => {
      mqLg.removeEventListener('change', sync);
      mqMob.removeEventListener('change', sync);
    };
  }, []);

  const copy = LANDING_COPY[lang];

  const navItems = useMemo<CardNavItem[]>(
    () => [
      {
        label: copy.nav.cards.platformTitle,
        description: copy.nav.cards.platformDesc,
        links: [
          { label: copy.nav.cards.modules, href: '#recursos' },
          { label: copy.nav.cards.catalogPdv, href: '#como-funciona' },
          { label: copy.nav.cards.servicesPage, href: '/servicos', onClick: handleInternalLink('/servicos') },
          { label: copy.nav.cards.aboutPage, href: '/sobre', onClick: handleInternalLink('/sobre') }
        ]
      },
      {
        label: copy.nav.cards.plansTitle,
        description: copy.nav.cards.plansDesc,
        links: [
          { label: copy.nav.cards.plansLink, href: '#planos' },
          { label: copy.nav.cards.inquiryLink, onClick: onGoToInquiry },
          { label: copy.nav.cards.faqLink, href: '#duvidas' }
        ]
      },
      {
        label: copy.nav.cards.accessTitle,
        description: copy.nav.cards.accessDesc,
        links: [
          { label: copy.nav.cards.enterPanel, onClick: () => onGoToLogin() },
          { label: copy.nav.cards.demoServices, onClick: () => onGoToLogin('contato@desentupidoraguri.com.br') },
          { label: copy.nav.cards.demoRetail, onClick: () => onGoToLogin('contato@ferragensmarlene.com.br') }
        ]
      }
    ],
    [copy, onGoToLogin, onGoToInquiry, onNavigate]
  );

  return (
    <div className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-between transition-colors relative overflow-x-clip">
      {/* Navbar Flutuante Centralizada com Abertura em Cards (CardNav + Liquid Glass NEO) */}
      <header className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 right-3 sm:top-4 sm:left-4 sm:right-4 z-50 pointer-events-none">
        <CardNav
          theme={theme}
          surface="glass"
          maxWidth={1120}
          cardHeight={156}
          speed={1.45}
          menuOpenText={copy.nav.menu}
          menuCloseText={copy.nav.close}
          logo={<NeoxyLogo variant="lockup" height={17} />}
          logoAlt="NEO"
          logoHref="#"
          items={navItems}
          cta={{
            label: copy.nav.signup,
            onClick: onGoToInquiry
          }}
          rightSlot={
            <>
              <LanguageToggle />
              <ThemeToggle />
              <button
                type="button"
                data-testid="navbar-login-btn"
                onClick={() => onGoToLogin()}
                className="inline-flex items-center px-3 sm:px-3.5 h-9 sm:h-10 rounded-full text-xs sm:text-[13.5px] font-semibold sm:font-medium bg-[var(--nx-surface-alt)]/90 sm:bg-transparent border border-[var(--nx-border-strong)] sm:border-transparent text-[var(--nx-text)] sm:text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]/70 transition-colors shrink-0"
              >
                {copy.nav.login}
              </button>
            </>
          }
        />
      </header>

      <main className="flex-1">
        {/* Hero Aberto e Arejado com Texto Neon Rotativo + DriftWall 3D Ampliado com Legenda em Profundidade */}
        <section className="relative pt-24 sm:pt-28 pb-16 sm:pb-24">
          {/* Aura NEO Volt com máscara suave no topo para fundir sem corte com a barra do Safari iOS */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-[-12%] w-[640px] h-[640px] rounded-full blur-3xl opacity-70"
            style={{
              background: 'var(--nx-volt-aura)',
              WebkitMaskImage:
                'linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.08) 12%, rgba(0, 0, 0, 0.38) 28%, #000 56%)',
              maskImage:
                'linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.08) 12%, rgba(0, 0, 0, 0.38) 28%, #000 56%)'
            }}
          />

          <div className="relative max-w-[1260px] mx-auto w-full px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
            <AnimatedContent
              trigger="mount"
              distance={26}
              duration={0.58}
              stagger={0.06}
              className="lg:col-span-5 space-y-6 pt-6 lg:pt-8 relative z-20"
            >
              <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full nx-volt-badge text-xs shadow-sm">
                <NeoxyLogo variant="cube" height={15} tone="black" />
                <span>{copy.hero.badge}</span>
              </div>

              <h1 className="text-4xl sm:text-[44px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.12]">
                {copy.hero.headlinePrefix}
                <span className="block mt-2.5 min-h-[1.5em] overflow-visible">
                  <RotatingText
                    texts={copy.hero.rotatingWords}
                    rotationInterval={2500}
                    staggerDuration={0.024}
                    pillClassName="rounded-2xl bg-[#0E0E10] dark:bg-transparent px-3.5 dark:px-0 py-1 dark:py-0 shadow-[0_8px_24px_rgba(10,10,11,0.14)] dark:shadow-none"
                    className="font-extrabold tracking-tight leading-[1.18]"
                    charClassName="nx-rotating-neon"
                  />
                </span>
              </h1>

              <p className="text-base text-[var(--nx-muted)] leading-relaxed max-w-md">
                {copy.hero.subtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  data-testid="hero-request-project-btn"
                  onClick={onGoToInquiry}
                  className="nx-btn-primary px-7 py-3.5 text-base"
                >
                  {copy.hero.primaryCta}
                  <ArrowUpRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onGoToLogin()}
                  className="nx-btn-secondary px-7 py-3.5 text-base"
                >
                  {copy.hero.secondaryCta}
                </button>
              </div>
            </AnimatedContent>

            <AnimatedContent
              trigger="mount"
              distance={22}
              delay={0.08}
              duration={0.65}
              className="lg:col-span-7 relative lg:-mt-8 z-10"
            >
              {isDesktopLg ? (
                /* Desktop (lg+): DriftWall 3D com bleed horizontal generoso */
                <div className="relative h-[600px] -mx-14 w-[calc(100%+7rem)] overflow-x-visible overflow-y-clip">
                  <DriftWall
                    items={copy.wallItems}
                    columns={3}
                    tileWidth={204}
                    tileHeight={144}
                    gap={16}
                    radius={16}
                    tilt={9}
                    turn={-6}
                    perspective={1250}
                    depth={46}
                    speed={28}
                    direction="up"
                    variance={0.42}
                    parallax={0.46}
                    lift={92}
                    hoverScale={1.22}
                    fade={0.58}
                    dim={theme === 'dark' ? 0.72 : 0.90}
                    overlayColor={theme === 'dark' ? '#050506' : '#FFFFFF'}
                    style={{ paddingInline: '72px' }}
                  />
                </div>
              ) : (
                /* Mobile / Tablet (< lg): Dual-Row Marquee Ribbon 100% CSS (zero corte e zero aquecimento) */
                <MobileHeroShowcase items={copy.wallItems} />
              )}
            </AnimatedContent>
          </div>
        </section>

        {/* Seção de 3 Pilares com Cards Estruturados + Animação Fluida no Scroll */}
        <section id="recursos" className="scroll-mt-24 border-t border-[var(--nx-border)] bg-[var(--nx-surface)]/60">
          <div className="max-w-6xl mx-auto px-6 py-20 sm:py-24">
            <AnimatedContent distance={26} duration={0.55} className="max-w-2xl mb-12 space-y-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--nx-volt-ink)]">
                <span className="w-2 h-2 rounded-full bg-[#D4FF00] ring-2 ring-[#BDFE01]/40" />
                {copy.featuresSection.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--nx-text)]">
                {copy.featuresSection.heading}
              </h2>
              <p className="text-sm sm:text-base text-[var(--nx-muted)] leading-relaxed pt-1">
                {copy.featuresSection.directAnswer}
              </p>
            </AnimatedContent>

            <AnimatedContent distance={32} duration={0.58}>
              <DeckLoopCarousel
                items={copy.featuresSection.cards}
                getKey={(card) => card.id}
                desktopClassName="grid-cols-1 md:grid-cols-3 gap-6"
                cardHeightClass="h-[396px]"
                stageHeightClass="h-[440px]"
                autoPlayMs={5400}
                testId="landing-features-carousel"
                ariaLabel="Soluções digitais NEO"
                renderDesktopItem={(card) => {
                  const Icon = FEATURE_ICONS[card.id];
                  return (
                    <article className="nx-card-interactive group p-5 flex flex-col justify-between h-full">
                      <div>
                        <div className="relative h-44 rounded-xl overflow-hidden bg-[var(--nx-surface-alt)] ring-1 ring-inset ring-black/10 dark:ring-white/10 mb-5">
                          <img
                            src={card.imageUrl}
                            alt={card.imageAlt}
                            width={900}
                            height={600}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                          />
                          <div className="absolute top-3 left-3 nx-icon-tile nx-icon-tile--sm nx-icon-tile--dark !backdrop-blur-md">
                            <Icon className="w-4 h-4 text-[#D4FF00]" />
                          </div>
                        </div>

                        <h3 className="nx-card-headline">{card.headline}</h3>
                        <p className="nx-card-subhead mt-1">{card.subhead}</p>
                        <p className="nx-card-body mt-3">{card.body}</p>
                      </div>

                      <div className="flex items-center gap-2.5 pt-6">
                        <a
                          href={card.servicePath}
                          onClick={handleInternalLink(card.servicePath)}
                          className="nx-btn-secondary nx-card-btn-label px-4 py-2.5 flex-1 text-center"
                        >
                          {card.secondaryCta}
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            if (card.actionTarget === 'planos') {
                              document.getElementById('planos')?.scrollIntoView({ behavior: 'smooth' });
                            } else {
                              onGoToInquiry();
                            }
                          }}
                          className="nx-btn-primary nx-card-btn-label px-4 py-2.5 flex-1"
                        >
                          {card.primaryCta}
                        </button>
                      </div>
                    </article>
                  );
                }}
                renderMobileItem={(card, _idx, ctx) => {
                  return (
                    <article
                      className={`nx-card-interactive group p-4 flex flex-col justify-between h-full overflow-hidden transition-shadow duration-300 ${
                        ctx.isCenter
                          ? 'shadow-[0_12px_28px_rgba(0,0,0,0.09)] dark:shadow-[0_16px_32px_rgba(0,0,0,0.48)]'
                          : 'shadow-[0_4px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_6px_14px_rgba(0,0,0,0.26)]'
                      }`}
                    >
                      <div className="min-h-0">
                        <div className="relative h-[152px] rounded-xl overflow-hidden bg-[var(--nx-surface-alt)] ring-1 ring-inset ring-black/10 dark:ring-white/10 mb-3.5">
                          <img
                            src={card.imageUrl}
                            alt={card.imageAlt}
                            width={900}
                            height={600}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            className="w-full h-full object-cover pointer-events-none"
                          />
                          {ctx.timerRing && (
                            <div className="absolute top-2.5 right-2.5">{ctx.timerRing}</div>
                          )}
                        </div>

                        <h3 className="nx-card-headline !text-[19px] !leading-tight truncate">
                          {card.headline}
                        </h3>
                        <p className="nx-card-subhead mt-0.5 !text-[13px] !leading-snug line-clamp-1">
                          {card.subhead}
                        </p>
                        <p className="nx-card-body mt-2 !text-[13px] !leading-[1.46] line-clamp-3">
                          {card.body}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-3 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (ctx.isDragging() || !ctx.isCenter) return;
                            if (card.actionTarget === 'demo-retail') {
                              onGoToLogin('contato@ferragensmarlene.com.br');
                            } else if (card.actionTarget === 'demo-services') {
                              onGoToLogin('contato@petshopamigofiel.com.br');
                            } else if (card.actionTarget === 'planos') {
                              document.getElementById('planos')?.scrollIntoView({ behavior: 'smooth' });
                            } else {
                              document.getElementById('como-funciona')?.scrollIntoView({ behavior: 'smooth' });
                            }
                          }}
                          className="nx-btn-secondary shrink-0 h-10 px-3.5 text-[12.5px] font-semibold leading-tight whitespace-nowrap"
                        >
                          {card.secondaryCta}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (ctx.isDragging() || !ctx.isCenter) return;
                            if (card.actionTarget === 'planos') {
                              onGoToRegister();
                            } else {
                              onGoToInquiry();
                            }
                          }}
                          className="nx-btn-primary flex-1 min-w-0 h-10 px-3 text-[12.5px] font-semibold leading-tight"
                        >
                          <span className="truncate">{card.primaryCta}</span>
                        </button>
                      </div>
                    </article>
                  );
                }}
              />
            </AnimatedContent>

            {/* Faixa de Destaques — Carrossel iOS elástico no mobile / 3 colunas no desktop */}
            <AnimatedContent distance={28} duration={0.55} className="mt-6">
              <ElasticCarousel
                desktopClassName="grid-cols-1 md:grid-cols-3 gap-6"
                itemClassName="w-[84%] sm:w-[68%]"
                gap={14}
                testId="landing-highlights-carousel"
                ariaLabel="Diferenciais NEO"
              >
                {copy.featuresSection.highlights.map((item) => {
                  const Icon = HIGHLIGHT_ICONS[item.iconKey];
                  return (
                    <div key={item.title} className="nx-card-interactive p-6 flex flex-col gap-5 h-full">
                      <div className="nx-icon-tile">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-[20px] leading-snug font-bold tracking-tight text-[var(--nx-text)]">
                          {item.title}
                        </h3>
                        <p className="text-[14px] leading-relaxed text-[var(--nx-muted)]">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </ElasticCarousel>
            </AnimatedContent>
            {/* Links internos diretos para cada página de serviço (SEO & AEO) */}
            <div className="mt-8 pt-6 border-t border-[var(--nx-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {SEO_CATALOG.services.map((svc) => (
                  <a
                    key={svc.slug}
                    href={svc.path}
                    onClick={handleInternalLink(svc.path)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] transition-colors"
                  >
                    <span>{svc.shortName}</span>
                    <ArrowUpRight className="w-3 h-3 text-[var(--nx-muted)]" />
                  </a>
                ))}
              </div>
              <a
                href="/sobre"
                onClick={handleInternalLink('/sobre')}
                className="text-xs font-semibold text-[var(--nx-text)] hover:text-[var(--nx-volt-ink)] inline-flex items-center gap-1 shrink-0"
              >
                <span>{copy.nav.cards.aboutPage}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>

        {/* Seção "Como funciona?" — Bento Grid 3D Scroll-Driven com Pop-Out */}
        <BentoShowcaseSection />

        {/* Seção de Planos — Preto Real (#050506) + GradientBlinds WebGL2 no Desktop / CSS Leve no Mobile */}
        <section id="planos" className="scroll-mt-24 bg-[#050506] text-white border-t border-[#1D1D21] relative overflow-hidden">
          {!isMobileViewport ? (
            <GradientBlinds
              gradientColors={['#0B0B0E', '#2B3606', '#8DB300', '#D4FF00']}
              lightColor="#F0FF8A"
              angle={18}
              noise={0.2}
              blindCount={18}
              blindMinWidth={56}
              spotlightRadius={0.62}
              spotlightSoftness={1.1}
              spotlightOpacity={0.96}
              shine={0.55}
              relief={0.55}
              glow={0.7}
              sway={0.32}
              speed={0.85}
              hoverTilt={0.65}
              clickEffect="ripple"
              idle="drift"
              mixBlendMode="screen"
              lightMode={false}
              style={{ opacity: 0.78 }}
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 85% 45% at 50% 8%, rgba(212, 255, 0, 0.14) 0%, rgba(141, 179, 0, 0.05) 45%, transparent 78%), radial-gradient(ellipse 75% 40% at 85% 92%, rgba(212, 255, 0, 0.10) 0%, transparent 72%)'
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(5,5,6,0.74) 0%, rgba(5,5,6,0.38) 45%, rgba(5,5,6,0.84) 100%)'
            }}
          />

          <div className="relative z-10 max-w-6xl mx-auto px-6 pt-24 sm:pt-28 pb-16 sm:pb-20">
            <AnimatedContent
              distance={26}
              duration={0.55}
              className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 sm:gap-6 mb-8 sm:mb-10"
            >
              <div className="max-w-xl space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-[#D4FF00] backdrop-blur-md">
                  <NeoxyLogo variant="cube" height={14} tone="white" />
                  <span>{copy.plansSection.badge}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white">
                  {copy.plansSection.heading}
                </h2>
                <p className="text-sm sm:text-base text-zinc-300/90">
                  {copy.plansSection.directAnswer}
                </p>
              </div>
              <NeoxyLogo variant="wordmark" height={20} tone="white" className="opacity-35 hidden sm:inline-block" />
            </AnimatedContent>

            <AnimatedContent distance={32} duration={0.58}>
              <ElasticCarousel
                desktopClassName="grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6 items-stretch"
                itemClassName="w-[88%] sm:w-[70%]"
                gap={14}
                darkSurface={true}
                testId="landing-plans-carousel"
                ariaLabel="Planos mensais de IA no WhatsApp"
              >
                {copy.plansSection.plans.map((plan) => (
                  <div
                    key={plan.name}
                    className={`nx-spotlight-card nx-spotlight-card--dark p-5 sm:p-6 flex flex-col justify-between h-full !backdrop-blur-md ${
                      plan.featured
                        ? '!border-[#D4FF00]/60 shadow-[0_0_42px_rgba(212,255,0,0.14)]'
                        : ''
                    }`}
                  >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-1.5">
                      <div>
                        <h3 className="text-[22px] leading-tight font-bold text-white">
                          {plan.name}
                        </h3>
                        <p className="text-[14px] sm:text-[15px] font-medium text-zinc-400 mt-0.5">
                          {plan.subhead}
                        </p>
                      </div>
                      {plan.badge && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold nx-volt-badge shrink-0">
                          {plan.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-1.5 my-3.5 sm:my-4">
                      <span className="text-sm text-zinc-400">{copy.plansSection.currency}</span>
                      <span
                        className={`text-3xl sm:text-4xl font-bold tracking-tight tabular-data ${
                          plan.featured ? 'text-[#D4FF00]' : 'text-white'
                        }`}
                      >
                        {plan.price}
                      </span>
                      <span className="text-sm text-zinc-400">{plan.period}</span>
                    </div>

                    <p className="text-[13.5px] text-zinc-400 leading-relaxed mb-4 sm:mb-5">
                      {plan.description}
                    </p>

                    <ul className="space-y-2.5 border-t border-white/10 pt-4 sm:pt-5 mb-6">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-[13.5px] text-zinc-200 leading-snug">
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              plan.featured
                                ? 'bg-[#D4FF00]/15 text-[#D4FF00]'
                                : 'bg-white/10 text-zinc-300'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {isMobileViewport ? (
                    <button
                      type="button"
                      onClick={onGoToRegister}
                      className={`w-full py-3 px-5 rounded-full text-[15px] font-semibold transition-transform active:scale-[0.98] ${
                        plan.featured
                          ? 'nx-btn-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_6px_22px_rgba(189,254,1,0.30)]'
                          : 'bg-[#16161C] text-white border border-white/14 hover:bg-[#1E1E26]'
                      }`}
                    >
                      {plan.cta}
                    </button>
                  ) : (
                    <StarBorder
                      as="button"
                      type="button"
                      onClick={onGoToRegister}
                      hover="reveal"
                      theme="dark"
                      radius={999}
                      stars={2}
                      duration={plan.featured ? 3.1 : 3.6}
                      thickness={plan.featured ? 2 : 1.5}
                      glow={plan.featured ? 0.85 : 0.72}
                      sparkle={true}
                      clickPulse={true}
                      color={plan.featured ? '#FFFFFF' : '#D4FF00'}
                      trailColor={plan.featured ? '#D4FF00' : '#BDFE01'}
                      backgroundColor={
                        plan.featured
                          ? 'linear-gradient(135deg, #FFFD65 0%, #DBFF02 42%, #BDFE01 74%, #FFEA02 100%)'
                          : '#16161C'
                      }
                      textColor={plan.featured ? '#09090B' : '#FFFFFF'}
                      borderColor={plan.featured ? 'rgba(9, 9, 11, 0.16)' : 'rgba(255, 255, 255, 0.14)'}
                      className={`w-full py-3 px-5 text-[15px] font-semibold ${
                        plan.featured
                          ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_6px_22px_rgba(189,254,1,0.30)]'
                          : 'hover:bg-[#1E1E26]'
                      }`}
                    >
                      {plan.cta}
                    </StarBorder>
                  )}
                </div>
              ))}
              </ElasticCarousel>
            </AnimatedContent>

            {/* Política clara de Pagamento e Cancelamento */}
            <div className="mt-8 rounded-2xl bg-white/[0.04] border border-white/12 backdrop-blur-md p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">
                  {copy.plansSection.billingPolicy.title}
                </h3>
                <p className="text-sm text-zinc-300/90 leading-relaxed">
                  {copy.plansSection.billingPolicy.paymentSummary}{' '}
                  {copy.plansSection.billingPolicy.cancellationSummary}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {copy.plansSection.billingPolicy.items.map((bp) => (
                  <div
                    key={bp.label}
                    className="rounded-xl bg-black/35 border border-white/10 px-4 py-3 space-y-1"
                  >
                    <div className="text-xs font-bold text-[#D4FF00]">{bp.label}</div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{bp.text}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Chamada para outros serviços sob medida (abre aba Solicitar Projeto) */}
            <div className="mt-8 rounded-2xl bg-white/[0.04] border border-white/12 backdrop-blur-md p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="text-base font-bold text-white">
                  {copy.plansSection.customBannerTitle}
                </div>
                <p className="text-sm text-zinc-300/90 leading-relaxed">
                  {copy.plansSection.customBannerText}
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToInquiry}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-bold nx-volt-badge hover:opacity-95 transition-opacity shrink-0"
              >
                <span>{copy.plansSection.customBannerCta}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Nova Seção Comunidade, Contatos, Termos e Redes Sociais (acima de Dúvidas) */}
        <CommunityContactSection onOpenInquiry={onGoToInquiry} />

        {/* Seção de Dúvidas Frequentes (FAQ Acordeão) */}
        <section id="duvidas" className="scroll-mt-24 bg-[var(--nx-bg)] border-t border-[var(--nx-border)]">
          <div className="max-w-3xl mx-auto px-6 py-20 sm:py-24">
            <AnimatedContent distance={26} duration={0.55}>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--nx-text)] text-center mb-3">
                {copy.faqSection.heading}
              </h2>
              <p className="text-sm text-[var(--nx-muted)] text-center mb-10 max-w-xl mx-auto">
                {copy.faqSection.directAnswer}
              </p>

              <div className="divide-y divide-[var(--nx-border)] border-t border-b border-[var(--nx-border)]">
                {copy.faqSection.items.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q}>
                      <h3 className="m-0">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          className="w-full py-5 flex items-center justify-between gap-4 text-left group"
                          aria-expanded={isOpen}
                        >
                          <span className="text-base font-semibold text-[var(--nx-text)] group-hover:text-[var(--nx-volt-ink)] transition-colors">
                            {item.q}
                          </span>
                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                              isOpen
                                ? 'bg-[var(--nx-volt)] text-[#09090B]'
                                : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                            }`}
                          >
                            {isOpen ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          </span>
                        </button>
                      </h3>
                      <div
                        className={`pb-5 pr-8 text-[14px] text-[var(--nx-muted)] leading-relaxed ${
                          isOpen ? 'block animate-fade-up' : 'hidden'
                        }`}
                      >
                        {item.a}
                      </div>
                    </div>
                  );
                })}
              </div>
            </AnimatedContent>
          </div>
        </section>
      </main>

      {/* Rodapé Semântico com Links Internos e Contatos Consistentes */}
      <footer className="border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
        <div className="max-w-6xl mx-auto px-6 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs text-[var(--nx-muted)]">
          <div className="space-y-3">
            <NeoxyLogo variant="lockup" height={16} />
            <p className="text-[var(--nx-subtle)] leading-relaxed">
              {copy.footer.tagline}. IA humanizada, landing pages, agregadores de links e software sob medida.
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
            <h3 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">
              {copy.footer.servicesTitle}
            </h3>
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
            <h3 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">
              {copy.footer.companyTitle}
            </h3>
            <ul className="space-y-1.5">
              <li>
                <a href="/sobre" onClick={handleInternalLink('/sobre')} className="hover:text-[var(--nx-text)] transition-colors">
                  {copy.footer.about}
                </a>
              </li>
              <li>
                <a href="/servicos" onClick={handleInternalLink('/servicos')} className="hover:text-[var(--nx-text)] transition-colors">
                  {copy.footer.servicesAll}
                </a>
              </li>
              <li>
                <a href="#planos" className="hover:text-[var(--nx-text)] transition-colors">
                  {copy.footer.plans}
                </a>
              </li>
              <li>
                <a href="#duvidas" className="hover:text-[var(--nx-text)] transition-colors">
                  {copy.footer.faq}
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-[var(--nx-text)] uppercase tracking-wider">
              {copy.footer.accessTitle}
            </h3>
            <ul className="space-y-1.5">
              <li>
                <button
                  type="button"
                  onClick={() => onGoToLogin('contato@desentupidoraguri.com.br')}
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  {copy.footer.demoServices}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onGoToLogin('contato@ferragensmarlene.com.br')}
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  {copy.footer.demoRetail}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onGoToLogin('admin@neoxy.ai')}
                  className="hover:text-[var(--nx-text)] transition-colors"
                >
                  {copy.footer.admin}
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
