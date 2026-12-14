import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { AnimatePresence, motion } from 'motion/react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import { WhatsAppBrandIcon } from '../WhatsAppContactPickerPopover';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { createRemindersLockScreenTexture } from './bentoTextures';
import { useBentoInView, useIsBentoMobile } from './useBentoVisibility';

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
 * Cena 3D estática (frameloop="demand") do iPhone em Titânio Claro para o Card 6 (Lembretes),
 * visto quase de frente (~6°) com corte na borda direita e na base fiel à Imagem 3.
 */
const RemindersPhoneScene: React.FC = () => {
  const screenTex = useMemo(() => createRemindersLockScreenTexture(), []);

  useEffect(() => {
    return () => {
      screenTex.dispose();
    };
  }, [screenTex]);

  return (
    <>
      <ambientLight intensity={0.68} />
      <directionalLight position={[-5, 5, 5]} intensity={1.25} color="#ffffff" />
      <directionalLight position={[4, 5, 4]} intensity={0.85} color="#F8FAFC" />
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.45}
          color="#ffffff"
          position={[-3.2, 2.6, 4]}
          rotation={[0, 0.5, -0.4]}
          scale={[1.8, 5.8, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#F1F5F9"
          position={[0, 6, 2]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[8, 4, 1]}
        />
      </Environment>

      <group position={[0.38, -2.42, 0]} rotation={[0, Math.PI, 0]}>
        <IPhone15ProMesh
          texture={screenTex}
          rotation={[0, 0, 0]}
          scale={42.5}
          chassisColor="#E2E8E2"
          lightFrame
          shadowOffset={[-0.008, -0.006, 0.012]}
          shadowOpacity={0.44}
        />
      </group>
    </>
  );
};

/**
 * Card 6 — Lembretes (#B8C9D9)
 * iPhone 3D em Titânio Claro quase de frente (~6°), cortado à direita e na base (fiel à Imagem 3),
 * exibindo 09:41 + Dynamic Island nítidos com apenas o balão de notificação WhatsApp transpassando.
 */
export const BentoRemindersCard: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(containerRef);
  const isMobile = useIsBentoMobile();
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
      ref={containerRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.reminders }}
      className="nx-bento-lit relative md:col-span-3 rounded-3xl p-5 sm:p-6 pb-3.5 flex flex-col justify-between gap-4 overflow-hidden md:overflow-visible min-h-[286px] text-[#0A0A0B] z-20"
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

      {/* Camada recortada (overflow-hidden): iPhone 3D real no Desktop ou mockup leve no Mobile */}
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none select-none z-10"
      >
        {!isMobile ? (
          <div
            className="absolute inset-x-0 bottom-0 h-[186px]"
            style={{ filter: 'drop-shadow(0 12px 20px rgba(10, 10, 11, 0.18))' }}
          >
            {inView && (
              <Canvas
                dpr={[1, 2]}
                frameloop="demand"
                camera={{ position: [0, 0, 3.6], fov: 32 }}
                gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
                style={{ background: 'transparent' }}
              >
                <Suspense fallback={null}>
                  <RemindersPhoneScene />
                </Suspense>
              </Canvas>
            )}
          </div>
        ) : (
          <div className="absolute left-5 -right-12 bottom-0 h-[156px] rounded-tl-[32px] bg-[#141417] p-[5px] pb-0 pr-0 ring-2 ring-[#DCE3DC] shadow-[-6px_-6px_20px_rgba(10,10,11,0.14)]">
            <div
              className="w-full h-full rounded-tl-[27px] relative overflow-hidden"
              style={{
                background:
                  'radial-gradient(circle at 22% 18%, #E0F2FE 0%, #93C5FD 38%, #60A5FA 64%, #1E3A5F 100%)'
              }}
            >
              <div
                className="absolute -top-6 right-8 w-36 h-36 rounded-full blur-2xl opacity-70"
                style={{ background: 'radial-gradient(circle, #FEF3C7 0%, #FDBA74 52%, transparent 72%)' }}
              />
              <div className="relative z-10 flex items-center gap-6 pt-3 pl-5">
                <span className="text-[11px] font-bold tracking-tight text-[#0A0A0B] tabular-data">
                  09:41
                </span>
                <span className="w-[56px] h-[15px] rounded-full bg-[#09090B] shadow-sm flex items-center justify-end pr-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1C2744]" />
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Camada livre (z-30): notificação abaixo da Dynamic Island com borda do iPhone centralizada entre borda do card e balão */}
      <div className="relative z-30 mt-auto pt-[92px] pb-0.5 ml-4 sm:ml-4 md:ml-4 -mr-3 md:-mr-12 lg:-mr-14 select-none">
        <div className="relative h-[96px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: -18, scale: 0.92, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 12, scale: 0.95, filter: 'blur(3px)' }}
              transition={{ type: 'spring', stiffness: 360, damping: 26, mass: 0.85 }}
              className="rounded-[20px] bg-white/95 backdrop-blur-xl px-4 py-3.5 shadow-[0_16px_34px_rgba(10,10,11,0.20)] border border-white/85"
            >
              <div className="flex items-center justify-between gap-1.5 mb-1">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="w-5 h-5 rounded-[6px] bg-[#25D366] text-white flex items-center justify-center shrink-0">
                    <WhatsAppBrandIcon className="w-3 h-3" />
                  </span>
                  <span className="text-[12px] font-bold text-[#0A0A0B] truncate">
                    {current.title}
                  </span>
                </span>
                <span className="text-[10px] font-medium text-zinc-500 shrink-0">
                  {current.time}
                </span>
              </div>
              <p className="text-[12px] text-zinc-700 leading-snug line-clamp-2 font-medium">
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
