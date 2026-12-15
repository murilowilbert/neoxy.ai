import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CalendarDays, Check, Clock } from 'lucide-react';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView } from './useBentoVisibility';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const CALENDAR_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const SCAN_SEQUENCE = [10, 12, 14, 17, 18, 18, 18];

interface DayAppointment {
  label: string;
  items: { time: string; title: string; tag: string; confirmed?: boolean }[];
}

const DAY_APPOINTMENTS: Record<number, DayAppointment> = {
  10: {
    label: '10 Dez',
    items: [
      { time: '09:30', title: 'Consulta — Marina S.', tag: 'Lotado' },
      { time: '14:00', title: 'Retorno — Lucas R.', tag: 'Lotado' },
      { time: '16:30', title: 'Avaliação — Beatriz', tag: 'Lotado' },
    ],
  },
  12: {
    label: '12 Dez',
    items: [
      { time: '10:00', title: 'Avaliação — Carla M.', tag: 'Lotado' },
      { time: '14:30', title: 'Sessão — Diego L.', tag: 'Lotado' },
      { time: '16:30', title: 'Atendimento — Pedro', tag: 'Lotado' },
    ],
  },
  14: {
    label: '14 Dez',
    items: [
      { time: '11:00', title: 'Procedimento — Ana B.', tag: 'Lotado' },
      { time: '15:00', title: 'Retorno — Camila P.', tag: 'Lotado' },
      { time: '17:00', title: 'Sessão — Rafael G.', tag: 'Lotado' },
    ],
  },
  17: {
    label: '17 Dez',
    items: [
      { time: '08:30', title: 'Check-in — Júlia F.', tag: 'Lotado' },
      { time: '11:30', title: 'Visita — Henrique C.', tag: 'Lotado' },
      { time: '15:30', title: 'Retorno — Bruno T.', tag: 'Ocupado' },
    ],
  },
  18: {
    label: '18 Dez',
    items: [
      { time: '10:30', title: 'Revisão — Gabriel A.', tag: 'OK' },
      { time: '13:00', title: 'Alinhamento — Sofia N.', tag: 'OK' },
      { time: '15:00', title: 'Agendamento IA', tag: 'Auto', confirmed: true },
    ],
  },
};

export const BentoAgendaCard: React.FC = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(cardRef);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % SCAN_SEQUENCE.length);
    }, 1200);
    return () => window.clearInterval(id);
  }, [inView]);

  const activeDay = SCAN_SEQUENCE[stepIdx];
  const isConfirmed = activeDay === 18 && stepIdx >= 4;
  const dayData = DAY_APPOINTMENTS[activeDay] ?? DAY_APPOINTMENTS[10];

  return (
    <motion.div
      ref={cardRef}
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
        className="relative z-10 space-y-2 max-w-[195px]"
      >
        <h3 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06]">
          Agenda
        </h3>
        <p className="text-[13.5px] sm:text-[14px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Horários preenchidos e confirmados automaticamente, sem sua equipe perder tempo no celular.
        </p>
      </motion.div>

      {/* Conjunto com 2 cards gêmeos preenchidos e inclinados em direções opostas */}
      <div className="relative flex items-start justify-end w-full sm:w-auto shrink-0 select-none">
        {/* Card de trás (z-20): mesmo tamanho do Agenda NEO, todo conteúdo alinhado à esquerda visível */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, rotate: -9 }}
          whileInView={{ opacity: 1, scale: 1, rotate: -5.5 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, delay: 0.16 }}
          className="hidden sm:flex flex-col justify-between relative z-20 w-[244px] min-h-[256px] shrink-0 -mr-[76px] -mt-5 rounded-2xl bg-white/95 backdrop-blur-sm border border-black/10 p-3.5 shadow-[0_16px_32px_rgba(10,10,11,0.14)]"
        >
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0A0A0B]">
                <span className="w-5 h-5 rounded-md bg-zinc-100 text-[#0A0A0B] flex items-center justify-center">
                  <Clock className="w-3 h-3 text-zinc-600" />
                </span>
                Horários
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-[#F78EB5]/30 text-[#0A0A0B] text-[9.5px] font-bold tabular-data">
                {dayData.label}
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={activeDay}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="space-y-1.5 pr-12"
              >
                {dayData.items.map((item) => {
                  const highlight = item.confirmed && isConfirmed;
                  return (
                    <div
                      key={`${activeDay}-${item.time}`}
                      className={`rounded-xl px-2.5 py-1.5 border transition-colors ${
                        highlight
                          ? 'bg-[#0A0A0B] text-white border-[#0A0A0B]'
                          : 'bg-zinc-50 text-[#0A0A0B] border-black/5'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[9.5px] font-bold tabular-data ${
                            highlight ? 'text-[#D4FF00]' : 'text-zinc-500'
                          }`}
                        >
                          {item.time}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold leading-none ${
                            highlight
                              ? 'bg-[#D4FF00] text-[#0A0A0B]'
                              : 'bg-zinc-200/80 text-zinc-600'
                          }`}
                        >
                          {item.tag}
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold truncate mt-0.5">
                        {item.title}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-2 h-7 px-2.5 rounded-lg bg-zinc-100 text-[10px] font-semibold text-zinc-600 flex items-center gap-1.5 pr-12">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isConfirmed ? 'bg-emerald-500' : 'bg-[#F78EB5]'}`} />
            <span className="truncate">
              {isConfirmed ? 'Novo horário encaixado' : 'Agenda sincronizada · IA'}
            </span>
          </div>
        </motion.div>

        {/* Mini Agenda NEO à frente (z-30) inclinada transpassando a borda superior-direita */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, rotate: 8 }}
          whileInView={{ opacity: 1, scale: 1, rotate: 5 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, delay: 0.2 }}
          className="relative z-30 w-full sm:w-[244px] shrink-0 sm:-mr-6 sm:-mt-9 sm:mb-1 rounded-2xl bg-white border border-black/10 p-3.5 shadow-[0_20px_42px_rgba(10,10,11,0.18)]"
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
      </div>
    </motion.div>
  );
};

export default BentoAgendaCard;
