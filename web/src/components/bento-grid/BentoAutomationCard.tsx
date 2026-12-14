import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { motion } from 'motion/react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import {
  createAutomationScreenTexture,
  createFloatingBubbleTexture
} from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView, useIsBentoMobile } from './useBentoVisibility';

/**
 * Cena 3D do Card 1 (Automação):
 * - iPhone em Titânio Claro 100% FIXO e virado de FRENTE para o usuário (zero flutuação no aparelho).
 * - Apenas o conteúdo da conversa (balões com profundidade real no eixo Z) entra e alterna em loop suave.
 */
const AutomationPhoneScene: React.FC = () => {
  const b1Ref = useRef<THREE.Mesh>(null);
  const b2Ref = useRef<THREE.Mesh>(null);
  const b3Ref = useRef<THREE.Mesh>(null);

  const screenTex = useMemo(() => createAutomationScreenTexture(), []);
  const msg1Tex = useMemo(
    () =>
      createFloatingBubbleTexture({
        sender: 'client',
        text: ['Oi! Qual o valor e têm', 'horário ainda hoje?'],
        time: '14:32'
      }),
    []
  );
  const msg2Tex = useMemo(
    () =>
      createFloatingBubbleTexture({
        sender: 'ai',
        text: ['Olá! O serviço sai por R$ 149.', 'Tenho às 16h e 17h30 —', 'qual fica melhor pra você?'],
        time: '14:32 ✓✓'
      }),
    []
  );
  const msg3Tex = useMemo(
    () =>
      createFloatingBubbleTexture({
        sender: 'client',
        text: ['Perfeito! Pode reservar', 'às 16h então.'],
        time: '14:33'
      }),
    []
  );

  useEffect(() => {
    return () => {
      screenTex.dispose();
      msg1Tex.dispose();
      msg2Tex.dispose();
      msg3Tex.dispose();
    };
  }, [screenTex, msg1Tex, msg2Tex, msg3Tex]);

  // Anima APENAS os balões da conversa (ciclo de 7.5s) mantendo o iPhone completamente imóvel
  useFrame((state) => {
    const cycle = state.clock.getElapsedTime() % 7.5;

    const animateBubble = (
      mesh: THREE.Mesh | null,
      startSec: number,
      baseY: number,
      baseZ: number
    ) => {
      if (!mesh) return;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const elapsed = cycle - startSec;
      if (elapsed < 0 || cycle > 7.0) {
        const fadeOut = cycle > 7.0 ? Math.max(0, 1 - (cycle - 7.0) / 0.45) : 0;
        mat.opacity = fadeOut;
        mesh.position.y = baseY - (1 - fadeOut) * 0.008;
        mesh.position.z = baseZ;
        return;
      }
      const p = Math.min(1, elapsed / 0.42);
      const ease = 1 - Math.pow(1 - p, 3);
      mat.opacity = ease;
      mesh.position.y = baseY - (1 - ease) * 0.011;
      mesh.position.z = baseZ + ease * 0.003;
    };

    animateBubble(b1Ref.current, 0.3, 0.030, -0.018);
    animateBubble(b2Ref.current, 1.5, 0.002, -0.023);
    animateBubble(b3Ref.current, 3.2, -0.026, -0.020);
  });

  return (
    <>
      <ambientLight intensity={0.62} />
      <directionalLight position={[-6, 5, 4]} intensity={1.35} color="#ffffff" />
      <directionalLight position={[4, 6, 3]} intensity={0.75} color="#F8FAFC" />
      <directionalLight position={[0, -4, 3]} intensity={0.35} color="#D4FF00" />
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#ffffff"
          position={[-3.5, 2.5, 4]}
          rotation={[0, 0.55, -0.45]}
          scale={[1.8, 6, 1]}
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
          intensity={0.95}
          color="#E2E8F0"
          position={[5, 1, 2]}
          rotation={[0, -Math.PI / 2.6, 0]}
          scale={[2.5, 6, 1]}
        />
      </Environment>

      {/* iPhone fixo saindo pela borda esquerda do card verde e cortado rente à base */}
      <group position={[-0.48, -0.46, 0]} rotation={[-0.04, Math.PI + 0.34, -0.22]}>
        <IPhone15ProMesh
          texture={screenTex}
          rotation={[0, 0, 0]}
          scale={25.5}
          chassisColor="#E2E8E2"
          lightFrame
        >
          {/* Balões de mensagem com profundidade real no eixo Z em frente à tela */}
          <mesh ref={b1Ref} position={[0.006, 0.030, -0.018]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.066, 0.02]} />
            <meshBasicMaterial map={msg1Tex} transparent opacity={0} toneMapped={false} />
          </mesh>

          <mesh ref={b2Ref} position={[-0.006, 0.002, -0.023]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.072, 0.027]} />
            <meshBasicMaterial map={msg2Tex} transparent opacity={0} toneMapped={false} />
          </mesh>

          <mesh ref={b3Ref} position={[0.006, -0.026, -0.020]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.064, 0.02]} />
            <meshBasicMaterial map={msg3Tex} transparent opacity={0} toneMapped={false} />
          </mesh>
        </IPhone15ProMesh>
      </group>
    </>
  );
};

export const BentoAutomationCard: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(containerRef);
  const isMobile = useIsBentoMobile();

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.automation }}
      className="nx-bento-lit relative md:col-span-5 md:row-span-2 rounded-3xl p-6 sm:p-7 flex flex-col justify-between overflow-visible min-h-[430px] md:min-h-[472px] text-[#0A0A0B] z-20"
    >
      {/* Texto persuasivo no topo */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.1 }}
        className="relative z-30 space-y-2 max-w-[300px]"
      >
        <h3 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06]">
          Automação
        </h3>
        <p className="text-[13.5px] sm:text-[14px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Transforme mensagens em vendas no piloto automático com IA humanizada 24h no WhatsApp e Instagram.
        </p>
      </motion.div>

      {/* Desktop: iPhone 3D fixo que vaza pela borda esquerda e corta rente à base arredondada do card */}
      {!isMobile ? (
        <div
          aria-label="Demonstração 3D de atendimento automático com IA no WhatsApp"
          style={{ clipPath: 'inset(-32px -12px 0px -150px round 0 0 24px 24px)' }}
          className="absolute inset-x-0 bottom-0 h-[375px] z-20 pointer-events-none select-none"
        >
          <div
            className="w-[calc(100%+140px)] -ml-[115px] h-full"
            style={{ filter: 'drop-shadow(0 18px 26px rgba(10, 10, 11, 0.22))' }}
          >
            {inView && (
              <Canvas
                dpr={[1, 1.5]}
                frameloop={inView ? 'always' : 'demand'}
                camera={{ position: [0, 0.04, 4.95], fov: 35 }}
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
        <div className="relative z-20 mt-5 mx-auto w-[238px] select-none" style={{ perspective: '900px' }}>
          <div
            className="rounded-[34px] bg-[#DCE3DC] p-2 shadow-[0_18px_36px_rgba(0,0,0,0.22)] border border-white/60"
            style={{ transform: 'rotateY(10deg) rotateZ(-4deg)' }}
          >
            <div className="rounded-[27px] bg-[#0B141A] px-3 pt-3 pb-4 space-y-3 overflow-visible border-2 border-[#09090B]">
              <div className="mx-auto w-16 h-3.5 rounded-full bg-black" />
              <div className="flex items-center gap-2 pb-2 border-b border-white/10">
                <span className="w-7 h-7 rounded-full bg-[#D4FF00] text-[#09090B] text-[10px] font-extrabold flex items-center justify-center">
                  NEO
                </span>
                <div className="leading-tight">
                  <div className="text-[11px] font-bold text-white">Atendimento NEO</div>
                  <div className="text-[9.5px] text-emerald-400">online · 0,9s</div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="ml-4 -mr-3 rounded-2xl rounded-tr-sm bg-white text-[#0A0A0B] px-3 py-2 shadow-[0_10px_24px_rgba(0,0,0,0.28)] text-[11px] font-semibold leading-snug">
                  Oi! Qual o valor e têm horário ainda hoje?
                  <span className="block text-[9px] text-zinc-400 text-right mt-0.5">14:32</span>
                </div>
                <div className="-ml-3 mr-2 rounded-2xl rounded-tl-sm bg-[#0A0A0B] text-white border border-[#D4FF00]/45 px-3 py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.36)] text-[11px] leading-snug">
                  <span className="inline-block px-1.5 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[8.5px] font-extrabold mb-1">
                    IA · 0,9s
                  </span>
                  <p className="font-medium">
                    Sai por R$ 149. Tenho às 16h e 17h30 — qual prefere?
                  </p>
                  <span className="block text-[9px] text-zinc-400 text-right mt-0.5">14:32 ✓✓</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default BentoAutomationCard;
