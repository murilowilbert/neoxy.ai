import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { AnimatePresence, motion } from 'motion/react';
import { Check, CheckCheck, ChevronLeft, FileText, Phone, Play, Video } from 'lucide-react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import {
  type AutomationClientProfile,
  type WhatsAppBubbleOptions,
  createAutomationScreenTexture,
  createWhatsAppBubbleTexture,
  createWhatsAppReactionTexture,
  measureWhatsAppBubble
} from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoCanvasLifecycle, useIsBentoMobile } from './useBentoVisibility';

interface ChatStep extends WhatsAppBubbleOptions {
  hasReaction?: boolean;
}

interface AutomationConversation extends AutomationClientProfile {
  id: string;
  messages: [ChatStep, ChatStep, ChatStep, ChatStep];
}

const AUTOMATION_CONVERSATIONS: AutomationConversation[] = [
  {
    id: 'lucas',
    name: 'Lucas Ferreira',
    initials: 'LF',
    avatarUrl:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#475569', '#1E293B'],
    messages: [
      {
        sender: 'client',
        kind: 'text',
        text: ['Oi! Qual o valor e tem', 'horário ainda hoje?'],
        time: '14:32'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Opa Lucas! Fica R$ 149.', 'Tenho hoje às 16h e 17h30,', 'qual fica melhor pra ti?'],
        time: '14:32 ✓✓'
      },
      {
        sender: 'client',
        kind: 'text',
        text: ['Pode ser às 16h então!'],
        time: '14:33'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Fechado às 16h! Te mando', 'um toque 1h antes com o mapa.'],
        time: '14:33 ✓✓'
      }
    ]
  },
  {
    id: 'mariana',
    name: 'Mariana Silva',
    initials: 'MS',
    avatarUrl:
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#BE185D', '#831843'],
    messages: [
      {
        sender: 'client',
        kind: 'receipt',
        mediaTitle: 'Studio Lumina',
        mediaSub: 'Nu Pagamentos · PIX',
        mediaAmount: 'R$ 189,00',
        text: ['Acabei de fazer o Pix!'],
        time: '15:10',
        hasReaction: true
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Caiu certinho aqui, Mariana!', 'Já confirmei os R$ 189.'],
        time: '15:10 ✓✓'
      },
      {
        sender: 'client',
        kind: 'text',
        text: ['Nossa, que rápido! Obrigada'],
        time: '15:11'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Imagina! Já estamos separando', 'e te aviso quando sair pra entrega.'],
        time: '15:11 ✓✓'
      }
    ]
  },
  {
    id: 'carlos',
    name: 'Carlos Eduardo',
    initials: 'CE',
    avatarUrl:
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#0369A1', '#0C4A6E'],
    messages: [
      {
        sender: 'client',
        kind: 'photo',
        photoUrl:
          'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=420&q=80',
        text: ['Vocês têm essa ducha 220V', 'a pronta entrega hoje?'],
        time: '11:20'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Temos sim! A 220V tá R$ 129,90,', 'ainda tenho 4 aqui na loja.', 'Vai buscar ou prefere entrega?'],
        time: '11:20 ✓✓'
      },
      {
        sender: 'client',
        kind: 'text',
        text: ['Separa 1 que busco às 14h!'],
        time: '11:21'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Deixei separada no balcão', 'no teu nome. Até às 14h!'],
        time: '11:21 ✓✓'
      }
    ]
  },
  {
    id: 'fernanda',
    name: 'Fernanda Rocha',
    initials: 'FR',
    avatarUrl:
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#7C3AED', '#4C1D95'],
    messages: [
      {
        sender: 'client',
        kind: 'audio',
        audioDuration: '0:14',
        audioTranscript: ['Oi, vocês entregam no centro', 'e aceitam vale-refeição?'],
        text: [''],
        time: '19:42'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Oi Fernanda! Entregamos sim,', 'uns 30 min. Passamos Alelo,', 'Sodexo e VR na maquininha.'],
        time: '19:42 ✓✓'
      },
      {
        sender: 'client',
        kind: 'text',
        text: ['Show! Quero 2 combos smash'],
        time: '19:43'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Anotado! Deu R$ 94 com frete', 'grátis, já mandei pra chapa.'],
        time: '19:43 ✓✓'
      }
    ]
  },
  {
    id: 'roberto',
    name: 'Roberto Almeida',
    initials: 'RA',
    avatarUrl:
      'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#0F766E', '#115E59'],
    messages: [
      {
        sender: 'client',
        kind: 'pdf',
        mediaTitle: 'Lista_Materiais_Obra.pdf',
        mediaSub: '3 páginas · 420 KB · PDF',
        text: ['Consegue ver esses itens?'],
        time: '09:15'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Olhei tua lista toda, Roberto.', 'Dos 12 itens temos 11 aqui,', 'tudo fecha em R$ 1.240.'],
        time: '09:15 ✓✓'
      },
      {
        sender: 'client',
        kind: 'text',
        text: ['Manda o link que já fecho!'],
        time: '09:16'
      },
      {
        sender: 'ai',
        kind: 'text',
        badge: 'Atendente NEO',
        text: ['Te mandei o link e o resumo', 'certinho. Só aprovar lá!'],
        time: '09:16 ✓✓'
      }
    ]
  }
];

const CYCLE_SEC = 11.0;
const APPEAR_TIMES = [0.25, 1.55, 3.85, 5.55] as const;
const TOP_Y = 0.0445;
const MSG_GAP = 0.0034;
const BOTTOM_SAFE_Y = -0.0155;
const FADE_TOP_START = 0.0505;
const FADE_TOP_END = 0.0565;

/**
 * Cena 3D leve do Card 1 (Automação):
 * - iPhone 3D em Titânio Claro com balanço lateral suave contínuo;
 * - 5 conversas humanizadas (Texto, Print Bancário PIX + reação, Foto, Áudio + legenda e PDF);
 * - Balões dimensionados exatamente ao conteúdo e reação travada à opacidade do comprovante.
 */
const AutomationPhoneScene: React.FC = () => {
  const phoneGroupRef = useRef<THREE.Group>(null);
  const bRefs = [
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null),
    useRef<THREE.Mesh>(null)
  ];
  const bMatRefs = [
    useRef<THREE.MeshBasicMaterial>(null),
    useRef<THREE.MeshBasicMaterial>(null),
    useRef<THREE.MeshBasicMaterial>(null),
    useRef<THREE.MeshBasicMaterial>(null)
  ];
  const reactionRef = useRef<THREE.Mesh>(null);
  const reactionMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const [convIdx, setConvIdx] = useState(0);
  const lastIdxRef = useRef(0);
  const scrollRef = useRef(0);

  const reactionTex = useMemo(() => createWhatsAppReactionTexture(), []);

  const convAssets = useMemo(
    () =>
      AUTOMATION_CONVERSATIONS.map((c) => {
        const screenTex = createAutomationScreenTexture(c);
        let cursorY = TOP_Y;
        const bubbles = c.messages.map((m) => {
          const isAI = m.sender === 'ai';
          const { planeW, planeH } = measureWhatsAppBubble(m);
          const baseY = cursorY - planeH / 2;
          const bottomY = cursorY - planeH;
          cursorY = bottomY - MSG_GAP;
          return {
            tex: createWhatsAppBubbleTexture(m),
            planeW,
            planeH,
            baseX: isAI ? -0.0425 + planeW / 2 : 0.036 - planeW / 2,
            baseY,
            bottomY,
            baseZ: isAI ? -0.0096 : -0.0086,
            hasReaction: Boolean(m.hasReaction)
          };
        });
        return { screenTex, bubbles };
      }),
    []
  );

  useEffect(() => {
    return () => {
      reactionTex.dispose();
      convAssets.forEach((asset) => {
        asset.screenTex.dispose();
        asset.bubbles.forEach((b) => b.tex.dispose());
      });
    };
  }, [convAssets, reactionTex]);

  useEffect(() => {
    scrollRef.current = 0;
    bMatRefs.forEach((ref) => {
      if (ref.current) ref.current.needsUpdate = true;
    });
  }, [convIdx]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    const nextIdx = Math.floor(t / CYCLE_SEC) % AUTOMATION_CONVERSATIONS.length;
    if (nextIdx !== lastIdxRef.current) {
      lastIdxRef.current = nextIdx;
      scrollRef.current = 0;
      setConvIdx(nextIdx);
    }

    const sway = Math.sin(t * 0.62);
    if (phoneGroupRef.current) {
      phoneGroupRef.current.rotation.y = Math.PI + sway * 0.14;
      phoneGroupRef.current.rotation.z = -sway * 0.032;
      phoneGroupRef.current.rotation.x = -0.02 + Math.cos(t * 0.44) * 0.01;
    }

    const cycle = t % CYCLE_SEC;
    const activeBubbles = convAssets[nextIdx].bubbles;

    let lastVisibleIdx = 0;
    for (let i = 0; i < APPEAR_TIMES.length; i++) {
      if (cycle >= APPEAR_TIMES[i]) {
        lastVisibleIdx = i;
      }
    }

    const targetScroll = Math.max(0, BOTTOM_SAFE_Y - activeBubbles[lastVisibleIdx].bottomY);
    const damp = 1 - Math.exp(-Math.min(delta, 0.08) * 5.8);
    scrollRef.current += (targetScroll - scrollRef.current) * damp;
    const scrollY = scrollRef.current;

    for (let i = 0; i < activeBubbles.length; i++) {
      const mesh = bRefs[i].current;
      const mat = bMatRefs[i].current;
      const b = activeBubbles[i];
      if (!mesh || !mat) continue;

      const elapsed = cycle - APPEAR_TIMES[i];
      let ease = 0;
      if (elapsed >= 0 && cycle <= 10.15) {
        const p = Math.min(1, elapsed / 0.38);
        ease = 1 - Math.pow(1 - p, 3);
      } else if (cycle > 10.15 && cycle < 10.75) {
        ease = Math.max(0, 1 - (cycle - 10.15) / 0.6);
      }

      const yPos = b.baseY + scrollY - (1 - ease) * 0.006;
      const yTop = yPos + b.planeH / 2;
      const topMask =
        yTop <= FADE_TOP_START
          ? 1
          : Math.max(0, Math.min(1, (FADE_TOP_END - yTop) / (FADE_TOP_END - FADE_TOP_START)));

      mat.opacity = ease * topMask;
      mesh.position.set(b.baseX, yPos, b.baseZ);
      mesh.visible = mat.opacity > 0.01;
    }

    // Reação presa 100% à opacidade real de m0 (desaparece junto ao subir no scroll)
    if (reactionRef.current && reactionMatRef.current) {
      const m0 = activeBubbles[0];
      const m0Opacity = bMatRefs[0].current?.opacity ?? 0;
      if (m0.hasReaction && cycle >= 1.85 && m0Opacity > 0.02) {
        const rElapsed = cycle - 1.85;
        const rp = Math.min(1, rElapsed / 0.28);
        const rEase = 1 - Math.pow(1 - rp, 3);

        const m0Y = m0.baseY + scrollY;
        const rY = m0Y - m0.planeH / 2 + 0.0005;
        const sc = 0.5 + 0.5 * rEase;

        reactionRef.current.position.set(m0.baseX - m0.planeW * 0.28, rY, -0.0098);
        reactionRef.current.scale.set(sc, sc, 1);
        reactionMatRef.current.opacity = rEase * m0Opacity;
        reactionRef.current.visible = true;
      } else {
        reactionMatRef.current.opacity = 0;
        reactionRef.current.visible = false;
      }
    }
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
          {activeAsset.bubbles.map((b, i) => (
            <mesh
              key={`slot-${convIdx}-${i}`}
              ref={bRefs[i]}
              position={[b.baseX, b.baseY, b.baseZ]}
              rotation={[0, Math.PI, 0]}
            >
              <planeGeometry args={[b.planeW, b.planeH]} />
              <meshBasicMaterial
                ref={bMatRefs[i]}
                map={b.tex}
                transparent
                opacity={0}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}

          <mesh ref={reactionRef} position={[0.022, 0.02, -0.0098]} rotation={[0, Math.PI, 0]} visible={false}>
            <planeGeometry args={[0.0135, 0.009]} />
            <meshBasicMaterial
              ref={reactionMatRef}
              map={reactionTex}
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
    }, 5200);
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

      {/* Desktop: iPhone 3D com balanço lateral suave, 5 conversas humanizadas e balões justos ao conteúdo */}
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
        <div className="relative z-20 mt-4 mx-auto w-[262px] select-none" style={{ perspective: '950px' }}>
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

                      {activeMobileConv.messages.slice(0, 3).map((msg, idx) => {
                        const isAI = msg.sender === 'ai';
                        return (
                          <div
                            key={`${activeMobileConv.id}-m-${idx}`}
                            className={`relative w-fit max-w-[88%] rounded-2xl px-2.5 py-1.5 text-[10.5px] leading-snug shadow-md ${
                              isAI
                                ? 'ml-auto -mr-2 rounded-tr-sm bg-gradient-to-br from-[#0B7A63] via-[#005C4B] to-[#004437] text-[#F2F5F7] border border-[#D4FF00]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                                : 'mr-auto rounded-tl-sm bg-gradient-to-br from-[#283741] via-[#202C33] to-[#182228] text-[#E9EDEF] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                            }`}
                          >
                            {isAI && (
                              <span className="inline-block px-1.5 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[8px] font-extrabold mb-1">
                                Atendente NEO
                              </span>
                            )}

                            {msg.kind === 'receipt' && (
                              <div className="mb-1.5 w-[184px] rounded-lg bg-white text-[#0A0A0B] border border-black/10 overflow-hidden shadow-sm">
                                <div className="bg-slate-100 border-b border-slate-200 px-2 py-1 flex items-center justify-between gap-1">
                                  <span className="inline-flex items-center gap-1 min-w-0">
                                    <span className="w-3 h-3 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                                      <Check className="w-2 h-2" />
                                    </span>
                                    <span className="text-[8px] font-bold truncate">Comprovante PIX</span>
                                  </span>
                                  <span className="px-1 py-0.2 rounded bg-emerald-50 text-emerald-700 text-[7px] font-extrabold">
                                    PIX
                                  </span>
                                </div>
                                <div className="p-2 space-y-1">
                                  <div className="text-[12px] font-extrabold text-[#0A0A0B] leading-none">
                                    {msg.mediaAmount}
                                  </div>
                                  <div className="border-t border-dashed border-slate-200 pt-1 flex items-center justify-between text-[7.5px] text-slate-600">
                                    <span>Para</span>
                                    <span className="font-bold text-slate-900">{msg.mediaTitle}</span>
                                  </div>
                                </div>
                              </div>
                            )}

                            {msg.kind === 'photo' && msg.photoUrl && (
                              <img
                                src={msg.photoUrl}
                                alt="Produto enviado"
                                className="w-full h-20 object-cover rounded-lg mb-1.5"
                              />
                            )}

                            {msg.kind === 'audio' && (
                              <div className="mb-1 space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="w-5 h-5 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                                    <Play className="w-2.5 h-2.5 text-white fill-white" />
                                  </span>
                                  <div className="flex-1 flex items-center gap-[2px]">
                                    {[8, 12, 16, 10, 14, 18, 11, 15, 9, 13, 16, 10].map((bh, bi) => (
                                      <span
                                        key={bi}
                                        style={{ height: `${bh}px` }}
                                        className={`w-[2.5px] rounded-full ${
                                          bi < 8 ? 'bg-[#53BDEB]' : 'bg-[#6B7C85]'
                                        }`}
                                      />
                                    ))}
                                  </div>
                                  <span className="text-[8.5px] text-[#8696A0]">{msg.audioDuration}</span>
                                </div>
                                <div className="border-t border-white/10 pt-1 text-[9px] text-[#E9EDEF]">
                                  <span className="block text-[7.5px] font-bold text-[#8696A0]">
                                    Transcrição
                                  </span>
                                  {msg.audioTranscript?.join(' ')}
                                </div>
                              </div>
                            )}

                            {msg.kind === 'pdf' && (
                              <div className="mb-1.5 rounded-lg bg-[#152026] border border-white/10 px-2 py-1.5 flex items-center gap-2">
                                <span className="w-6 h-7 rounded bg-red-500 text-white text-[8px] font-extrabold flex items-center justify-center shrink-0">
                                  <FileText className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[9.5px] font-bold text-white truncate">
                                    {msg.mediaTitle}
                                  </div>
                                  <div className="text-[8px] text-[#8696A0] truncate">{msg.mediaSub}</div>
                                </div>
                              </div>
                            )}

                            {msg.text.join(' ').trim() && (
                              <p className="font-medium">{msg.text.join(' ')}</p>
                            )}

                            <div
                              className={`flex items-center justify-end gap-1 text-[8px] mt-0.5 ${
                                isAI ? 'text-[#A6C9BE]' : 'text-[#8696A0]'
                              }`}
                            >
                              <span>{msg.time.replace(/\s*✓+/g, '')}</span>
                              {isAI && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
                            </div>

                            {msg.hasReaction && (
                              <span className="absolute -bottom-2 right-3 px-1.5 py-0.5 rounded-full bg-[#233138] border border-[#0B141A] flex items-center justify-center shadow">
                                <span className="w-3 h-3 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                                  <Check className="w-2 h-2" />
                                </span>
                              </span>
                            )}
                          </div>
                        );
                      })}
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
