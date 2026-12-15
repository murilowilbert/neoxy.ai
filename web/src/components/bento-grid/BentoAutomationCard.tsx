import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCheck, ChevronLeft, Phone, Video } from 'lucide-react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import {
  type AutomationClientProfile,
  createAutomationScreenTexture,
  createWhatsAppBubbleTexture
} from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoCanvasLifecycle, useIsBentoMobile } from './useBentoVisibility';

interface AutomationConversation extends AutomationClientProfile {
  id: string;
  badge: string;
  msg1: { text: string[]; time: string };
  msg2: { text: string[]; time: string };
  msg3: { text: string[]; time: string };
}

const AUTOMATION_CONVERSATIONS: AutomationConversation[] = [
  {
    id: 'lucas',
    name: 'Lucas Ferreira',
    initials: 'LF',
    avatarUrl:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#475569', '#1E293B'],
    badge: 'IA · 0,9s',
    msg1: { text: ['Oi! Qual o valor e tem', 'horário ainda hoje?'], time: '14:32' },
    msg2: {
      text: ['Olá! O serviço sai por R$ 149.', 'Tenho às 16h e 17h30 –', 'qual fica melhor pra você?'],
      time: '14:32 ✓✓'
    },
    msg3: { text: ['Perfeito! Pode reservar', 'às 16h então.'], time: '14:33' }
  },
  {
    id: 'camila',
    name: 'Camila Mendes',
    initials: 'CM',
    avatarUrl:
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#7C3AED', '#4C1D95'],
    badge: 'IA · 0,8s',
    msg1: { text: ['Boa noite! O combo smash', 'tá com frete grátis hoje?'], time: '19:14' },
    msg2: {
      text: ['Oi Camila! Tá sim, sai por R$ 49,90', 'com batata. Posso mandar no', 'seu endereço cadastrado?'],
      time: '19:14 ✓✓'
    },
    msg3: { text: ['Pode mandar! Pago no Pix.'], time: '19:15' }
  },
  {
    id: 'rafael',
    name: 'Rafael Costa',
    initials: 'RC',
    avatarUrl:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#0F766E', '#115E59'],
    badge: 'IA · 0,7s',
    msg1: { text: ['Fala! Tem vaga pra corte', 'e barba amanhã cedo?'], time: '10:05' },
    msg2: {
      text: ['Tenho às 9h30 e 11h com o', 'Thiago. Qual horário eu já', 'travo pra você?'],
      time: '10:05 ✓✓'
    },
    msg3: { text: ['Trava às 9h30, valeu!'], time: '10:06' }
  }
];

const CYCLE_SEC = 7.5;

/**
 * Cena 3D leve do Card 1 (Automação):
 * - iPhone 3D em Titânio Claro com balanço lateral suave contínuo (pausado fora da viewport);
 * - Tela WhatsApp iOS Dark fiel (wallpaper doodle, header e barra inferior) rotacionando 3 clientes;
 * - Balões planos autênticos do WhatsApp sem espessura 3D pesada, saindo suavemente fora da borda.
 */
const AutomationPhoneScene: React.FC = () => {
  const phoneGroupRef = useRef<THREE.Group>(null);
  const b1Ref = useRef<THREE.Mesh>(null);
  const b2Ref = useRef<THREE.Mesh>(null);
  const b3Ref = useRef<THREE.Mesh>(null);
  const b1MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const b2MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const b3MatRef = useRef<THREE.MeshBasicMaterial>(null);

  const [convIdx, setConvIdx] = useState(0);
  const lastIdxRef = useRef(0);

  const convAssets = useMemo(
    () =>
      AUTOMATION_CONVERSATIONS.map((c) => ({
        screenTex: createAutomationScreenTexture(c),
        b1Tex: createWhatsAppBubbleTexture({
          sender: 'client',
          text: c.msg1.text,
          time: c.msg1.time
        }),
        b2Tex: createWhatsAppBubbleTexture({
          sender: 'ai',
          text: c.msg2.text,
          time: c.msg2.time,
          badge: c.badge
        }),
        b3Tex: createWhatsAppBubbleTexture({
          sender: 'client',
          text: c.msg3.text,
          time: c.msg3.time
        })
      })),
    []
  );

  useEffect(() => {
    return () => {
      convAssets.forEach((asset) => {
        asset.screenTex.dispose();
        asset.b1Tex.dispose();
        asset.b2Tex.dispose();
        asset.b3Tex.dispose();
      });
    };
  }, [convAssets]);

  useEffect(() => {
    if (b1MatRef.current) b1MatRef.current.needsUpdate = true;
    if (b2MatRef.current) b2MatRef.current.needsUpdate = true;
    if (b3MatRef.current) b3MatRef.current.needsUpdate = true;
  }, [convIdx]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();

    // Rotaciona suavemente entre os 3 clientes na janela apagada de transição (7.5s)
    const nextIdx = Math.floor(t / CYCLE_SEC) % AUTOMATION_CONVERSATIONS.length;
    if (nextIdx !== lastIdxRef.current) {
      lastIdxRef.current = nextIdx;
      setConvIdx(nextIdx);
    }

    // Balanço suave e sutil do celular inclinando de um lado para o outro
    const sway = Math.sin(t * 0.65);
    if (phoneGroupRef.current) {
      phoneGroupRef.current.rotation.y = Math.PI + sway * 0.14;
      phoneGroupRef.current.rotation.z = -sway * 0.032;
      phoneGroupRef.current.rotation.x = -0.02 + Math.cos(t * 0.45) * 0.01;
    }

    const cycle = t % CYCLE_SEC;
    const animateFlatBubble = (
      mesh: THREE.Mesh | null,
      mat: THREE.MeshBasicMaterial | null,
      startSec: number,
      baseY: number,
      baseZ: number
    ) => {
      if (!mesh || !mat) return;
      const elapsed = cycle - startSec;
      let ease = 0;
      if (elapsed >= 0 && cycle <= 7.05) {
        const p = Math.min(1, elapsed / 0.38);
        ease = 1 - Math.pow(1 - p, 3);
      } else if (cycle > 7.05 && cycle < 7.45) {
        ease = Math.max(0, 1 - (cycle - 7.05) / 0.4);
      }
      mat.opacity = ease;
      mesh.position.y = baseY - (1 - ease) * 0.008;
      mesh.position.z = baseZ;
    };

    animateFlatBubble(b1Ref.current, b1MatRef.current, 0.25, 0.0395, -0.0086);
    animateFlatBubble(b2Ref.current, b2MatRef.current, 1.15, 0.017, -0.0096);
    animateFlatBubble(b3Ref.current, b3MatRef.current, 2.25, -0.0055, -0.0086);
  });

  const activeAsset = convAssets[convIdx];

  return (
    <>
      <ambientLight intensity={0.68} />
      <directionalLight position={[-6, 5, 4]} intensity={1.3} color="#ffffff" />
      <directionalLight position={[4, 6, 3]} intensity={0.78} color="#F8FAFC" />
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.0}
          color="#ffffff"
          position={[-2.6, 3.0, 4.4]}
          rotation={[0.2, 0.48, -0.5]}
          scale={[1.6, 6.5, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#F1F5F9"
          position={[0, 6, 2]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[8, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#E2E8F0"
          position={[5, 1, 2]}
          rotation={[0, -Math.PI / 2.6, 0]}
          scale={[2.4, 5.8, 1]}
        />
      </Environment>

      <group ref={phoneGroupRef} position={[-0.04, -1.08, 0]} rotation={[-0.02, Math.PI, 0]}>
        <IPhone15ProMesh
          texture={activeAsset.screenTex}
          rotation={[0, 0, 0]}
          scale={24.4}
          chassisColor="#E2E8E2"
          lightFrame
          screenGloss
          shadowOffset={[-0.01, -0.007, 0.013]}
          shadowOpacity={0.62}
        >
          <mesh ref={b1Ref} position={[0.004, 0.0395, -0.0086]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.064, 0.0185]} />
            <meshBasicMaterial
              ref={b1MatRef}
              map={activeAsset.b1Tex}
              transparent
              opacity={0}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          <mesh ref={b2Ref} position={[-0.009, 0.017, -0.0096]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.068, 0.0245]} />
            <meshBasicMaterial
              ref={b2MatRef}
              map={activeAsset.b2Tex}
              transparent
              opacity={0}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          <mesh ref={b3Ref} position={[0.004, -0.0055, -0.0086]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.062, 0.0185]} />
            <meshBasicMaterial
              ref={b3MatRef}
              map={activeAsset.b3Tex}
              transparent
              opacity={0}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </IPhone15ProMesh>
      </group>
    </>
  );
};

export const BentoAutomationCard: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { hasMounted, inView } = useBentoCanvasLifecycle(containerRef);
  const isMobile = useIsBentoMobile();
  const [mobileConvIdx, setMobileConvIdx] = useState(0);

  useEffect(() => {
    if (!isMobile || !inView) return;
    const id = window.setInterval(() => {
      setMobileConvIdx((prev) => (prev + 1) % AUTOMATION_CONVERSATIONS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [isMobile, inView]);

  const activeMobileConv = AUTOMATION_CONVERSATIONS[mobileConvIdx];

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.automation }}
      className="nx-bento-lit relative md:col-span-5 md:row-span-2 rounded-3xl p-5 sm:p-6 flex flex-col justify-between overflow-visible min-h-[450px] md:min-h-[496px] text-[#0A0A0B] z-20"
    >
      {/* Texto nítido no topo esquerdo */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.1 }}
        className="relative z-30 space-y-1.5 max-w-[400px]"
      >
        <h3 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06] text-[#0A0A0B]">
          Automação
        </h3>
        <p className="text-[13.5px] sm:text-[14px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Transforme mensagens em vendas no piloto automático com IA humanizada 24h no WhatsApp e Instagram.
        </p>
      </motion.div>

      {/* Desktop: iPhone 3D real com balanço suave, WhatsApp Dark fiel e 3 clientes rotativos */}
      {!isMobile ? (
        <div
          aria-label="Demonstração 3D de atendimento automático com IA no WhatsApp"
          style={{ clipPath: 'inset(-40px -40px 0px -40px round 0 0 24px 24px)' }}
          className="absolute inset-0 z-20 pointer-events-none select-none"
        >
          <div className="absolute inset-y-0 -left-6 -right-6">
            {hasMounted && (
              <Canvas
                dpr={[1, 1.5]}
                frameloop={inView ? 'always' : 'demand'}
                camera={{ position: [0, 0.02, 5.1], fov: 35 }}
                gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
                style={{ background: 'transparent' }}
              >
                <Suspense fallback={null}>
                  <AutomationPhoneScene />
                </Suspense>
              </Canvas>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-20 mt-4 mx-auto w-[258px] select-none" style={{ perspective: '950px' }}>
          <motion.div
            animate={inView ? { rotateZ: [-1.4, 1.4, -1.4] } : { rotateZ: -1 }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            className="rounded-[32px] p-[3px] bg-gradient-to-br from-[#F1F5EE] via-[#CBD4C8] to-[#9AA598] shadow-[0_18px_36px_rgba(0,0,0,0.22)]"
          >
            <div className="rounded-[29px] bg-[#09090B] p-1">
              <div
                className="rounded-[25px] bg-[#0B141A] px-3 pt-2.5 pb-3.5 space-y-2.5 overflow-visible"
                style={{
                  backgroundImage: 'radial-gradient(rgba(233,237,239,0.05) 1px, transparent 1px)',
                  backgroundSize: '14px 14px'
                }}
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold text-white tabular-data">09:41</span>
                  <div className="w-14 h-3.5 rounded-full bg-black" />
                  <span className="text-[9px] text-white/80 font-semibold">5G</span>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeMobileConv.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-2.5"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ChevronLeft className="w-3.5 h-3.5 text-white shrink-0" />
                        <img
                          src={activeMobileConv.avatarUrl}
                          alt={activeMobileConv.name}
                          className="w-6 h-6 rounded-full object-cover ring-1 ring-white/20 shrink-0"
                        />
                        <div className="leading-tight min-w-0">
                          <div className="text-[11px] font-bold text-white truncate">
                            {activeMobileConv.name}
                          </div>
                          <div className="text-[9px] text-emerald-400">online</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-white/85 shrink-0">
                        <Video className="w-3 h-3" />
                        <Phone className="w-3 h-3" />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="mx-auto w-fit px-2 py-0.5 rounded bg-[#182229] text-[8.5px] text-[#8696A0] font-semibold">
                        Hoje
                      </div>
                      <div className="mr-4 rounded-2xl rounded-tl-sm bg-[#202C33] text-[#E9EDEF] border border-white/10 px-2.5 py-2 shadow-md text-[10.5px] font-medium leading-snug">
                        {activeMobileConv.msg1.text.join(' ')}
                        <span className="block text-[8.5px] text-[#8696A0] text-right mt-0.5">
                          {activeMobileConv.msg1.time}
                        </span>
                      </div>
                      <div className="-mr-2 ml-2.5 rounded-2xl rounded-tr-sm bg-[#005C4B] text-[#E9EDEF] border border-[#25D366]/35 px-2.5 py-2 shadow-lg text-[10.5px] leading-snug">
                        <span className="inline-block px-1.5 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[8px] font-extrabold mb-1">
                          {activeMobileConv.badge}
                        </span>
                        <p className="font-medium">{activeMobileConv.msg2.text.join(' ')}</p>
                        <div className="flex items-center justify-end gap-1 text-[8.5px] text-[#A6C9BE] mt-0.5">
                          <span>{activeMobileConv.msg2.time.replace(/\s*✓+/g, '')}</span>
                          <CheckCheck className="w-3 h-3 text-[#53BDEB]" />
                        </div>
                      </div>
                      <div className="mr-4 rounded-2xl rounded-tl-sm bg-[#202C33] text-[#E9EDEF] border border-white/10 px-2.5 py-1.5 shadow-md text-[10.5px] font-medium leading-snug">
                        {activeMobileConv.msg3.text.join(' ')}
                        <span className="block text-[8.5px] text-[#8696A0] text-right mt-0.5">
                          {activeMobileConv.msg3.time}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
};

export default BentoAutomationCard;
