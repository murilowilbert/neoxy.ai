import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Wifi } from 'lucide-react';
import { WhatsAppBrandIcon } from '../WhatsAppContactPickerPopover';
import { BENTO_GRADIENTS } from './bentoCardTheme';

const REMINDER_NOTIFICATIONS = [
  {
    id: 'invoice',
    title: 'WhatsApp · Financeiro',
    time: 'agora',
    body: 'Seu boleto vence hoje. Clique para pagar via PIX em 10s.'
  },
  {
    id: 'confirm',
    title: 'WhatsApp · Agenda',
    time: 'agora',
    body: 'Podemos confirmar seu horário amanhã às 14h30?'
  },
  {
    id: 'booked',
    title: 'WhatsApp · Confirmado',
    time: 'agora',
    body: 'Está agendado! Endereço e lembrete automático enviados.'
  }
] as const;

/**
 * Card 6 — Lembretes (#B8C9D9)
 * Smartphone meio cortado no canto inferior direito (com wallpaper iOS original e luminoso)
 * e balão de notificação WhatsApp iOS transpassando completamente a borda direita do card.
 */
export const BentoRemindersCard: React.FC = () => {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % REMINDER_NOTIFICATIONS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  const current = REMINDER_NOTIFICATIONS[idx];

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.reminders }}
      className="nx-bento-lit relative md:col-span-3 rounded-3xl p-5 sm:p-6 pb-3.5 flex flex-col justify-between gap-4 overflow-hidden md:overflow-visible min-h-[272px] text-[#0A0A0B] z-20"
    >
      {/* Texto persuasivo no topo */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.18 }}
        className="relative z-20 space-y-1.5"
      >
        <h3 className="text-[24px] sm:text-[26px] font-bold tracking-tight leading-tight">
          Lembretes
        </h3>
        <p className="text-[12.5px] sm:text-[13px] text-[#0A0A0B]/78 leading-snug font-medium">
          Reduza faltas e inadimplência com avisos automáticos de horários e cobranças.
        </p>
      </motion.div>

      {/* Camada recortada (overflow-hidden): topo do iPhone cortado rente à base com barra iOS completa */}
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none select-none z-10"
      >
        <div className="absolute left-3.5 right-3.5 bottom-0 h-[148px] rounded-t-[32px] bg-[#141417] p-[5px] pb-0 ring-2 ring-[#DCE3DC] shadow-[0_-8px_24px_rgba(10,10,11,0.12)]">
          {/* Wallpaper original luminoso estilo iOS (mesh aurora azul-gelo + reflexo dourado suave) */}
          <div
            className="w-full h-full rounded-t-[27px] relative overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at 22% 18%, #E0F2FE 0%, #93C5FD 38%, #60A5FA 64%, #1E3A5F 100%)'
            }}
          >
            {/* Camada orgânica de ondas de luz estilo wallpaper iOS */}
            <div
              className="absolute -top-6 right-8 w-36 h-36 rounded-full blur-2xl opacity-70"
              style={{ background: 'radial-gradient(circle, #FEF3C7 0%, #FDBA74 52%, transparent 72%)' }}
            />
            <div
              className="absolute bottom-0 left-4 w-44 h-24 rounded-full blur-2xl opacity-60"
              style={{ background: 'radial-gradient(circle, #BAE6FD 0%, #38BDF8 58%, transparent 75%)' }}
            />

            {/* Barra de status iOS autêntica em grid de 3 colunas: horário | Dynamic Island | sinal + Wi-Fi + bateria */}
            <div className="relative z-10 grid grid-cols-[1fr_auto_1fr] items-center pt-2.5 px-3.5">
              <span className="text-[10px] font-bold tracking-tight text-[#0A0A0B] tabular-data">
                09:41
              </span>

              <span className="w-[52px] h-[14px] rounded-full bg-[#09090B] mx-auto shadow-sm flex items-center justify-end pr-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#1C2744]" />
              </span>

              <div className="flex items-center justify-end gap-1 text-[#0A0A0B]">
                <span className="flex items-end gap-[1.5px] h-[9px]">
                  <span className="w-[2px] h-[3px] rounded-full bg-[#0A0A0B]" />
                  <span className="w-[2px] h-[5px] rounded-full bg-[#0A0A0B]" />
                  <span className="w-[2px] h-[7px] rounded-full bg-[#0A0A0B]" />
                  <span className="w-[2px] h-[9px] rounded-full bg-[#0A0A0B]" />
                </span>
                <Wifi className="w-[10.5px] h-[10.5px] stroke-[2.4]" />
                <span className="inline-flex items-center gap-[1px]">
                  <span className="w-[16px] h-[8.5px] rounded-[2.5px] border border-[#0A0A0B]/85 p-[1px] flex items-center">
                    <span className="w-[82%] h-full rounded-[1px] bg-[#0A0A0B]" />
                  </span>
                  <span className="w-[1.5px] h-[4px] rounded-r-full bg-[#0A0A0B]/70" />
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Camada livre (z-30): APENAS o balão de notificação WhatsApp iOS transpassa pela direita, mais baixo para não colidir com a Dynamic Island */}
      <div className="relative z-30 mt-auto pt-[62px] pb-0.5 md:-mr-10 lg:-mr-12 select-none">
        <div className="relative h-[80px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: -18, scale: 0.92, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 12, scale: 0.95, filter: 'blur(3px)' }}
              transition={{ type: 'spring', stiffness: 360, damping: 26, mass: 0.85 }}
              className="rounded-2xl bg-white/95 backdrop-blur-xl px-3 py-2.5 shadow-[0_14px_30px_rgba(10,10,11,0.18)] border border-white/80"
            >
              <div className="flex items-center justify-between gap-1.5 mb-0.5">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="w-4 h-4 rounded-[5px] bg-[#25D366] text-white flex items-center justify-center shrink-0">
                    <WhatsAppBrandIcon className="w-2.5 h-2.5" />
                  </span>
                  <span className="text-[10.5px] font-bold text-[#0A0A0B] truncate">
                    {current.title}
                  </span>
                </span>
                <span className="text-[9px] font-medium text-zinc-500 shrink-0">
                  {current.time}
                </span>
              </div>
              <p className="text-[10.5px] text-zinc-700 leading-snug line-clamp-2 font-medium">
                {current.body}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
};

export default BentoRemindersCard;
