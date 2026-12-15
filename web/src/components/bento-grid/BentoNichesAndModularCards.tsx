import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useBentoInView } from './useBentoVisibility';
import {
  BarChart2,
  Bell,
  Briefcase,
  Calendar,
  Camera,
  CreditCard,
  FileText,
  Layers,
  Mic,
  Radio,
  Repeat,
  Tag,
  Users,
  Zap
} from 'lucide-react';
import { BENTO_GRADIENTS } from './bentoCardTheme';

const NICHE_ITEMS = [
  {
    name: 'Restaurante',
    img: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Clínica',
    img: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Comércio',
    img: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Pet Shop',
    img: 'https://images.unsplash.com/photo-1583511655857-d19b40a7a54e?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Barbearia',
    img: 'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Escritório',
    img: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Estética',
    img: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=400&q=75'
  },
  {
    name: 'Delivery',
    img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=75'
  }
] as const;

/**
 * Card 9 — Feito para qualquer nicho (#B5F2B8)
 * Cards internos 100% fotografia full-bleed com apenas uma legenda limpa em branco.
 * Alinhado no mesmo eixo diagonal (-14deg) e mesma velocidade (22s) que a coluna esquerda do Card 10 abaixo.
 */
export const BentoNichesCard: React.FC = () => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.niches }}
      className="nx-bento-lit relative md:col-span-5 rounded-3xl p-6 sm:p-7 flex items-end justify-between gap-4 overflow-hidden min-h-[232px] text-[#0A0A0B]"
    >
      {/* Texto à esquerda na base */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.14 }}
        className="relative z-20 space-y-1.5 max-w-[180px]"
      >
        <h3 className="text-[26px] sm:text-[28px] font-bold tracking-tight leading-[1.05]">
          Feito para qualquer nicho
        </h3>
        <p className="text-[12.5px] text-[#0A0A0B]/75 leading-snug font-medium">
          Do balcão ao consultório, adaptado ao jeito que sua empresa vende.
        </p>
      </motion.div>

      {/* Coluna inclinada (-14deg) colinear com a coluna esquerda do Card 10 abaixo */}
      <div
        aria-label="Nichos atendidos pela NEO"
        className="absolute right-3 md:right-auto md:left-[228px] lg:left-[256px] -top-12 -bottom-12 w-[158px] md:w-[172px] lg:w-[186px] select-none pointer-events-none"
        style={{ transform: 'rotate(-14deg)' }}
      >
        <div className="nx-bento-marquee-up flex flex-col gap-3">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex flex-col gap-3">
              {NICHE_ITEMS.map((niche) => (
                <div
                  key={`${dup}-${niche.name}`}
                  className="relative h-[106px] rounded-2xl overflow-hidden bg-zinc-900 shadow-[0_10px_22px_rgba(10,10,11,0.16)] ring-1 ring-black/10"
                >
                  <img
                    src={niche.img}
                    alt={niche.name}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  {/* Scrim suave apenas na base para leitura impecável da legenda branca */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                  />
                  <span className="absolute left-3 bottom-2.5 text-[12px] font-bold text-white tracking-tight drop-shadow-sm">
                    {niche.name}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
};

interface ModularFeatureItem {
  id: string;
  title: string;
  benefit: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MODULAR_COL_LEFT: ModularFeatureItem[] = [
  { id: 'photos', title: 'Ler fotos', benefit: 'Identifica produtos na hora', icon: Camera },
  { id: 'services', title: 'Serviços', benefit: 'Tabela por porte ou pacote', icon: Briefcase },
  { id: 'audio', title: 'Ler áudios', benefit: 'Entende voz naturalmente', icon: Mic },
  { id: 'online', title: 'Sempre Online', benefit: 'Presença ativa 24h por dia', icon: Radio },
  { id: 'followup', title: 'Follow-up', benefit: 'Retoma clientes sem resposta', icon: Repeat },
  { id: 'payments', title: 'Pagamentos', benefit: 'Gera link e baixa via PIX', icon: CreditCard },
  { id: 'crm', title: 'CRM Leads', benefit: 'Classifica contatos por funil', icon: Users },
  { id: 'speed', title: 'Respostas 0,9s', benefit: 'Atendimento instantâneo', icon: Zap }
];

const MODULAR_COL_RIGHT: ModularFeatureItem[] = [
  { id: 'pdf', title: 'PDF & PIX', benefit: 'Lê comprovantes e boletos', icon: FileText },
  { id: 'agenda', title: 'Agenda', benefit: 'Confirma horários sozinho', icon: Calendar },
  { id: 'prices', title: 'Preços', benefit: 'Sincronizado com estoque', icon: Tag },
  { id: 'catalog', title: 'Catálogo', benefit: 'Envia fotos reais no chat', icon: Camera },
  { id: 'coupons', title: 'Cupons', benefit: 'Aplica descontos automáticos', icon: Tag },
  { id: 'alerts', title: 'Notificações', benefit: 'Lembra horários e boletos', icon: Bell },
  { id: 'reports', title: 'Relatórios', benefit: 'Insights de conversão e pico', icon: BarChart2 },
  { id: 'channels', title: 'Multi-canais', benefit: 'WhatsApp e Links integrados', icon: Layers }
];

const ALL_MODULAR_IDS = [...MODULAR_COL_LEFT, ...MODULAR_COL_RIGHT].map((m) => m.id);

const ModularMiniCard: React.FC<{ item: ModularFeatureItem; enabled: boolean }> = ({
  item,
  enabled
}) => {
  const Icon = item.icon;
  return (
    <div
      className={`rounded-2xl bg-white px-4 py-3 border shadow-[0_10px_22px_rgba(10,10,11,0.09)] flex items-center justify-between gap-2.5 transition-colors duration-300 ${
        enabled ? 'border-emerald-500/35' : 'border-black/5'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-300 ${
            enabled
              ? 'bg-[#0A0A0B] text-[#D4FF00]'
              : 'bg-zinc-100 text-zinc-600'
          }`}
        >
          <Icon className="w-4 h-4" />
        </span>
        <div className="min-w-0 leading-tight">
          <div className="text-[12.5px] font-bold text-[#0A0A0B] truncate">{item.title}</div>
          <div className="text-[10.5px] text-zinc-500 truncate mt-0.5">{item.benefit}</div>
        </div>
      </div>

      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 items-center rounded-full shrink-0 transition-colors duration-300 ${
          enabled ? 'bg-emerald-500' : 'bg-zinc-300'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-300 ${
            enabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </div>
  );
};

/**
 * Card 10 — Plataforma Modular (#FCA982)
 * Coluna esquerda sobe na EXATA mesma linha diagonal (-14deg) e velocidade em px/s que o Card 9 acima;
 * cards internos maiores preenchendo 100% da área direita sem sobras vazias.
 */
export const BentoModularCard: React.FC = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(cardRef);
  const [toggleStates, setToggleStates] = useState<Record<string, boolean>>({
    photos: true,
    services: true,
    audio: false,
    online: true,
    followup: true,
    payments: true,
    crm: false,
    speed: true,
    pdf: true,
    agenda: true,
    prices: false,
    catalog: true,
    coupons: true,
    alerts: false,
    reports: true,
    channels: true
  });

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => {
      const pick = ALL_MODULAR_IDS[Math.floor(Math.random() * ALL_MODULAR_IDS.length)];
      setToggleStates((prev) => ({ ...prev, [pick]: !prev[pick] }));
    }, 1650);
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.modular }}
      className="nx-bento-lit relative md:col-span-9 rounded-3xl p-6 sm:p-7 flex flex-col justify-end md:justify-center overflow-hidden min-h-[268px] md:min-h-[248px] text-[#0A0A0B]"
    >
      {/* Copy persuasiva à esquerda */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.14 }}
        className="relative z-20 space-y-2 max-w-[210px]"
      >
        <h3 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06]">
          Plataforma Modular
        </h3>
        <p className="text-[13.5px] sm:text-[14px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Ative apenas os recursos que fazem sentido hoje e ligue novos módulos conforme o negócio cresce.
        </p>
      </motion.div>

      {/* Duas colunas inclinadas (-14deg) preenchendo toda a direita e alinhadas ao Card 9 */}
      <div
        aria-label="Módulos ativáveis na plataforma NEO"
        className="hidden md:grid grid-cols-2 gap-3.5 absolute md:left-[248px] lg:left-[274px] xl:left-[282px] -top-14 -bottom-14 md:w-[374px] lg:w-[492px] xl:w-[610px] select-none pointer-events-none"
        style={{ transform: 'rotate(-14deg)' }}
      >
        {/* Coluna esquerda: sobe na mesma linha e mesma velocidade em px/s do Card 9 */}
        <div className="nx-bento-marquee-up flex flex-col gap-3.5">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex flex-col gap-3.5">
              {MODULAR_COL_LEFT.map((item) => (
                <ModularMiniCard
                  key={`${dup}-${item.id}`}
                  item={item}
                  enabled={Boolean(toggleStates[item.id])}
                />
              ))}
            </div>
          ))}
        </div>

        {/* Coluna direita: desce na mesma velocidade */}
        <div className="nx-bento-marquee-down flex flex-col gap-3.5">
          {[0, 1].map((dup) => (
            <div key={dup} className="flex flex-col gap-3.5">
              {MODULAR_COL_RIGHT.map((item) => (
                <ModularMiniCard
                  key={`${dup}-${item.id}`}
                  item={item}
                  enabled={Boolean(toggleStates[item.id])}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Grade compacta 60fps no Mobile (< md) */}
      <div className="md:hidden mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 select-none">
        {MODULAR_COL_LEFT.slice(0, 2)
          .concat(MODULAR_COL_RIGHT.slice(0, 2))
          .map((item) => (
            <ModularMiniCard
              key={item.id}
              item={item}
              enabled={Boolean(toggleStates[item.id])}
            />
          ))}
      </div>
    </motion.div>
  );
};
