import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, RoundedBox } from '@react-three/drei';
import { motion } from 'motion/react';
import { CheckCheck, ChevronLeft, Phone, Video } from 'lucide-react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import {
  createAutomationScreenTexture,
  createBubbleShadowTexture,
  createFloatingBubbleFaceTexture
} from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView, useIsBentoMobile } from './useBentoVisibility';

const CLIENT_AVATAR_URL =
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=96&h=96&q=80';

interface Bubble3DProps {
  groupRef: React.RefObject<THREE.Group>;
  boxMatRef: React.RefObject<THREE.MeshPhysicalMaterial>;
  faceMatRef: React.RefObject<THREE.MeshStandardMaterial>;
  shadowRef: React.RefObject<THREE.Mesh>;
  shadowMatRef: React.RefObject<THREE.MeshBasicMaterial>;
  position: [number, number, number];
  size: [number, number, number];
  isClient: boolean;
  faceTex: THREE.Texture;
  shadowTex: THREE.Texture;
}

const Bubble3D: React.FC<Bubble3DProps> = ({
  groupRef,
  boxMatRef,
  faceMatRef,
  shadowRef,
  shadowMatRef,
  position,
  size,
  isClient,
  faceTex,
  shadowTex
}) => {
  const [w, h, depth] = size;
  return (
    <>
      <mesh
        ref={shadowRef}
        position={[position[0] - 0.0014, position[1] - 0.0018, -0.0064]}
        rotation={[0, Math.PI, 0]}
      >
        <planeGeometry args={[w * 1.12, h * 1.16]} />
        <meshBasicMaterial
          ref={shadowMatRef}
          map={shadowTex}
          transparent
          opacity={0}
          depthWrite={false}
        />
      </mesh>

      <group ref={groupRef} position={position} rotation={[0, Math.PI, 0]}>
        <RoundedBox args={[w, h, depth]} radius={0.0012} smoothness={4}>
          <meshPhysicalMaterial
            ref={boxMatRef}
            color={isClient ? '#24323B' : '#066653'}
            roughness={0.3}
            metalness={0.14}
            clearcoat={0.52}
            clearcoatRoughness={0.16}
            envMapIntensity={1.25}
            transparent
            opacity={0}
          />
        </RoundedBox>
        <mesh position={[0, 0, depth / 2 + 0.00025]}>
          <planeGeometry args={[w * 0.96, h * 0.94]} />
          <meshStandardMaterial
            ref={faceMatRef}
            map={faceTex}
            emissive="#ffffff"
            emissiveMap={faceTex}
            emissiveIntensity={0.86}
            roughness={0.35}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
};

/**
 * Cena 3D do Card 1 (Automação):
 * - iPhone 3D real fixo em Titânio Claro com ângulo elegante quase frontal (~9deg) e sem corte no topo/sombra.
 * - Tela OLED com reflexo de vidro, cliente fictício Lucas Ferreira e os 3 balões 3D extrudados subidos logo abaixo de "Hoje".
 */
const AutomationPhoneScene: React.FC = () => {
  const b1Ref = useRef<THREE.Group>(null);
  const b1BoxMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const b1FaceMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const s1Ref = useRef<THREE.Mesh>(null);
  const s1MatRef = useRef<THREE.MeshBasicMaterial>(null);

  const b2Ref = useRef<THREE.Group>(null);
  const b2BoxMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const b2FaceMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const s2Ref = useRef<THREE.Mesh>(null);
  const s2MatRef = useRef<THREE.MeshBasicMaterial>(null);

  const b3Ref = useRef<THREE.Group>(null);
  const b3BoxMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const b3FaceMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const s3Ref = useRef<THREE.Mesh>(null);
  const s3MatRef = useRef<THREE.MeshBasicMaterial>(null);

  const screenTex = useMemo(() => createAutomationScreenTexture(), []);
  const shadowTex = useMemo(() => createBubbleShadowTexture(), []);
  const msg1Tex = useMemo(
    () =>
      createFloatingBubbleFaceTexture({
        sender: 'client',
        text: ['Oi! Qual o valor e tem', 'horário ainda hoje?'],
        time: '14:32'
      }),
    []
  );
  const msg2Tex = useMemo(
    () =>
      createFloatingBubbleFaceTexture({
        sender: 'ai',
        text: ['Olá! O serviço sai por R$ 149.', 'Tenho às 16h e 17h30 –', 'qual fica melhor pra você?'],
        time: '14:32 ✓✓'
      }),
    []
  );
  const msg3Tex = useMemo(
    () =>
      createFloatingBubbleFaceTexture({
        sender: 'client',
        text: ['Perfeito! Pode reservar', 'às 16h então.'],
        time: '14:33'
      }),
    []
  );

  useEffect(() => {
    return () => {
      screenTex.dispose();
      shadowTex.dispose();
      msg1Tex.dispose();
      msg2Tex.dispose();
      msg3Tex.dispose();
    };
  }, [screenTex, shadowTex, msg1Tex, msg2Tex, msg3Tex]);

  useFrame((state) => {
    const cycle = state.clock.getElapsedTime() % 8.0;

    const animateBubble = (
      group: THREE.Group | null,
      boxMat: THREE.MeshPhysicalMaterial | null,
      faceMat: THREE.MeshStandardMaterial | null,
      shadowMesh: THREE.Mesh | null,
      shadowMat: THREE.MeshBasicMaterial | null,
      startSec: number,
      baseY: number,
      baseZ: number
    ) => {
      if (!group || !boxMat || !faceMat) return;
      const elapsed = cycle - startSec;
      let ease = 0;
      if (elapsed < 0 || cycle > 7.4) {
        ease = cycle > 7.4 ? Math.max(0, 1 - (cycle - 7.4) / 0.5) : 0;
      } else {
        const p = Math.min(1, elapsed / 0.42);
        ease = 1 - Math.pow(1 - p, 3);
      }

      boxMat.opacity = ease;
      faceMat.opacity = ease;
      group.position.y = baseY - (1 - ease) * 0.009;
      group.position.z = baseZ - ease * 0.0016;

      if (shadowMesh && shadowMat) {
        shadowMat.opacity = 0.50 * ease;
        shadowMesh.position.y = baseY - 0.0018 - (1 - ease) * 0.006;
        const sc = 0.96 + ease * 0.08;
        shadowMesh.scale.set(sc, sc, 1);
      }
    };

    animateBubble(
      b1Ref.current,
      b1BoxMatRef.current,
      b1FaceMatRef.current,
      s1Ref.current,
      s1MatRef.current,
      0.25,
      0.0395,
      -0.0096
    );
    animateBubble(
      b2Ref.current,
      b2BoxMatRef.current,
      b2FaceMatRef.current,
      s2Ref.current,
      s2MatRef.current,
      1.25,
      0.017,
      -0.0124
    );
    animateBubble(
      b3Ref.current,
      b3BoxMatRef.current,
      b3FaceMatRef.current,
      s3Ref.current,
      s3MatRef.current,
      2.45,
      -0.0055,
      -0.0098
    );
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
          intensity={2.4}
          color="#ffffff"
          position={[-2.4, 3.2, 4.6]}
          rotation={[0.2, 0.48, -0.52]}
          scale={[1.5, 7.0, 1]}
        />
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

      {/* iPhone 3D maior, abaixo do texto e centralizado exibindo as 3 mensagens com profundidade sutil */}
      <group position={[-0.04, -1.08, 0]} rotation={[-0.02, Math.PI + 0.16, -0.05]}>
        <IPhone15ProMesh
          texture={screenTex}
          rotation={[0, 0, 0]}
          scale={24.4}
          chassisColor="#E2E8E2"
          lightFrame
          screenGloss
          shadowOffset={[-0.010, -0.007, 0.013]}
          shadowOpacity={0.54}
        >
          <Bubble3D
            groupRef={b1Ref}
            boxMatRef={b1BoxMatRef}
            faceMatRef={b1FaceMatRef}
            shadowRef={s1Ref}
            shadowMatRef={s1MatRef}
            position={[0.004, 0.0395, -0.0096]}
            size={[0.062, 0.0175, 0.0028]}
            isClient
            faceTex={msg1Tex}
            shadowTex={shadowTex}
          />
          <Bubble3D
            groupRef={b2Ref}
            boxMatRef={b2BoxMatRef}
            faceMatRef={b2FaceMatRef}
            shadowRef={s2Ref}
            shadowMatRef={s2MatRef}
            position={[-0.006, 0.017, -0.0124]}
            size={[0.065, 0.023, 0.0032]}
            isClient={false}
            faceTex={msg2Tex}
            shadowTex={shadowTex}
          />
          <Bubble3D
            groupRef={b3Ref}
            boxMatRef={b3BoxMatRef}
            faceMatRef={b3FaceMatRef}
            shadowRef={s3Ref}
            shadowMatRef={s3MatRef}
            position={[0.004, -0.0055, -0.0098]}
            size={[0.060, 0.0175, 0.0028]}
            isClient
            faceTex={msg3Tex}
            shadowTex={shadowTex}
          />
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

      {/* Desktop: iPhone 3D real mais acima e centralizado exibindo as 3 mensagens por completo */}
      {!isMobile ? (
        <div
          aria-label="Demonstração 3D de atendimento automático com IA no WhatsApp"
          style={{ clipPath: 'inset(-40px -40px 0px -40px round 0 0 24px 24px)' }}
          className="absolute inset-0 z-20 pointer-events-none select-none"
        >
          <div
            className="absolute inset-y-0 -left-6 -right-6"
            style={{ filter: 'drop-shadow(0 18px 28px rgba(10, 10, 11, 0.22))' }}
          >
            {inView && (
              <Canvas
                dpr={[1, 2]}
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
          <div
            className="rounded-[32px] p-[3px] bg-gradient-to-br from-[#F1F5EE] via-[#CBD4C8] to-[#9AA598] shadow-[0_18px_36px_rgba(0,0,0,0.22)]"
            style={{ transform: 'rotate(-1.5deg)' }}
          >
            <div className="rounded-[29px] bg-[#09090B] p-1">
              <div className="rounded-[25px] bg-[#0B141A] px-3 pt-2.5 pb-3.5 space-y-2.5 overflow-visible">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold text-white tabular-data">09:41</span>
                  <div className="w-14 h-3.5 rounded-full bg-black" />
                  <span className="text-[9px] text-white/80 font-semibold">5G</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ChevronLeft className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                    <img
                      src={CLIENT_AVATAR_URL}
                      alt="Lucas Ferreira"
                      className="w-6 h-6 rounded-full object-cover ring-1 ring-white/20 shrink-0"
                    />
                    <div className="leading-tight min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">Lucas Ferreira</div>
                      <div className="text-[9px] text-emerald-400">online</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-white/80 shrink-0">
                    <Video className="w-3 h-3" />
                    <Phone className="w-3 h-3" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="mx-auto w-fit px-2 py-0.5 rounded bg-[#182229] text-[8.5px] text-[#8696A0] font-semibold">
                    Hoje
                  </div>
                  <div className="mr-4 rounded-2xl rounded-tl-sm bg-[#202C33] text-[#E9EDEF] border border-white/10 px-2.5 py-2 shadow-md text-[10.5px] font-medium leading-snug">
                    Oi! Qual o valor e tem horário ainda hoje?
                    <span className="block text-[8.5px] text-[#8696A0] text-right mt-0.5">14:32</span>
                  </div>
                  <div className="-mr-2 ml-2.5 rounded-2xl rounded-tr-sm bg-[#005C4B] text-[#E9EDEF] border border-[#25D366]/35 px-2.5 py-2 shadow-lg text-[10.5px] leading-snug">
                    <span className="inline-block px-1.5 py-0.5 rounded-full bg-[#D4FF00] text-[#09090B] text-[8px] font-extrabold mb-1">
                      IA · 0,9s
                    </span>
                    <p className="font-medium">
                      Olá! O serviço sai por R$ 149. Tenho às 16h e 17h30 – qual fica melhor pra você?
                    </p>
                    <div className="flex items-center justify-end gap-1 text-[8.5px] text-[#A6C9BE] mt-0.5">
                      <span>14:32</span>
                      <CheckCheck className="w-3 h-3 text-[#53BDEB]" />
                    </div>
                  </div>
                  <div className="mr-4 rounded-2xl rounded-tl-sm bg-[#202C33] text-[#E9EDEF] border border-white/10 px-2.5 py-1.5 shadow-md text-[10.5px] font-medium leading-snug">
                    Perfeito! Pode reservar às 16h então.
                    <span className="block text-[8.5px] text-[#8696A0] text-right mt-0.5">14:33</span>
                  </div>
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
