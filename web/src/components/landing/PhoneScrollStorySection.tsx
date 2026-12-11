import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import {
  motion,
  useScroll,
  useSpring,
  useMotionValueEvent
} from 'motion/react';
import { ArrowDown } from 'lucide-react';
import { useLanguage, type Language } from '../LanguageProvider';
import IPhone15ProModel, { type WhatsAppScreenData } from './IPhone15ProModel';

interface StoryStep {
  title: string;
  body: string;
}

interface PhoneStoryCopy {
  eyebrow: string;
  heading: string;
  scrollHint: string;
  contactName: string;
  online: string;
  typing: string;
  today: string;
  inputPlaceholder: string;
  steps: StoryStep[];
  messages: {
    user1Caption: string;
    user1Time: string;
    bot1Text: string;
    bot1Time: string;
    user2Text: string;
    user2Time: string;
    bot2Text: string;
    bot2Time: string;
  };
}

const STORY_COPY: Record<Language, PhoneStoryCopy> = {
  pt: {
    eyebrow: 'Atendimento no WhatsApp',
    heading: 'Role para acompanhar uma conversa real no WhatsApp.',
    scrollHint: 'Role para avançar as mensagens',
    contactName: 'Ferragens Marlene',
    online: 'online',
    typing: 'digitando...',
    today: 'Hoje',
    inputPlaceholder: 'Mensagem',
    steps: [
      {
        title: 'O cliente manda foto ou pergunta direto',
        body: 'Chega pelo site, link da bio ou WhatsApp e envia a foto da peça do jeito que fala no dia a dia.'
      },
      {
        title: 'Identifica a peça e confere o estoque',
        body: 'Reconhece o item na imagem, verifica preço e disponibilidade reais no catálogo e responde em segundos.'
      },
      {
        title: 'Conversa natural sem "digite 1"',
        body: 'Responde como um atendente de balcão: direto, educado e com opção de retirada ou tele-entrega.'
      },
      {
        title: 'Reserva confirmada e equipe avisada',
        body: 'Quando o cliente confirma, tudo fica registrado no painel e sua equipe pode assumir em 1 clique.'
      }
    ],
    messages: {
      user1Caption: 'Opa, vocês têm essa ducha 220V a pronta entrega hoje?',
      user1Time: '14:32',
      bot1Text:
        'Opa, temos sim! A Ducha Elétrica 220V sai por R$ 129,90, disponível para retirada hoje no balcão ou tele-entrega. Quer que eu já deixe separada?',
      bot1Time: '14:32',
      user2Text: 'Pode separar uma por favor, passo aí às 16h.',
      user2Time: '14:33',
      bot2Text:
        'Combinado, já deixei reservada no balcão para você às 16h. Qualquer coisa é só chamar aqui.',
      bot2Time: '14:33'
    }
  },
  en: {
    eyebrow: 'WhatsApp experience',
    heading: 'Scroll to watch a real WhatsApp conversation unfold.',
    scrollHint: 'Scroll to advance messages',
    contactName: 'Marlene Hardware',
    online: 'online',
    typing: 'typing...',
    today: 'Today',
    inputPlaceholder: 'Message',
    steps: [
      {
        title: 'Customer sends a photo or question',
        body: 'Leads come from your landing page, bio link, or WhatsApp and ask naturally.'
      },
      {
        title: 'Identifies the item and checks live stock',
        body: 'Recognizes the part in the photo, confirms real catalog price and availability in seconds.'
      },
      {
        title: 'Natural conversation, zero menus',
        body: 'Replies like an experienced rep: clear, concise, offering pickup or local delivery.'
      },
      {
        title: 'Order logged and team notified',
        body: 'Once confirmed, the request appears in your dashboard with 1-click human handoff.'
      }
    ],
    messages: {
      user1Caption: 'Hey! Do you have this 220V shower unit in stock today?',
      user1Time: '14:32',
      bot1Text:
        'Yes, we have it in stock. The 220V Electric Unit is $49.90, ready for pickup today or local delivery. Would you like me to hold one?',
      bot1Time: '14:32',
      user2Text: 'Yes please, I will stop by at 4pm.',
      user2Time: '14:33',
      bot2Text:
        'All set, I reserved one at the front desk for 4pm. Let me know if you need anything else.',
      bot2Time: '14:33'
    }
  },
  es: {
    eyebrow: 'Atención en WhatsApp',
    heading: 'Desplázate para ver una conversación real en WhatsApp.',
    scrollHint: 'Baja para avanzar los mensajes',
    contactName: 'Ferretería Marlene',
    online: 'en línea',
    typing: 'escribiendo...',
    today: 'Hoy',
    inputPlaceholder: 'Mensaje',
    steps: [
      {
        title: 'El cliente envía foto o pregunta directa',
        body: 'Llega desde tu sitio, link de bio o WhatsApp y escribe de forma natural.'
      },
      {
        title: 'Identifica la pieza y consulta stock real',
        body: 'Reconoce el producto en la imagen y confirma precio y disponibilidad al instante.'
      },
      {
        title: 'Conversación natural sin "marca 1"',
        body: 'Responde como una persona del mostrador, ofreciendo retiro hoy o envío.'
      },
      {
        title: 'Reserva lista y equipo avisado',
        body: 'Todo queda registrado en tu panel con control humano en 1 clic.'
      }
    ],
    messages: {
      user1Caption: 'Hola, ¿tienen esta ducha 220V disponible para hoy?',
      user1Time: '14:32',
      bot1Text:
        'Hola, sí tenemos. La Ducha Eléctrica 220V cuesta $49,90, lista para retirar hoy o con envío. ¿Te la dejo reservada?',
      bot1Time: '14:32',
      user2Text: 'Sí por favor, paso a las 16h.',
      user2Time: '14:33',
      bot2Text:
        'Listo, ya quedó reservada en mostrador para las 16h. Cualquier consulta me escribes.',
      bot2Time: '14:33'
    }
  }
};

export const PhoneScrollStorySection: React.FC = () => {
  const { lang } = useLanguage();
  const copy = STORY_COPY[lang];
  const containerRef = useRef<HTMLElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const scrollValueRef = useRef(0);
  const [activeStep, setActiveStep] = useState(1);
  const [isCanvasVisible, setIsCanvasVisible] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Pausa o loop WebGL 3D (frameloop="demand") sempre que o iPhone 3D estiver fora da tela
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsCanvasVisible(entries.some((e) => e.isIntersecting));
      },
      { rootMargin: '180px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end']
  });

  const progress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 26,
    mass: 0.25
  });

  useMotionValueEvent(progress, 'change', (v) => {
    scrollValueRef.current = v;
    if (v < 0.22) setActiveStep(1);
    else if (v < 0.52) setActiveStep(1);
    else if (v < 0.78) setActiveStep(2);
    else setActiveStep(3);
  });

  function jumpToStep(idx: number) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const docTop = window.scrollY + rect.top;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    const ratios = [0.05, 0.36, 0.66, 0.94];
    window.scrollTo({
      top: docTop + scrollable * ratios[idx],
      behavior: 'smooth'
    });
    setActiveStep(idx);
  }

  const screenData: WhatsAppScreenData = useMemo(
    () => ({
      contactName: copy.contactName,
      statusText: activeStep === 0 ? copy.typing : copy.online,
      today: copy.today,
      inputPlaceholder: copy.inputPlaceholder,
      activeStep,
      messages: copy.messages
    }),
    [copy, activeStep]
  );

  return (
    <section
      id="experiencia-ia"
      ref={containerRef}
      data-testid="phone-scroll-story-section"
      className="relative scroll-mt-24 lg:h-[250vh] border-t border-[var(--nx-border)] bg-[var(--nx-surface)]/55"
    >
      {/* Palco Sticky com folga exata abaixo da navbar fixa */}
      <div className="lg:sticky lg:top-0 lg:h-screen lg:pt-[88px] lg:pb-4 flex items-center py-20 overflow-x-clip">
        <div className="relative z-10 max-w-6xl mx-auto w-full px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-4 items-center">
          {/* COLUNA ESQUERDA: Explicação interativa sincronizada ao scroll */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--nx-volt-ink)]">
                <span className="w-2 h-2 rounded-full bg-[#D4FF00] ring-2 ring-[#BDFE01]/40" />
                {copy.eyebrow}
              </span>
              <h2 className="text-2xl sm:text-3xl lg:text-[32px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.14]">
                {copy.heading}
              </h2>
            </div>

            <div className="relative pl-4 space-y-2">
              <div className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-[var(--nx-border-strong)] overflow-hidden">
                <motion.div
                  style={{ scaleY: progress, transformOrigin: 'top' }}
                  className="w-full h-full bg-[#D4FF00]"
                />
              </div>

              {copy.steps.map((step, idx) => {
                const isActive = activeStep === idx;
                return (
                  <button
                    key={step.title}
                    type="button"
                    onClick={() => jumpToStep(idx)}
                    className={`w-full text-left rounded-xl px-3.5 py-2.5 border transition-all duration-300 ${
                      isActive
                        ? 'bg-[var(--nx-surface)] border-[var(--nx-volt-border)] shadow-sm'
                        : 'bg-transparent border-transparent opacity-65 hover:opacity-100 hover:bg-[var(--nx-surface)]/45'
                    }`}
                  >
                    <div className="text-[14px] font-bold text-[var(--nx-text)] leading-snug">
                      {step.title}
                    </div>
                    <p className="text-[12.5px] text-[var(--nx-muted)] leading-snug mt-0.5">
                      {step.body}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="hidden lg:inline-flex items-center gap-2 text-xs text-[var(--nx-subtle)] pt-0.5">
              <ArrowDown className="w-3.5 h-3.5 text-[var(--nx-volt-ink)]" />
              <span>{copy.scrollHint}</span>
            </div>

            {/* Controle rápido de 1 toque no mobile (< lg) para alternar as mensagens sem precisar rolar muito */}
            <div className="lg:hidden flex items-center gap-2 overflow-x-auto no-scrollbar pt-1 pb-0.5">
              {copy.steps.map((step, idx) => {
                const isActive = activeStep === idx;
                return (
                  <button
                    key={`mob-${step.title}`}
                    type="button"
                    onClick={() => {
                      setActiveStep(idx);
                      scrollValueRef.current = idx / 3;
                    }}
                    className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors ${
                      isActive
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                        : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                    }`}
                  >
                    {idx + 1}. {step.title.split(' ').slice(0, 2).join(' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* COLUNA DIREITA: Modelo 3D real Apple iPhone 15 Pro Max (GLB) em escala ampla */}
          <div
            ref={canvasWrapRef}
            data-testid="iphone17-3d-mockup"
            className="lg:col-span-7 h-[520px] sm:h-[600px] lg:h-[min(680px,calc(100vh-104px))] w-full relative flex items-center justify-center"
          >
            {/* Sombra ambiente de estúdio projetada contra o fundo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[12%] bottom-[10%] left-[24%] right-[20%] rounded-[64px] blur-3xl opacity-35 dark:opacity-55"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 54%, rgba(9, 9, 11, 0.38) 0%, rgba(9, 9, 11, 0.14) 48%, transparent 74%)'
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 w-[260px] h-[30px] rounded-full blur-xl bg-black/25 dark:bg-black/65"
            />

            <Canvas
              frameloop={isCanvasVisible ? 'always' : 'demand'}
              shadows={!isMobileViewport}
              dpr={isMobileViewport ? [1, 1.35] : [1, 2]}
              camera={{ position: [0, 0, 8.2], fov: 35 }}
              gl={{ antialias: !isMobileViewport, alpha: true, powerPreference: 'default' }}
            >
              <ambientLight intensity={0.95} />
              <directionalLight
                position={[6, 8, 7]}
                intensity={2.6}
                castShadow={!isMobileViewport}
                shadow-mapSize={isMobileViewport ? [512, 512] : [1024, 1024]}
              />
              <directionalLight position={[-7, 3, 5]} intensity={1.55} color="#E6FF6A" />
              <directionalLight position={[0, -5, 5]} intensity={0.95} color="#FFFFFF" />

              <Environment resolution={isMobileViewport ? 128 : 256}>
                <Lightformer
                  form="rect"
                  intensity={3.2}
                  position={[-5, 3, 5]}
                  scale={[4, 10, 1]}
                  rotation={[0, Math.PI / 3, 0]}
                />
                <Lightformer
                  form="rect"
                  intensity={2.5}
                  position={[6, 4, 5]}
                  scale={[4.5, 8, 1]}
                  rotation={[0, -Math.PI / 3, 0]}
                />
                <Lightformer
                  form="ring"
                  intensity={1.8}
                  position={[0, 6, 3]}
                  scale={6}
                  rotation={[Math.PI / 2, 0, 0]}
                />
                <Lightformer
                  form="rect"
                  intensity={1.5}
                  position={[0, -5, 4]}
                  scale={[6, 2, 1]}
                  rotation={[-Math.PI / 3, 0, 0]}
                />
              </Environment>

              <Suspense fallback={null}>
                <IPhone15ProModel
                  scrollValueRef={scrollValueRef}
                  screenData={screenData}
                />
              </Suspense>

              <ContactShadows
                frames={1}
                resolution={isMobileViewport ? 128 : 256}
                position={[0, -2.42, 0]}
                opacity={0.52}
                scale={7.5}
                blur={2.0}
                far={4.8}
                color="#09090B"
              />
            </Canvas>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PhoneScrollStorySection;
