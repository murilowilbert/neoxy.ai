import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CalendarDays, Check } from 'lucide-react';
import { BENTO_GRADIENTS } from './bentoCardTheme';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const CALENDAR_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const SCAN_SEQUENCE = [10, 12, 14, 17, 18, 18, 18];

export const BentoAgendaCard: React.FC = () => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % SCAN_SEQUENCE.length);
    }, 850);
    return () => window.clearInterval(id);
  }, []);

  const activeDay = SCAN_SEQUENCE[stepIdx];
  const isConfirmed = activeDay === 18 && stepIdx >= 4;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.agenda }}
      className="nx-bento-lit relative md:col-span-7 rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 overflow-hidden md:overflow-visible min-h-[222px] text-[#0A0A0B] z-20"
    >
      {/* Texto à esquerda */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.14 }}
        className="relative z-10 space-y-2 max-w-[260px]"
      >
        <h3 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06]">
          Agenda
        </h3>
        <p className="text-[13.5px] sm:text-[14px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Horários preenchidos e confirmados automaticamente, sem sua equipe perder tempo no celular.
        </p>
      </motion.div>

      {/* Mini Agenda NEO inclinada transpassando a borda superior-direita do card rosa */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, rotate: 8 }}
        whileInView={{ opacity: 1, scale: 1, rotate: 5 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, delay: 0.2 }}
        className="relative z-30 w-full sm:w-[252px] shrink-0 sm:-mr-6 sm:-mt-9 sm:mb-1 rounded-2xl bg-white border border-black/10 p-3.5 shadow-[0_20px_42px_rgba(10,10,11,0.18)] select-none"
      >
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-1.5">
            <span className="w-6 h-6 rounded-lg bg-[#0A0A0B] text-[#D4FF00] flex items-center justify-center">
              <CalendarDays className="w-3.5 h-3.5" />
            </span>
            <span className="text-[11.5px] font-bold text-[#0A0A0B]">Agenda NEO</span>
          </div>
          <span className="text-[10px] font-semibold text-zinc-500 tabular-data">Dez · 2026</span>
        </div>

        <div className="grid grid-cols-7 gap-1 mb-1">
          {WEEKDAYS.map((w, i) => (
            <span key={`${w}-${i}`} className="text-center text-[9px] font-bold text-zinc-400">
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {CALENDAR_DAYS.map((day) => {
            const isCurrent = day === activeDay;
            const isBooked = day === 18 && isConfirmed;
            return (
              <div
                key={day}
                className={`h-6 rounded-md text-[10px] font-bold tabular-data flex items-center justify-center transition-all duration-300 ${
                  isBooked
                    ? 'bg-[#0A0A0B] text-[#D4FF00] scale-110 shadow-sm'
                    : isCurrent
                    ? 'bg-[#F78EB5]/45 text-[#0A0A0B] ring-1 ring-[#0A0A0B]/40 scale-105'
                    : 'text-zinc-700 bg-zinc-100/75'
                }`}
              >
                {day}
              </div>
            );
          })}
        </div>

        <div className="mt-2.5 h-7 relative overflow-hidden">
          <AnimatePresence mode="wait">
            {isConfirmed ? (
              <motion.div
                key="confirmed"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
                className="h-7 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 text-[10px] font-bold flex items-center justify-between"
              >
                <span className="inline-flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  Dia 18 · 15:00 confirmado
                </span>
                <span className="text-[9px] font-semibold">Auto</span>
              </motion.div>
            ) : (
              <motion.div
                key="scanning"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="h-7 px-2.5 rounded-lg bg-zinc-100 text-zinc-600 text-[10px] font-semibold flex items-center justify-between"
              >
                <span>Buscando melhor horário...</span>
                <span className="tabular-data font-bold text-[#0A0A0B]">Dia {activeDay}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default BentoAgendaCard;
