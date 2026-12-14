import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, RoundedBox } from '@react-three/drei';
import { motion } from 'motion/react';
import { createScrollingLandingPageTexture } from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView, useIsBentoMobile } from './useBentoVisibility';

/**
 * Monitor minimalista estilo iMac / Studio Display em Three.js:
 * - Fixo (sem balanço no chassi), escala maior e ângulo dramático fiel à Referência 3.
 * - Apenas a textura da Landing Page NEO rola suavemente dentro da tela (zero <iframe>).
 */
const StudioDisplayScene: React.FC = () => {
  const screenTex = useMemo(() => createScrollingLandingPageTexture(), []);

  useEffect(() => {
    return () => {
      screenTex.dispose();
    };
  }, [screenTex]);

  useFrame((_, delta) => {
    screenTex.offset.y = (screenTex.offset.y - delta * 0.08 + 1) % 1;
  });

  return (
    <>
      <ambientLight intensity={0.92} />
      <directionalLight position={[4, 6, 6]} intensity={1.35} />
      <directionalLight position={[-4, 2, 3]} intensity={0.65} color="#ffffff" />
      <Environment preset="studio" environmentIntensity={0.5} />

      <group position={[0.14, 0.08, 0]} rotation={[0.03, -0.46, 0]} scale={1.18}>
        {/* Carcaça traseira alumínio anodizado */}
        <RoundedBox args={[3.22, 2.1, 0.1]} radius={0.07} smoothness={4} position={[0, 0.16, -0.03]}>
          <meshStandardMaterial color="#E4E4E7" metalness={0.78} roughness={0.25} />
        </RoundedBox>

        {/* Moldura frontal preta minimalista */}
        <RoundedBox args={[3.18, 1.84, 0.05]} radius={0.05} smoothness={4} position={[0, 0.28, 0.015]}>
          <meshStandardMaterial color="#0A0A0B" metalness={0.32} roughness={0.2} />
        </RoundedBox>

        {/* Queixo inferior alumínio estilo iMac */}
        <RoundedBox args={[3.18, 0.27, 0.05]} radius={0.03} smoothness={3} position={[0, -0.74, 0.015]}>
          <meshStandardMaterial color="#EAEAEF" metalness={0.7} roughness={0.26} />
        </RoundedBox>

        {/* Tela brilhante com scroll contínuo da Landing Page NEO */}
        <mesh position={[0, 0.28, 0.044]}>
          <planeGeometry args={[2.98, 1.68]} />
          <meshBasicMaterial map={screenTex} toneMapped={false} />
        </mesh>

        {/* Suporte vertical alumínio */}
        <mesh position={[0, -1.12, -0.06]} rotation={[0.14, 0, 0]}>
          <boxGeometry args={[0.58, 0.68, 0.06]} />
          <meshStandardMaterial color="#D4D4D8" metalness={0.82} roughness={0.24} />
        </mesh>

        {/* Base horizontal fina */}
        <RoundedBox args={[1.12, 0.05, 0.64]} radius={0.02} smoothness={3} position={[0, -1.44, 0.04]}>
          <meshStandardMaterial color="#E4E4E7" metalness={0.82} roughness={0.22} />
        </RoundedBox>
      </group>
    </>
  );
};

export const BentoLandingPageCard: React.FC = () => {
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
      style={{ background: BENTO_GRADIENTS.landingPage }}
      className="nx-bento-lit relative md:col-span-5 rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 overflow-hidden md:overflow-visible min-h-[232px] text-[#0A0A0B] z-20"
    >
      {/* Copy persuasiva à esquerda */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.1 }}
        className="relative z-20 space-y-2 max-w-[175px] pb-1"
      >
        <h3 className="text-[26px] sm:text-[30px] font-bold tracking-tight leading-[1.04]">
          Landing Page
        </h3>
        <p className="text-[13px] text-[#0A0A0B]/80 leading-snug font-medium">
          Sites rápidos e persuasivos feitos para transformar visitantes em clientes.
        </p>
      </motion.div>

      {/* Monitor Studio Display 3D maior e no ângulo exato da referência, vazando sutilmente à direita */}
      {!isMobile ? (
        <div
          aria-label="Monitor desktop 3D exibindo Landing Page NEO"
          className="hidden sm:block absolute -right-10 lg:-right-12 top-0 bottom-0 w-[310px] lg:w-[335px] z-30 pointer-events-none select-none"
        >
          {inView && (
            <Canvas
              dpr={[1, 1.5]}
              frameloop={inView ? 'always' : 'demand'}
              camera={{ position: [0.04, 0.02, 4.05], fov: 33 }}
              gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
              style={{ background: 'transparent' }}
            >
              <Suspense fallback={null}>
                <StudioDisplayScene />
              </Suspense>
            </Canvas>
          )}
        </div>
      ) : (
        <div className="w-full max-w-[248px] mx-auto select-none">
          <div className="rounded-xl bg-[#0A0A0B] p-1.5 shadow-lg border border-white/15">
            <div className="h-[118px] rounded-lg bg-[#F6F6F4] overflow-hidden relative">
              <div className="nx-bento-marquee-up space-y-2 p-2.5">
                {[0, 1].map((dup) => (
                  <div key={dup} className="space-y-2">
                    <div className="h-4 rounded-full bg-white border border-zinc-200 px-2 flex items-center justify-between">
                      <span className="text-[7px] font-extrabold text-[#0A0A0B]">NEO</span>
                      <span className="h-2.5 px-1.5 rounded-full bg-[#D4FF00] text-[6px] font-bold flex items-center">
                        Solicitar
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-zinc-200 space-y-1">
                      <div className="text-[8.5px] font-extrabold text-[#0A0A0B] leading-tight">
                        Sites que convertem e IA 24h
                      </div>
                      <div className="h-3 w-16 rounded-full bg-[#D4FF00]" />
                    </div>
                    <div className="p-2 rounded-lg bg-[#0A0A0B] text-white grid grid-cols-3 gap-1">
                      <div className="text-[8px] font-bold text-[#D4FF00]">0,9s</div>
                      <div className="text-[8px] font-bold text-white">+38%</div>
                      <div className="text-[8px] font-bold text-[#D4FF00]">24/7</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="h-3 bg-zinc-200 rounded-b-lg -mx-1.5 -mb-1.5 mt-1" />
          </div>
          <div className="w-10 h-4 bg-zinc-300 mx-auto" />
          <div className="w-20 h-1.5 rounded-full bg-zinc-200 mx-auto shadow-sm" />
        </div>
      )}
    </motion.div>
  );
};

export default BentoLandingPageCard;
