import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import { motion } from 'motion/react';
import { BarChart2, Image as ImageIcon, LayoutGrid, Palette, Type } from 'lucide-react';
import { IPhone15ProMesh } from '../landing/IPhone15ProModel';
import {
  createLinkHubScreenTexture,
  getSmoothPingPongScroll,
  loadLinkHubScreenshotTexture
} from './bentoTextures';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView, useIsBentoMobile } from './useBentoVisibility';

const TOOLBAR_ITEMS = [
  { id: 'section', label: 'Sessão', icon: LayoutGrid },
  { id: 'image', label: 'Imagem', icon: ImageIcon },
  { id: 'color', label: 'Cor', icon: Palette },
  { id: 'data', label: 'Dados', icon: BarChart2 },
  { id: 'text', label: 'Texto', icon: Type }
] as const;

interface ScreenshotState {
  tex: THREE.Texture;
  visibleFraction: number;
  isScreenshot: boolean;
}

/**
 * Cena 3D dos 3 iPhones em leque suave:
 * - Menores (~20), titânio claro e voltados para frente-esquerda;
 * - Exibem prints reais de página inteira dos nossos Agregadores de Links rolando suavemente.
 */
const ThreePhonesBridgeScene: React.FC = () => {
  const fallbackBrasa = useMemo(() => createLinkHubScreenTexture('brasa'), []);
  const fallbackGuri = useMemo(() => createLinkHubScreenTexture('guri'), []);
  const fallbackStudio = useMemo(() => createLinkHubScreenTexture('studio'), []);

  const [brasaState, setBrasaState] = useState<ScreenshotState>(() => ({
    tex: fallbackBrasa,
    visibleFraction: 0.84,
    isScreenshot: false
  }));
  const [guriState, setGuriState] = useState<ScreenshotState>(() => ({
    tex: fallbackGuri,
    visibleFraction: 0.84,
    isScreenshot: false
  }));
  const [studioState, setStudioState] = useState<ScreenshotState>(() => ({
    tex: fallbackStudio,
    visibleFraction: 0.84,
    isScreenshot: false
  }));

  const loadedTexturesRef = useRef<THREE.Texture[]>([]);

  useEffect(() => {
    const cancelBrasa = loadLinkHubScreenshotTexture(
      '/assets/bento/linkhub-brasa.png',
      (tex, visibleFraction) => {
        loadedTexturesRef.current.push(tex);
        setBrasaState({ tex, visibleFraction, isScreenshot: true });
      }
    );
    const cancelGuri = loadLinkHubScreenshotTexture(
      '/assets/bento/linkhub-guri.png',
      (tex, visibleFraction) => {
        loadedTexturesRef.current.push(tex);
        setGuriState({ tex, visibleFraction, isScreenshot: true });
      }
    );
    const cancelStudio = loadLinkHubScreenshotTexture(
      '/assets/bento/linkhub-studio.png',
      (tex, visibleFraction) => {
        loadedTexturesRef.current.push(tex);
        setStudioState({ tex, visibleFraction, isScreenshot: true });
      }
    );

    return () => {
      cancelBrasa();
      cancelGuri();
      cancelStudio();
      fallbackBrasa.dispose();
      fallbackGuri.dispose();
      fallbackStudio.dispose();
      loadedTexturesRef.current.forEach((t) => t.dispose());
      loadedTexturesRef.current = [];
    };
  }, [fallbackBrasa, fallbackGuri, fallbackStudio]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    if (brasaState.isScreenshot) {
      const p = getSmoothPingPongScroll(t, 0.0, 18);
      brasaState.tex.offset.y = (1 - brasaState.visibleFraction) * (1 - p);
    } else {
      brasaState.tex.offset.y = (brasaState.tex.offset.y - delta * 0.045 + 1) % 1;
    }

    if (guriState.isScreenshot) {
      const p = getSmoothPingPongScroll(t, 0.33, 18);
      guriState.tex.offset.y = (1 - guriState.visibleFraction) * (1 - p);
    } else {
      guriState.tex.offset.y = (guriState.tex.offset.y - delta * 0.038 + 1) % 1;
    }

    if (studioState.isScreenshot) {
      const p = getSmoothPingPongScroll(t, 0.66, 18);
      studioState.tex.offset.y = (1 - studioState.visibleFraction) * (1 - p);
    } else {
      studioState.tex.offset.y = (studioState.tex.offset.y - delta * 0.042 + 1) % 1;
    }
  });

  return (
    <>
      <ambientLight intensity={1.15} />
      <directionalLight position={[6, 5, 5]} intensity={1.35} color="#ffffff" />
      <directionalLight position={[-4, 4, 4]} intensity={0.85} color="#ffffff" />
      <Environment preset="studio" environmentIntensity={0.68} />

      {/* iPhone 1 (Esquerda/Frente — Brasa & Malte real, aberto à esquerda do leque) */}
      <group position={[-1.08, -0.82, 0.46]} rotation={[0.04, Math.PI - 0.42, -0.24]}>
        <IPhone15ProMesh
          texture={brasaState.tex}
          rotation={[0, 0, 0]}
          scale={19.6}
          chassisColor="#E2E8E2"
          lightFrame
        />
      </group>

      {/* iPhone 2 (Centro — Desentupidora Guri real, ângulo central do leque) */}
      <group position={[-0.08, -0.58, 0.14]} rotation={[0.03, Math.PI - 0.50, -0.11]}>
        <IPhone15ProMesh
          texture={guriState.tex}
          rotation={[0, 0, 0]}
          scale={20.0}
          chassisColor="#E2E8E2"
          lightFrame
        />
      </group>

      {/* iPhone 3 (Direita/Fundo — página clara real, subindo para o Card 3 fechando o leque) */}
      <group position={[0.92, -0.34, -0.18]} rotation={[0.02, Math.PI - 0.58, 0.02]}>
        <IPhone15ProMesh
          texture={studioState.tex}
          rotation={[0, 0, 0]}
          scale={20.4}
          chassisColor="#E2E8E2"
          lightFrame
        />
      </group>
    </>
  );
};

/**
 * Card 3 — Páginas Interativas (#FA908A)
 * Recebe a parte superior dos 3 iPhones 3D que sobem do Card 5.
 */
export const BentoInteractivePagesCard: React.FC = () => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.interactive }}
      className="nx-bento-lit relative md:col-span-4 rounded-3xl p-6 flex flex-col justify-between overflow-visible min-h-[172px] md:min-h-[232px] text-[#0A0A0B] z-10"
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.18 }}
        className="space-y-1.5 max-w-[230px]"
      >
        <h3 className="text-[26px] sm:text-[28px] font-bold tracking-tight leading-[1.06]">
          Páginas Interativas
        </h3>
        <p className="text-[13px] text-[#0A0A0B]/78 leading-snug font-medium">
          Links na bio com cupons, carrosséis e foco total em conversão mobile.
        </p>
      </motion.div>

      <div className="hidden md:block h-16" aria-hidden="true" />
    </motion.div>
  );
};

/**
 * Card 5 — Customização (#C6B2EC)
 * Barra branca de 5 ícones vazando pela esquerda + 3 iPhones 3D fixos de frente invadindo o Card 3 acima.
 */
export const BentoCustomizationCard: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(containerRef);
  const isMobile = useIsBentoMobile();
  const [activeToolIdx, setActiveToolIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveToolIdx((prev) => (prev + 1) % TOOLBAR_ITEMS.length);
    }, 1700);
    return () => window.clearInterval(id);
  }, []);

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.customization }}
      className="nx-bento-lit relative md:col-span-9 rounded-3xl p-6 sm:p-7 flex flex-col justify-between overflow-visible min-h-[262px] text-[#0A0A0B] z-20"
    >
      {/* Coluna esquerda: Título + Barra de 5 botões transpassando a borda esquerda + Subtítulo */}
      <div className="relative z-30 md:max-w-[44%] flex flex-col justify-between gap-4 h-full">
        <motion.h3
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, delay: 0.14 }}
          className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-[1.06]"
        >
          Customização
        </motion.h3>

        {/* Barra branca saindo sutilmente pela lateral esquerda (fiel à Referência 7) */}
        <div
          className="md:-ml-12 lg:-ml-14 md:w-[348px] rounded-2xl bg-white p-2.5 shadow-[0_16px_38px_rgba(10,10,11,0.16)] border border-black/6 grid grid-cols-5 gap-1.5 select-none"
          aria-label="Ferramentas de personalização NEO"
        >
          {TOOLBAR_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isActive = idx === activeToolIdx;
            return (
              <div
                key={item.id}
                className={`rounded-xl py-2 px-1 flex flex-col items-center justify-center gap-1 transition-all duration-300 ${
                  isActive
                    ? 'bg-[#0A0A0B] text-[#D4FF00] scale-[1.05] shadow-sm'
                    : 'text-[#0A0A0B]/75'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="text-[10px] font-bold leading-none">{item.label}</span>
              </div>
            );
          })}
        </div>

        <p className="text-[13.5px] text-[#0A0A0B]/78 leading-relaxed font-medium">
          Monte blocos, fotos, cores e fontes com a cara da sua marca em poucos cliques.
        </p>
      </div>

      {/* Direita: 3 iPhones 3D fixos de frente invadindo o Card 3 acima e recortados rente à base do Card 5 */}
      {!isMobile ? (
        <div
          aria-label="Três variações de Agregadores de Links NEO em iPhones 3D"
          style={{ clipPath: 'inset(-180px 0px 0px -24px round 0 0 24px 24px)' }}
          className="hidden md:block absolute right-0 bottom-0 top-0 w-[56%] z-30 pointer-events-none select-none"
        >
          <div className="absolute right-0 -top-28 bottom-0 w-full">
            {inView && (
              <Canvas
                dpr={[1, 1.5]}
                frameloop={inView ? 'always' : 'demand'}
                camera={{ position: [0.0, 0.0, 5.7], fov: 34 }}
                gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
                style={{ background: 'transparent' }}
              >
                <Suspense fallback={null}>
                  <ThreePhonesBridgeScene />
                </Suspense>
              </Canvas>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-3 gap-2 px-1 select-none" aria-label="Variações de Agregadores de Links">
          {[
            { name: 'Brasa & Malte', src: '/assets/bento/linkhub-brasa.png', tilt: '-rotate-3 translate-y-1' },
            { name: 'Desentupidora Guri', src: '/assets/bento/linkhub-guri.png', tilt: 'rotate-0 -translate-y-1.5 z-10' },
            { name: 'NEO Claro', src: '/assets/bento/linkhub-studio.png', tilt: 'rotate-3 translate-y-1' }
          ].map((p) => (
            <div
              key={p.name}
              className={`rounded-[20px] p-1 bg-[#DCE3DC] shadow-[0_12px_24px_rgba(10,10,11,0.16)] transition-transform ${p.tilt}`}
            >
              <div className="relative rounded-[16px] overflow-hidden border-[2px] border-[#09090B] bg-[#09090B] h-[142px]">
                <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-7 h-1.5 rounded-full bg-black z-10" />
                <img
                  src={p.src}
                  alt={p.name}
                  loading="lazy"
                  className="w-full h-full object-cover object-top"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
};
