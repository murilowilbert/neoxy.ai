import React from 'react';
import { motion } from 'motion/react';
import { Lock } from 'lucide-react';
import { BENTO_GRADIENTS } from './bentoCardTheme';

const ECOSYSTEM_MINI_CARDS = ['#C2DC9A', '#F78EB5', '#FCE078', '#C6F826'] as const;

export const BentoLandingPageCard: React.FC = () => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="nx-bento-lit relative md:col-span-5 grid grid-cols-1 sm:grid-cols-2 rounded-3xl p-0 overflow-hidden min-h-[232px] sm:h-[232px] text-[#0A0A0B] z-20"
    >
      {/* Metade esquerda (50%): cor oficial do card com título e subtítulo */}
      <div
        style={{ background: BENTO_GRADIENTS.landingPage }}
        className="p-6 sm:p-7 flex flex-col justify-center space-y-2.5"
      >
        <h3 className="text-[26px] sm:text-[30px] font-bold tracking-tight leading-[1.05] text-[#0A0A0B]">
          Landing Page
        </h3>
        <p className="text-[13px] sm:text-[13.5px] text-[#0A0A0B]/80 leading-relaxed font-medium">
          Sites rápidos e persuasivos feitos para transformar visitantes em clientes.
        </p>
      </div>

      {/* Metade direita (50%): janela de navegador edge-to-edge com página NEO em rolagem contínua */}
      <div
        aria-label="Preview animado da Landing Page NEO no navegador"
        className="relative flex flex-col bg-[#F6F6F4] border-t sm:border-t-0 sm:border-l border-black/10 h-[190px] sm:h-full overflow-hidden select-none shadow-[inset_8px_0_16px_rgba(10,10,11,0.05)]"
      >
        {/* Barra superior do navegador */}
        <div className="h-8 bg-[#EAEAE6] border-b border-black/8 px-3 flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#FF5F56]" />
            <span className="w-2 h-2 rounded-full bg-[#FFBD2E]" />
            <span className="w-2 h-2 rounded-full bg-[#27C93F]" />
          </div>
          <div className="flex-1 max-w-[140px] h-5 rounded-md bg-white/95 border border-black/8 px-2 flex items-center gap-1.5 text-[9px] font-semibold text-zinc-600 truncate">
            <Lock className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
            <span className="truncate">useneo.tech</span>
          </div>
        </div>

        {/* Viewport com rolagem contínua suave */}
        <div
          className="flex-1 relative overflow-hidden bg-[#F6F6F4]"
          style={{
            backgroundImage: 'radial-gradient(rgba(10,10,11,0.04) 1px, transparent 1px)',
            backgroundSize: '12px 12px',
          }}
        >
          <div className="absolute inset-x-0 top-0 nx-bento-marquee-up p-2.5 space-y-2.5">
            {[0, 1].map((dup) => (
              <div key={dup} className="space-y-2.5">
                {/* Mini Navbar */}
                <div className="h-5 rounded-full bg-white border border-black/8 px-2.5 flex items-center justify-between shadow-sm">
                  <span className="text-[7.5px] font-extrabold tracking-tight text-[#0A0A0B]">NEO</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[6.5px] font-bold">
                    Solicitar
                  </span>
                </div>

                {/* Mini Hero */}
                <div className="rounded-xl bg-white border border-black/8 p-2.5 space-y-1.5 shadow-sm">
                  <div className="text-[9.5px] font-extrabold text-[#0A0A0B] leading-tight">
                    Sites que convertem e IA 24h
                  </div>
                  <p className="text-[7.5px] text-zinc-500 leading-snug">
                    Experiência rápida no celular, links na bio e atendimento automático.
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[6.5px] font-bold">
                    Começar agora
                  </span>
                </div>

                {/* Card escuro de Performance */}
                <div className="rounded-xl bg-[#0A0A0B] text-white p-2.5 space-y-1.5">
                  <div className="text-[6.5px] font-extrabold tracking-wider text-[#D4FF00]">
                    PERFORMANCE EM PRODUÇÃO
                  </div>
                  <div className="text-[8.5px] font-bold leading-snug">
                    Design sob medida focado em resultado.
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    <div className="rounded-lg bg-white/5 border border-white/10 p-1.5">
                      <div className="text-[8.5px] font-extrabold text-[#D4FF00] tabular-data">0,9s</div>
                      <div className="text-[6px] text-zinc-400">Resposta</div>
                    </div>
                    <div className="rounded-lg bg-white/5 border border-white/10 p-1.5">
                      <div className="text-[8.5px] font-extrabold text-white tabular-data">+38%</div>
                      <div className="text-[6px] text-zinc-400">Conversão</div>
                    </div>
                    <div className="rounded-lg bg-white/5 border border-white/10 p-1.5">
                      <div className="text-[8.5px] font-extrabold text-[#D4FF00] tabular-data">24/7</div>
                      <div className="text-[6px] text-zinc-400">Ativo</div>
                    </div>
                  </div>
                </div>

                {/* Faixa de 4 mini blocos coloridos do ecossistema */}
                <div className="grid grid-cols-4 gap-1">
                  {ECOSYSTEM_MINI_CARDS.map((color, idx) => (
                    <div
                      key={`${dup}-eco-${idx}`}
                      style={{ backgroundColor: color }}
                      className="h-7 rounded-lg border border-black/8"
                    />
                  ))}
                </div>

                {/* Bloco escuro de planos */}
                <div className="rounded-xl bg-[#0E0E10] text-white p-2.5 space-y-1.5">
                  <div className="text-[8px] font-bold">Planos para escalar</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-9 rounded-lg bg-white/5 border border-white/10 p-1.5 flex flex-col justify-between">
                      <span className="text-[6px] text-zinc-400">Essencial</span>
                      <span className="h-1.5 w-8 rounded-full bg-zinc-700" />
                    </div>
                    <div className="h-9 rounded-lg bg-[#171E08] border border-[#D4FF00] p-1.5 flex flex-col justify-between">
                      <span className="text-[6px] font-bold text-[#D4FF00]">Pro IA</span>
                      <span className="h-1.5 w-8 rounded-full bg-[#D4FF00]" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default BentoLandingPageCard;
