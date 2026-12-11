import React, { useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Check,
  Database,
  FileText,
  Globe,
  Hand,
  MessageSquare,
  Mic,
  Monitor,
  Smartphone,
  TrendingUp,
  Zap
} from 'lucide-react';
import { useLanguage, type Language } from '../LanguageProvider';
import NeoxyLogo from '../NeoxyLogo';

interface BentoCopy {
  eyebrow: string;
  heading: string;
  centerTagline: string;
  niches: {
    title: string;
    tabs: Array<{ label: string; stat: string; detail: string }>;
  };
  instant: {
    title: string;
    metric: string;
    metricLabel: string;
    replyMsg: string;
  };
  traffic: {
    title: string;
    visitsLabel: string;
    growthLabel: string;
    syncLabel: string;
  };
  pages: {
    title: string;
    domain: string;
    cta: string;
  };
  modular: {
    title: string;
    items: string[];
  };
  ai: {
    title: string;
    subtitle: string;
    specs: Array<{ label: string; short: string }>;
  };
}

const BENTO_COPY: Record<Language, BentoCopy> = {
  pt: {
    eyebrow: 'Como funciona',
    heading: 'Estrutura pensada para vender, atender e operar sem ruído.',
    centerTagline: 'Atendimento, catálogo, agenda e links no mesmo núcleo.',
    niches: {
      title: 'Feito para o seu nicho',
      tabs: [
        { label: 'Varejo', stat: '8.000+ itens', detail: 'Preço, foto e estoque real no balcão' },
        { label: 'Clínicas', stat: 'Agenda 24h', detail: 'Horários e lembretes no WhatsApp' },
        { label: 'Pet Shop', stat: 'Por porte', detail: 'Aviso automático de pronto' },
        { label: 'Serviços', stat: 'OS 4 etapas', detail: 'Orçamento e confirmação ativa' }
      ]
    },
    instant: {
      title: 'Resposta imediata',
      metric: '2,4s',
      metricLabel: 'média no WhatsApp',
      replyMsg: 'Temos às 15h30 e 17h. Qual prefere?'
    },
    traffic: {
      title: 'Tráfego & Conversão',
      visitsLabel: 'Acessos na semana',
      growthLabel: '+38%',
      syncLabel: 'Web + Mobile ao vivo'
    },
    pages: {
      title: 'Bio Links & Sites',
      domain: 'neoxy.link/marca',
      cta: 'Pedir no WhatsApp'
    },
    modular: {
      title: 'Módulos sob medida',
      items: ['IA WhatsApp', 'Agenda 24h', 'Web Links']
    },
    ai: {
      title: 'IA Multimodal Real',
      subtitle: 'Lê fotos, áudios e PDFs direto do seu catálogo.',
      specs: [
        { label: 'Fotos', short: 'Identifica peças' },
        { label: 'Áudios', short: 'Entende voz' },
        { label: 'PDF & PIX', short: 'Extrai valores' },
        { label: '1 Clique', short: 'Pausa humana' }
      ]
    }
  },
  en: {
    eyebrow: 'How it works',
    heading: 'Engineered to convert, reply, and operate without friction.',
    centerTagline: 'AI chats, catalog, schedule, and bio links in one core.',
    niches: {
      title: 'Built for your niche',
      tabs: [
        { label: 'Retail', stat: '8,000+ SKUs', detail: 'Live pricing, photos, and stock' },
        { label: 'Clinics', stat: '24/7 Booking', detail: 'Scheduling & WhatsApp recalls' },
        { label: 'Pet Care', stat: 'By size', detail: 'Auto pickup notifications' },
        { label: 'Services', stat: '4-step OS', detail: 'Quotes & instant confirmation' }
      ]
    },
    instant: {
      title: 'Instant reply',
      metric: '2.4s',
      metricLabel: 'avg on WhatsApp',
      replyMsg: 'Open at 3:30 PM & 5 PM. Which one?'
    },
    traffic: {
      title: 'Traffic & Growth',
      visitsLabel: 'Weekly visits',
      growthLabel: '+38%',
      syncLabel: 'Desktop + Mobile live'
    },
    pages: {
      title: 'Bio Links & Web',
      domain: 'neoxy.link/brand',
      cta: 'Order on WhatsApp'
    },
    modular: {
      title: 'Modular stack',
      items: ['WhatsApp AI', '24/7 Agenda', 'Web Links']
    },
    ai: {
      title: 'True Multimodal AI',
      subtitle: 'Reads photos, voice notes, and PDFs from your real catalog.',
      specs: [
        { label: 'Photos', short: 'Item vision' },
        { label: 'Voice', short: 'Natural audio' },
        { label: 'PDFs', short: 'Reads slips' },
        { label: '1 Click', short: 'Human handoff' }
      ]
    }
  },
  es: {
    eyebrow: 'Cómo funciona',
    heading: 'Estructura pensada para vender, atender y operar sin fricción.',
    centerTagline: 'IA, catálogo, agenda y bio links en un solo núcleo.',
    niches: {
      title: 'Hecho para tu rubro',
      tabs: [
        { label: 'Comercio', stat: '8.000+ ítems', detail: 'Precios, fotos y stock real' },
        { label: 'Clínicas', stat: 'Agenda 24h', detail: 'Turnos y avisos por WhatsApp' },
        { label: 'Pet Shop', stat: 'Por tamaño', detail: 'Aviso automático de retiro' },
        { label: 'Servicios', stat: 'OS 4 etapas', detail: 'Presupuesto y confirmación' }
      ]
    },
    instant: {
      title: 'Respuesta inmediata',
      metric: '2,4s',
      metricLabel: 'promedio en WhatsApp',
      replyMsg: 'Tenemos a las 15:30 y 17h. ¿Cuál eliges?'
    },
    traffic: {
      title: 'Tráfico y Conversión',
      visitsLabel: 'Visitas semanales',
      growthLabel: '+38%',
      syncLabel: 'Web + Móvil en vivo'
    },
    pages: {
      title: 'Bio Links y Web',
      domain: 'neoxy.link/marca',
      cta: 'Pedir por WhatsApp'
    },
    modular: {
      title: 'Módulos a medida',
      items: ['IA WhatsApp', 'Agenda 24h', 'Web Links']
    },
    ai: {
      title: 'IA Multimodal Real',
      subtitle: 'Lee fotos, audios y PDFs directo de tu catálogo real.',
      specs: [
        { label: 'Fotos', short: 'Identifica ítems' },
        { label: 'Audios', short: 'Entiende voz' },
        { label: 'PDF y Pagos', short: 'Extrae montos' },
        { label: '1 Clic', short: 'Pausa humana' }
      ]
    }
  }
};

/**
 * Bento Grid 3D Arquitetural em Mosaico — Desktop (12 colunas assimétricas com card central NEO Volt)
 * e Mobile (grade real 2 colunas entrelaçada, 100% CSS leve sem loop JS nem vãos vazios).
 */
export const BentoShowcaseSection: React.FC = () => {
  const { lang } = useLanguage();
  const copy = BENTO_COPY[lang];

  const [activeNicheIdx, setActiveNicheIdx] = useState(0);
  const [enabledMods, setEnabledMods] = useState<boolean[]>([true, true, true]);

  const activeNiche = copy.niches.tabs[activeNicheIdx] || copy.niches.tabs[0];
  const specIcons = [Camera, Mic, FileText, Hand];

  return (
    <section
      id="como-funciona"
      data-testid="bento-showcase-section"
      className="scroll-mt-24 border-t border-[var(--nx-border)] bg-[var(--nx-bg)] py-16 sm:py-24"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-2xl mb-8 sm:mb-12 space-y-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--nx-volt-ink)]">
            <span className="w-2 h-2 rounded-full bg-[#D4FF00] ring-2 ring-[#BDFE01]/40" />
            {copy.eyebrow}
          </span>
          <h2 className="text-[26px] sm:text-4xl font-bold tracking-tight text-[var(--nx-text)] leading-[1.14]">
            {copy.heading}
          </h2>
        </div>

        {/* MOSAICO BENTO 3D REAL: 2 colunas no mobile / 12 colunas assimétricas no desktop */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 lg:auto-rows-[minmax(172px,auto)]">
          {/* 1. RESPOSTA INSTANTÂNEA (Esmeralda 3D — Topo Esquerdo no Desktop / 1 col no Mobile) */}
          <article className="col-span-1 lg:col-span-3 order-2 lg:order-none relative rounded-[24px] p-4 sm:p-5 overflow-hidden bg-gradient-to-br from-[#0F766E] via-[#065F46] to-[#022C22] text-white border border-emerald-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_18px_36px_-16px_rgba(6,95,70,0.55)] flex flex-col justify-between gap-3 group transition-transform duration-300 hover:-translate-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center shadow-md">
                <Zap className="w-4 h-4 text-[#D4FF00]" />
              </span>
              <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                Live
              </span>
            </div>

            <div>
              <div className="text-[32px] sm:text-[38px] font-black tracking-tight leading-none tabular-data text-white drop-shadow-sm">
                {copy.instant.metric}
              </div>
              <div className="text-[11px] font-medium text-emerald-100/80 mt-1">
                {copy.instant.metricLabel}
              </div>
            </div>

            {/* Bolha 3D flutuante */}
            <div className="rounded-2xl rounded-tr-sm bg-white/14 backdrop-blur-sm border border-white/20 px-2.5 py-2 text-[10.5px] sm:text-[11px] font-medium text-white leading-snug shadow-[0_8px_18px_rgba(0,0,0,0.22)]">
              {copy.instant.replyMsg}
            </div>
          </article>

          {/* 2. TODOS OS NICHOS (Superfície Esculpida — Topo Centro no Desktop / 2 cols no Mobile) */}
          <article className="col-span-2 lg:col-span-5 order-3 lg:order-none relative rounded-[24px] p-4 sm:p-5 overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_16px_34px_-18px_rgba(10,10,11,0.18)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_36px_-18px_rgba(0,0,0,0.62)] flex flex-col justify-between gap-3.5 group transition-transform duration-300 hover:-translate-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[16px] sm:text-[18px] font-bold tracking-tight">
                {copy.niches.title}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {copy.niches.tabs.map((tab, idx) => {
                  const selected = idx === activeNicheIdx;
                  return (
                    <button
                      key={tab.label}
                      type="button"
                      onClick={() => setActiveNicheIdx(idx)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all border ${
                        selected
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-12 gap-3 items-center rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border)] p-3 shadow-inner">
              <div className="col-span-7 space-y-0.5 min-w-0">
                <div className="text-[19px] sm:text-[22px] font-black tracking-tight tabular-data text-[var(--nx-text)]">
                  {activeNiche.stat}
                </div>
                <p className="text-[11.5px] sm:text-xs text-[var(--nx-muted)] leading-snug">
                  {activeNiche.detail}
                </p>
              </div>
              <div className="col-span-5 h-[74px] sm:h-[82px] rounded-xl overflow-hidden border border-[var(--nx-border-strong)] shadow-[0_8px_18px_rgba(0,0,0,0.14)] transform transition-transform duration-300 group-hover:scale-[1.03]">
                <img
                  src="https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=500&q=80"
                  alt={activeNiche.label}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </article>

          {/* 3. IA MULTIMODAL REAL (Card Alto Carbono 3D — Direita 2 Linhas no Desktop / 2 cols no Mobile) */}
          <article className="col-span-2 lg:col-span-4 lg:row-span-2 order-5 lg:order-none relative rounded-[24px] p-5 overflow-hidden bg-gradient-to-b from-[#16161B] via-[#0E0E12] to-[#08080A] text-white border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_22px_44px_-18px_rgba(0,0,0,0.72)] flex flex-col justify-between gap-4 group transition-transform duration-300 hover:-translate-y-1">
            {/* Aura sutil no topo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full blur-3xl opacity-25"
              style={{ background: '#D4FF00' }}
            />

            <div className="relative z-10 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D4FF00]/15 border border-[#D4FF00]/30 text-[10.5px] font-bold text-[#D4FF00]">
                <Database className="w-3 h-3" />
                <span>Multimodal</span>
              </div>
              <h3 className="text-[20px] sm:text-[22px] font-extrabold tracking-tight leading-tight text-white">
                {copy.ai.title}
              </h3>
              <p className="text-[12.5px] text-zinc-400 leading-relaxed">
                {copy.ai.subtitle}
              </p>
            </div>

            {/* Moldura 3D estilo scanner de visão + 4 capacidades táteis */}
            <div className="relative z-10 grid grid-cols-2 gap-2.5">
              {copy.ai.specs.map((spec, idx) => {
                const Icon = specIcons[idx] || Camera;
                return (
                  <div
                    key={spec.label}
                    className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex flex-col gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_10px_20px_rgba(0,0,0,0.32)] transition-transform duration-300 group-hover:translate-y-[-2px]"
                  >
                    <span className="w-8 h-8 rounded-xl bg-[#D4FF00]/15 border border-[#D4FF00]/30 text-[#D4FF00] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-xs font-bold text-white leading-tight">{spec.label}</div>
                      <div className="text-[10.5px] text-zinc-400 mt-0.5 leading-snug">
                        {spec.short}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </article>

          {/* 4. PÁGINAS & BIO LINKS (Card Vertical Esculpido — Esquerda 2 Linhas no Desktop / 1 col no Mobile) */}
          <article className="col-span-1 lg:col-span-3 lg:row-span-2 order-4 lg:order-none relative rounded-[24px] p-4 sm:p-5 overflow-hidden bg-gradient-to-b from-[#1E293B] via-[#0F172A] to-[#090D16] text-white border border-sky-400/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_20px_40px_-16px_rgba(15,23,42,0.68)] flex flex-col justify-between gap-4 group transition-transform duration-300 hover:-translate-y-1">
            <div className="space-y-1.5">
              <span className="w-9 h-9 rounded-xl bg-sky-400/15 border border-sky-300/25 text-sky-300 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </span>
              <h3 className="text-[16px] sm:text-[18px] font-bold tracking-tight leading-snug">
                {copy.pages.title}
              </h3>
            </div>

            {/* Mini celular 3D inclinado saindo da base */}
            <div className="rounded-2xl bg-[#0B0B0E] border border-white/15 p-3 space-y-2.5 shadow-[0_16px_30px_rgba(0,0,0,0.55)] transform -rotate-2 group-hover:rotate-0 transition-transform duration-300">
              <div className="flex items-center justify-between text-[9.5px] text-zinc-400 border-b border-white/10 pb-1.5">
                <span className="truncate font-semibold text-zinc-200">{copy.pages.domain}</span>
                <ArrowUpRight className="w-3 h-3 text-[#D4FF00] shrink-0" />
              </div>
              <div className="h-14 rounded-xl overflow-hidden bg-zinc-900">
                <img
                  src="https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=400&q=80"
                  alt="Link Hub NEO"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover opacity-85"
                />
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-[#D4FF00] text-[#09090B] text-[10px] font-extrabold flex items-center justify-between gap-1">
                <span className="truncate">{copy.pages.cta}</span>
                <MessageSquare className="w-3 h-3 shrink-0" />
              </div>
            </div>
          </article>

          {/* 5. CARD CENTRAL HERO DA MARCA NEO (NEO Volt Vibrante — Centro do Mosaico!) */}
          <article className="col-span-2 lg:col-span-5 order-1 lg:order-none relative rounded-[24px] p-5 sm:p-6 overflow-hidden text-[#09090B] border border-[#09090B]/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_42px_-16px_rgba(189,254,1,0.42)] flex flex-col items-center justify-center text-center gap-3 group transition-transform duration-300 hover:-translate-y-1"
            style={{
              background:
                'linear-gradient(135deg, #F4FF5E 0%, #D4FF00 45%, #BDFE01 78%, #E6FF2E 100%)'
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-10 -left-10 w-40 h-40 rounded-full bg-white/30 blur-2xl"
            />
            <div className="relative z-10 px-4 py-2 rounded-2xl bg-[#09090B]/8 border border-[#09090B]/10 shadow-inner">
              <NeoxyLogo variant="lockup" height={24} tone="black" />
            </div>
            <p className="relative z-10 text-[13px] sm:text-[14px] font-bold text-[#09090B]/85 max-w-xs leading-snug">
              {copy.centerTagline}
            </p>
          </article>

          {/* 6. MÓDULOS SOB MEDIDA (Interativo — 1 col no Mobile / 3 cols no Desktop) */}
          <article className="col-span-1 lg:col-span-3 order-2 lg:order-none relative rounded-[24px] p-4 sm:p-5 overflow-hidden bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_16px_32px_-18px_rgba(10,10,11,0.16)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_34px_-18px_rgba(0,0,0,0.6)] flex flex-col justify-between gap-3 group transition-transform duration-300 hover:-translate-y-1">
            <h3 className="text-[15px] sm:text-[16px] font-bold tracking-tight leading-snug">
              {copy.modular.title}
            </h3>

            <div className="space-y-2">
              {copy.modular.items.map((label, idx) => {
                const on = enabledMods[idx] ?? true;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      setEnabledMods((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] transition-colors text-left"
                  >
                    <span className="text-[11px] sm:text-xs font-semibold truncate">{label}</span>
                    <span
                      className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        on
                          ? 'bg-[#D4FF00] justify-end'
                          : 'bg-[var(--nx-border-strong)] justify-start'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-[#09090B] flex items-center justify-center">
                        {on && <Check className="w-2 h-2 text-[#D4FF00]" strokeWidth={3} />}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </article>

          {/* 7. TRÁFEGO & CONVERSÃO EM CARD 3D EMPILHADO (Âmbar Dourado / Carbono — Base Direita 6 cols no Desktop / 1 col? 2 cols no Mobile!) */}
          <article className="col-span-1 lg:col-span-6 order-4 lg:order-none relative rounded-[24px] p-4 sm:p-5 overflow-hidden bg-gradient-to-br from-[#F59E0B] via-[#D97706] to-[#B45309] text-[#09090B] border border-amber-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_20px_40px_-16px_rgba(217,119,6,0.48)] flex flex-col justify-between gap-3.5 group transition-transform duration-300 hover:-translate-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] sm:text-[18px] font-extrabold tracking-tight text-white drop-shadow-sm leading-snug">
                {copy.traffic.title}
              </h3>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/20 text-white text-[11px] font-semibold">
                <Monitor className="w-3.5 h-3.5" />
                <Smartphone className="w-3.5 h-3.5" />
                <span>{copy.traffic.syncLabel}</span>
              </span>
            </div>

            {/* Card 3D empilhado (efeito físico de cartões com contador + gráfico) */}
            <div className="relative pt-2">
              <div
                aria-hidden="true"
                className="absolute inset-x-3 top-0 h-5 rounded-t-2xl bg-white/45 transform -rotate-1"
              />
              <div className="relative rounded-2xl bg-white text-[#09090B] p-3 sm:p-4 shadow-[0_12px_26px_rgba(0,0,0,0.22)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] sm:text-[11px] font-semibold text-zinc-500">
                    {copy.traffic.visitsLabel}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[24px] sm:text-[32px] font-black tracking-tight tabular-data leading-none">
                      1.420
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10.5px] font-extrabold tabular-data shadow-sm">
                      <TrendingUp className="w-3 h-3" />
                      {copy.traffic.growthLabel}
                    </span>
                  </div>
                </div>

                {/* Mini gráfico de barras */}
                <div className="flex items-end gap-1.5 h-10 sm:h-12 w-full sm:w-36 shrink-0">
                  {[38, 52, 46, 68, 62, 84, 100].map((pct, i) => (
                    <span
                      key={i}
                      style={{ height: `${pct}%` }}
                      className={`flex-1 rounded-t-md ${
                        i === 6 ? 'bg-[#09090B]' : 'bg-zinc-200'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
};

export default BentoShowcaseSection;
