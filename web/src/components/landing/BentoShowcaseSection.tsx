import React, { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useSpring, type MotionValue } from 'motion/react';
import {
  Check,
  ArrowUpRight,
  Globe,
  Smartphone,
  Monitor,
  Camera,
  Mic,
  FileText,
  Database,
  Hand
} from 'lucide-react';
import { useLanguage, type Language } from '../LanguageProvider';
import NeoxyLogo from '../NeoxyLogo';
import ElasticCarousel from '../mobile/ElasticCarousel';

interface BentoCopy {
  eyebrow: string;
  heading: string;
  niches: {
    title: string;
    body: string;
    tabs: Array<{ label: string; stat: string; detail: string }>;
  };
  instant: {
    title: string;
    body: string;
    metric: string;
    metricLabel: string;
    userMsg: string;
    replyMsg: string;
  };
  traffic: {
    title: string;
    body: string;
    visitsLabel: string;
    conversionLabel: string;
  };
  pages: {
    title: string;
    body: string;
    domain: string;
    links: string[];
  };
  modular: {
    title: string;
    body: string;
    items: string[];
  };
  anywhere: {
    title: string;
    body: string;
    syncLabel: string;
  };
  ai: {
    title: string;
    body: string;
    specs: Array<{ label: string; desc: string }>;
  };
}

const BENTO_COPY: Record<Language, BentoCopy> = {
  pt: {
    eyebrow: 'Como funciona',
    heading: 'Estrutura pensada para vender, atender e operar sem ruído.',
    niches: {
      title: 'Para comércios de todos os nichos',
      body: 'Varejo, clínicas, pet shops, oficinas, escritórios e marcas digitais. Cada operação usa o vocabulário e as regras do próprio negócio.',
      tabs: [
        { label: 'Varejo', stat: '8.000+ itens', detail: 'Consulta preço, foto e estoque real no balcão' },
        { label: 'Clínicas', stat: 'Agenda 24h', detail: 'Marcação de horários e lembretes de retorno' },
        { label: 'Pet Shop', stat: 'Por porte', detail: 'Preços por porte e aviso de pronto para retirada' },
        { label: 'Escritórios', stat: 'PDF e PIX', detail: 'Recebe boletos, comprovantes e organiza demandas' },
        { label: 'Oficinas', stat: 'OS 4 etapas', detail: 'Vistoria, orçamento e acompanhamento automático' }
      ]
    },
    instant: {
      title: 'Atendimento instantâneo',
      body: 'Retorno natural em segundos no WhatsApp, Instagram e e-mail, sem deixar o cliente esperando.',
      metric: '2,4s',
      metricLabel: 'tempo médio de resposta',
      userMsg: 'Tem disponibilidade para hoje à tarde?',
      replyMsg: 'Temos horário às 15h30 e às 17h. Qual prefere reservar?'
    },
    traffic: {
      title: 'Dados de tráfego',
      body: 'Acompanhe cliques na landing page, links da bio, conversas resolvidas e demandas sem cadastro.',
      visitsLabel: 'Visitas (7d)',
      conversionLabel: 'Conversão'
    },
    pages: {
      title: 'Páginas atrativas',
      body: 'Landing pages rápidas e agregadores de links feitos na identidade exata da sua marca.',
      domain: 'neoxy.link/suamarca',
      links: ['Chamar no WhatsApp', 'Ver catálogo de serviços', 'Localização no Maps']
    },
    modular: {
      title: 'Personalização modular',
      body: 'Ligue apenas o que faz sentido hoje e ative novos módulos conforme a operação cresce.',
      items: ['IA para WhatsApp', 'IA para Instagram', 'IA para E-mail', 'Catálogo e Estoque', 'Agenda e OS']
    },
    anywhere: {
      title: 'Acesse de qualquer lugar',
      body: 'Painel web sincronizado no computador e no celular para acompanhar conversas e assumir em 1 clique.',
      syncLabel: 'Sincronizado em tempo real'
    },
    ai: {
      title: 'IA de ponta para o seu negócio',
      body: 'Sem respostas genéricas nem invenção de preços. A inteligência opera estritamente sobre o seu catálogo, agenda e documentos reais.',
      specs: [
        { label: 'Visão de fotos', desc: 'Identifica peças e produtos enviados pelo cliente' },
        { label: 'Áudios nativos', desc: 'Entende mensagens de voz no ritmo natural' },
        { label: 'Leitura de PDF e PIX', desc: 'Extrai valor, vencimento e pagador' },
        { label: 'Estoque blindado', desc: 'Responde apenas com itens cadastrados' },
        { label: 'Controle humano', desc: 'Pausa a IA em qualquer chat com 1 clique' }
      ]
    }
  },
  en: {
    eyebrow: 'How it works',
    heading: 'Engineered to convert, reply, and operate without friction.',
    niches: {
      title: 'Built for every business niche',
      body: 'Retail, clinics, pet care, workshops, offices, and digital brands—each speaking your exact language.',
      tabs: [
        { label: 'Retail', stat: '8,000+ SKUs', detail: 'Live pricing, photos, and stock verification' },
        { label: 'Clinics', stat: '24/7 Booking', detail: 'Automated scheduling and recall reminders' },
        { label: 'Pet Care', stat: 'Tiered pricing', detail: 'Size-based pricing and pickup notifications' },
        { label: 'Offices', stat: 'PDF & Receipts', detail: 'Extracts invoices, slips, and organizes requests' },
        { label: 'Workshops', stat: '4-step orders', detail: 'Intake inspection, quotes, and status updates' }
      ]
    },
    instant: {
      title: 'Instant response',
      body: 'Natural replies in seconds across WhatsApp, Instagram, and email so leads never cool down.',
      metric: '2.4s',
      metricLabel: 'average reply time',
      userMsg: 'Do you have availability this afternoon?',
      replyMsg: 'We have openings at 3:30 PM and 5:00 PM. Which works best?'
    },
    traffic: {
      title: 'Traffic analytics',
      body: 'Track landing page visits, bio link clicks, AI resolution rates, and unmet demand live.',
      visitsLabel: 'Visits (7d)',
      conversionLabel: 'Conversion'
    },
    pages: {
      title: 'High-impact pages',
      body: 'Fast landing pages and branded bio link hubs tailored to your visual identity.',
      domain: 'neoxy.link/yourbrand',
      links: ['Message on WhatsApp', 'Browse services', 'Open on Maps']
    },
    modular: {
      title: 'Modular setup',
      body: 'Turn on only the tools you need today and add new channels as you expand.',
      items: ['WhatsApp AI', 'Instagram AI', 'Email AI', 'Catalog & Stock', 'Schedule & Orders']
    },
    anywhere: {
      title: 'Access from anywhere',
      body: 'Responsive web hub synced across desktop and mobile to monitor chats and step in with 1 click.',
      syncLabel: 'Synced in real time'
    },
    ai: {
      title: 'Cutting-edge AI for your business',
      body: 'Zero fabricated prices or robotic scripts. Intelligence grounded strictly in your real catalog, calendar, and documents.',
      specs: [
        { label: 'Photo vision', desc: 'Identifies parts and items from customer photos' },
        { label: 'Voice messages', desc: 'Understands audio notes naturally' },
        { label: 'PDF & receipts', desc: 'Extracts amounts, dates, and payers' },
        { label: 'Grounded stock', desc: 'Quotes only verified catalog items' },
        { label: 'Human handoff', desc: 'Pause AI on any chat in 1 click' }
      ]
    }
  },
  es: {
    eyebrow: 'Cómo funciona',
    heading: 'Estructura pensada para vender, atender y operar sin fricción.',
    niches: {
      title: 'Para comercios de todos los rubros',
      body: 'Tiendas, clínicas, veterinarias, talleres, oficinas y marcas digitales con las reglas propias de tu negocio.',
      tabs: [
        { label: 'Comercio', stat: '8.000+ ítems', detail: 'Consulta precios, fotos y stock real al instante' },
        { label: 'Clínicas', stat: 'Agenda 24h', detail: 'Reserva de turnos y recordatorios de retorno' },
        { label: 'Pet Shop', stat: 'Por tamaño', detail: 'Tarifas por porte y aviso automático de retiro' },
        { label: 'Oficinas', stat: 'PDF y Pagos', detail: 'Lee comprobantes, facturas y ordena pedidos' },
        { label: 'Talleres', stat: 'OS 4 etapas', detail: 'Revisión de entrada, presupuesto y avisos' }
      ]
    },
    instant: {
      title: 'Atención instantánea',
      body: 'Respuestas naturales en segundos en WhatsApp, Instagram y correo, sin hacer esperar al cliente.',
      metric: '2,4s',
      metricLabel: 'tiempo medio de respuesta',
      userMsg: '¿Tienen disponibilidad para hoy a la tarde?',
      replyMsg: 'Tenemos lugar a las 15:30 y a las 17:00. ¿Cuál prefieres?'
    },
    traffic: {
      title: 'Datos de tráfico',
      body: 'Mide clics en tu landing page, links de bio, conversaciones resueltas y demanda insatisfecha.',
      visitsLabel: 'Visitas (7d)',
      conversionLabel: 'Conversión'
    },
    pages: {
      title: 'Páginas atractivas',
      body: 'Landing pages veloces y agregadores de links diseñados con la identidad exacta de tu marca.',
      domain: 'neoxy.link/tumarca',
      links: ['Escribir por WhatsApp', 'Ver catálogo', 'Ubicación en Maps']
    },
    modular: {
      title: 'Personalización modular',
      body: 'Activa solo lo que necesitas hoy y suma canales a medida que crece tu empresa.',
      items: ['IA para WhatsApp', 'IA para Instagram', 'IA para Correo', 'Catálogo y Stock', 'Agenda y OS']
    },
    anywhere: {
      title: 'Accede desde cualquier lugar',
      body: 'Panel web sincronizado en computadora y móvil para seguir chats y asumir en 1 clic.',
      syncLabel: 'Sincronizado en vivo'
    },
    ai: {
      title: 'IA de punta para tu negocio',
      body: 'Sin respuestas robóticas ni precios inventados. Opera estrictamente sobre tu catálogo, agenda y documentos reales.',
      specs: [
        { label: 'Visión de fotos', desc: 'Identifica piezas enviadas por el cliente' },
        { label: 'Audios nativos', desc: 'Entiende notas de voz con naturalidad' },
        { label: 'Lectura de PDF', desc: 'Extrae montos, vencimientos y datos' },
        { label: 'Stock real', desc: 'Cotiza solo ítems registrados' },
        { label: 'Control humano', desc: 'Pausa la IA en cualquier chat en 1 clic' }
      ]
    }
  }
};

interface BentoCellProps {
  children: React.ReactNode;
  className?: string;
  progress: MotionValue<number>;
  range: [number, number];
  dark?: boolean;
  disableMotion?: boolean;
}

const BentoCell: React.FC<BentoCellProps> = ({
  children,
  className = '',
  progress,
  range,
  dark = false,
  disableMotion = false
}) => {
  const y = useTransform(progress, range, [18, 0]);
  const opacity = useTransform(progress, [range[0], Math.min(1, range[0] + 0.16)], [0.85, 1]);
  const scale = useTransform(progress, range, [0.985, 1]);

  return (
    <motion.article
      style={disableMotion ? undefined : { y, opacity, scale }}
      className={`group relative rounded-[22px] sm:rounded-[24px] p-4 sm:p-7 flex flex-col justify-between h-full transition-colors duration-300 ${
        dark
          ? 'bg-[#0B0B0E] text-white border border-white/12 hover:border-[#D4FF00]/45 shadow-[0_18px_38px_-18px_rgba(0,0,0,0.48)]'
          : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-text)]/30 shadow-[0_12px_28px_-18px_rgba(10,10,11,0.14)]'
      } ${className}`}
    >
      {children}
    </motion.article>
  );
};

export const BentoShowcaseSection: React.FC = () => {
  const { lang } = useLanguage();
  const copy = BENTO_COPY[lang];
  const sectionRef = useRef<HTMLElement>(null);

  const [activeNicheIdx, setActiveNicheIdx] = useState(0);
  const [enabledMods, setEnabledMods] = useState<boolean[]>([true, true, true, true, false]);
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start']
  });

  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.3 });
  const chartScale = useTransform(smooth, [0.18, 0.55], [0.2, 1]);
  const deviceFloat = useTransform(smooth, [0.35, 0.8], [10, -8]);

  const activeNiche = copy.niches.tabs[activeNicheIdx] || copy.niches.tabs[0];
  const specIcons = [Camera, Mic, FileText, Database, Hand];

  return (
    <section
      id="como-funciona"
      ref={sectionRef}
      data-testid="bento-showcase-section"
      className="scroll-mt-24 border-t border-[var(--nx-border)] bg-[var(--nx-bg)] py-14 sm:py-24"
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

        {/* Bento Grid Arquitetural no desktop (12 cols) / Carrossel iOS compacto e uniforme no mobile */}
        <ElasticCarousel
          desktopClassName="grid-cols-1 md:grid-cols-12 gap-5 items-stretch"
          itemClassName="w-[88%] sm:w-[72%]"
          gap={12}
          testId="landing-bento-carousel"
          ariaLabel="Recursos da plataforma NEO"
        >
          {/* ROW 1 — Card 1: Para comércios de todos os nichos (7 cols) */}
          <BentoCell
            className="md:col-span-7 gap-4 sm:gap-6"
            progress={smooth}
            range={[0.02, 0.28]}
            disableMotion={isMobileViewport}
          >
            <div className="space-y-1.5 sm:space-y-2 max-w-lg">
              <h3 className="text-[18px] sm:text-[22px] font-bold tracking-tight leading-snug">
                {copy.niches.title}
              </h3>
              <p className="text-[13px] sm:text-sm text-[var(--nx-muted)] leading-relaxed">
                {copy.niches.body}
              </p>
            </div>

            <div className="space-y-3 sm:space-y-4">
              {/* Seletor interativo de nichos */}
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {copy.niches.tabs.map((tab, idx) => {
                  const selected = idx === activeNicheIdx;
                  return (
                    <button
                      key={tab.label}
                      type="button"
                      onClick={() => setActiveNicheIdx(idx)}
                      className={`px-3 sm:px-3.5 py-1.5 rounded-full text-[11.5px] sm:text-xs font-semibold transition-all border ${
                        selected
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Painel contextual limpo do nicho selecionado (lado a lado também no mobile) */}
              <div className="grid grid-cols-12 gap-3 sm:gap-4 items-center rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border)] p-3 sm:p-4">
                <div className="col-span-7 space-y-0.5 sm:space-y-1 min-w-0">
                  <div className="text-base sm:text-lg font-bold tracking-tight text-[var(--nx-text)] tabular-data">
                    {activeNiche.stat}
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[var(--nx-muted)] leading-snug sm:leading-relaxed">
                    {activeNiche.detail}
                  </p>
                </div>
                <div className="col-span-5 h-20 sm:h-24 rounded-xl overflow-hidden border border-[var(--nx-border)]">
                  <img
                    src="https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=600&q=80"
                    alt={activeNiche.label}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
              </div>
            </div>
          </BentoCell>

          {/* ROW 1 — Card 2: Atendimento instantâneo (5 cols) */}
          <BentoCell
            className="md:col-span-5 gap-4 sm:gap-6"
            progress={smooth}
            range={[0.06, 0.32]}
            disableMotion={isMobileViewport}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 sm:space-y-2">
                <h3 className="text-[18px] sm:text-[22px] font-bold tracking-tight leading-snug">
                  {copy.instant.title}
                </h3>
                <p className="text-[13px] sm:text-sm text-[var(--nx-muted)] leading-relaxed">
                  {copy.instant.body}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 sm:space-y-3">
              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl sm:text-4xl font-bold tracking-tight tabular-data text-[var(--nx-text)]">
                  {copy.instant.metric}
                </span>
                <span className="text-xs font-medium text-[var(--nx-subtle)]">
                  {copy.instant.metricLabel}
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border)] p-3 sm:p-3.5 space-y-2 transition-transform duration-300 group-hover:-translate-y-1">
                <div className="max-w-[88%] rounded-2xl rounded-tl-sm px-3 py-2 text-[11.5px] sm:text-xs bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-text)]">
                  {copy.instant.userMsg}
                </div>
                <div className="ml-auto max-w-[90%] rounded-2xl rounded-tr-sm px-3 py-2 text-[11.5px] sm:text-xs font-medium bg-[#005C4B] text-white">
                  {copy.instant.replyMsg}
                </div>
              </div>
            </div>
          </BentoCell>

          {/* ROW 2 — Card 3: Dados de tráfego (4 cols) */}
          <BentoCell
            className="md:col-span-4 gap-4 sm:gap-5"
            progress={smooth}
            range={[0.14, 0.42]}
            disableMotion={isMobileViewport}
          >
            <div className="space-y-1.5">
              <h3 className="text-[18px] sm:text-lg font-bold tracking-tight leading-snug">
                {copy.traffic.title}
              </h3>
              <p className="text-[13px] sm:text-[13.5px] text-[var(--nx-muted)] leading-relaxed">
                {copy.traffic.body}
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border)] p-3.5 sm:p-4 space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div>
                  <div className="text-[11px] text-[var(--nx-subtle)]">{copy.traffic.visitsLabel}</div>
                  <div className="text-lg font-bold tabular-data">1.420</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[var(--nx-subtle)]">{copy.traffic.conversionLabel}</div>
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-data">
                    +38%
                  </div>
                </div>
              </div>

              <div className="flex items-end gap-1.5 h-16 sm:h-20 pt-2">
                {[38, 52, 46, 68, 61, 84, 100].map((pct, i) => (
                  <motion.div
                    key={i}
                    style={{
                      height: `${pct}%`,
                      scaleY: isMobileViewport ? 1 : chartScale,
                      transformOrigin: 'bottom'
                    }}
                    className={`flex-1 rounded-t-md ${
                      i === 6
                        ? 'bg-[#D4FF00] border border-[#09090B]/15'
                        : 'bg-[var(--nx-border-strong)]'
                    }`}
                  />
                ))}
              </div>
            </div>
          </BentoCell>

          {/* ROW 2 — Card 4: Páginas atrativas (4 cols) */}
          <BentoCell
            className="md:col-span-4 gap-4 sm:gap-5"
            progress={smooth}
            range={[0.18, 0.46]}
            disableMotion={isMobileViewport}
          >
            <div className="space-y-1.5">
              <h3 className="text-[18px] sm:text-lg font-bold tracking-tight leading-snug">
                {copy.pages.title}
              </h3>
              <p className="text-[13px] sm:text-[13.5px] text-[var(--nx-muted)] leading-relaxed">
                {copy.pages.body}
              </p>
            </div>

            <div className="rounded-2xl bg-[#0B0B0E] text-white border border-white/10 p-3.5 sm:p-4 space-y-2.5 sm:space-y-3 transition-transform duration-300 group-hover:-translate-y-1 shadow-lg">
              <div className="flex items-center justify-between text-[11px] text-zinc-400 pb-2 border-b border-white/10">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200 truncate">
                  <Globe className="w-3.5 h-3.5 text-[#D4FF00] shrink-0" />
                  {copy.pages.domain}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </div>
              <div className="space-y-1.5">
                {copy.pages.links.map((label, idx) => (
                  <div
                    key={label}
                    className={`px-3 py-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-between ${
                      idx === 0
                        ? 'bg-[#D4FF00] text-[#09090B]'
                        : 'bg-white/[0.06] text-zinc-200 border border-white/10'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </BentoCell>

          {/* ROW 2 — Card 5: Personalização modular (4 cols, interativo) */}
          <BentoCell
            className="md:col-span-4 gap-4 sm:gap-5"
            progress={smooth}
            range={[0.22, 0.5]}
            disableMotion={isMobileViewport}
          >
            <div className="space-y-1.5">
              <h3 className="text-[18px] sm:text-lg font-bold tracking-tight leading-snug">
                {copy.modular.title}
              </h3>
              <p className="text-[13px] sm:text-[13.5px] text-[var(--nx-muted)] leading-relaxed">
                {copy.modular.body}
              </p>
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              {copy.modular.items.map((label, idx) => {
                const on = enabledMods[idx] ?? true;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() =>
                      setEnabledMods((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                    }
                    className="w-full flex items-center justify-between px-3 py-1.5 sm:py-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] transition-colors text-left"
                  >
                    <span className="text-xs font-semibold text-[var(--nx-text)]">{label}</span>
                    <span
                      className={`w-8 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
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
          </BentoCell>

          {/* ROW 3 — Card 6: Acesse de qualquer lugar (5 cols) */}
          <BentoCell
            className="md:col-span-5 gap-4 sm:gap-6"
            progress={smooth}
            range={[0.28, 0.58]}
            disableMotion={isMobileViewport}
          >
            <div className="space-y-1.5">
              <h3 className="text-[18px] sm:text-xl font-bold tracking-tight leading-snug">
                {copy.anywhere.title}
              </h3>
              <p className="text-[13px] sm:text-sm text-[var(--nx-muted)] leading-relaxed">
                {copy.anywhere.body}
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border)] p-3.5 sm:p-4">
              <div className="flex items-center justify-between text-[11px] font-medium text-[var(--nx-subtle)] mb-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {copy.anywhere.syncLabel}
                </span>
                <span className="inline-flex items-center gap-2 text-[var(--nx-muted)]">
                  <Monitor className="w-3.5 h-3.5" />
                  <Smartphone className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-end">
                <div className="col-span-8 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] p-2.5 sm:p-3 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <NeoxyLogo variant="wordmark" height={11} />
                    <span className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="h-10 rounded-lg bg-[var(--nx-surface-alt)] p-2 flex flex-col justify-between">
                      <span className="w-6 h-1 rounded bg-[var(--nx-subtle)]/40" />
                      <span className="text-[10px] font-bold tabular-data">94%</span>
                    </div>
                    <div className="h-10 rounded-lg bg-[var(--nx-volt-surface)] border border-[var(--nx-volt-border)] p-2 flex flex-col justify-between">
                      <span className="w-8 h-1 rounded bg-[var(--nx-volt-ink)]/40" />
                      <span className="text-[10px] font-bold tabular-data text-[var(--nx-volt-ink)]">
                        24h
                      </span>
                    </div>
                  </div>
                </div>

                <motion.div
                  style={isMobileViewport ? undefined : { y: deviceFloat }}
                  className="col-span-4 rounded-2xl bg-[#0B0B0E] border border-zinc-700 p-2 sm:p-2.5 text-white shadow-xl space-y-2"
                >
                  <div className="w-6 h-1 rounded-full bg-zinc-700 mx-auto" />
                  <div className="h-7 rounded-lg bg-[#D4FF00] text-[#09090B] text-[9px] font-bold flex items-center justify-center">
                    Painel
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded bg-zinc-800" />
                    <div className="h-1.5 w-2/3 rounded bg-zinc-800" />
                  </div>
                </motion.div>
              </div>
            </div>
          </BentoCell>

          {/* ROW 3 — Card 7: IA de ponta para o seu negócio (7 cols, grade 2x2 compacta no mobile!) */}
          <BentoCell
            className="md:col-span-7 gap-4 sm:gap-6"
            progress={smooth}
            range={[0.32, 0.62]}
            dark
            disableMotion={isMobileViewport}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 sm:space-y-2 max-w-lg">
                <h3 className="text-[18px] sm:text-2xl font-bold tracking-tight text-white leading-snug">
                  {copy.ai.title}
                </h3>
                <p className="text-[13px] sm:text-sm text-zinc-400 leading-relaxed">{copy.ai.body}</p>
              </div>
              <div className="hidden sm:flex w-12 h-12 rounded-2xl nx-volt-badge items-center justify-center shrink-0">
                <NeoxyLogo variant="cube" height={24} tone="black" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {copy.ai.specs.map((spec, idx) => {
                const Icon = specIcons[idx] || Database;
                return (
                  <div
                    key={spec.label}
                    className={`rounded-xl sm:rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 sm:p-3.5 flex items-start gap-2 sm:gap-3 ${
                      idx === 4 ? 'col-span-2' : ''
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#D4FF00] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[11px] sm:text-xs font-bold text-white leading-snug">
                        {spec.label}
                      </div>
                      <div className="text-[10.5px] sm:text-[11.5px] text-zinc-400 mt-0.5 leading-snug line-clamp-2">
                        {spec.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </BentoCell>
        </ElasticCarousel>
      </div>
    </section>
  );
};

export default BentoShowcaseSection;
