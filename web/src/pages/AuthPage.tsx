import React, { useState, useEffect, useId } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  AlertCircle,
  Scissors,
  Store,
  Briefcase,
  Layers,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Flame,
  Wrench,
  Shield
} from 'lucide-react';
import { apiFetch, setToken } from '../lib/api';
import ThemeToggle from '../components/ThemeToggle';
import LanguageToggle from '../components/LanguageToggle';
import NeoxyLogo from '../components/NeoxyLogo';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  prefillEmail?: string;
  onSuccess: (authData: any) => void;
  onBackToLanding: () => void;
}

interface AuthSlide {
  id: string;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  imageUrl: string;
}

const FALLBACK_SLIDES: AuthSlide[] = [
  {
    id: 'fallback-1',
    title: 'Landing Pages & Agregador de Links',
    subtitle: 'Páginas sob medida e links na bio com cupons, carrosséis interativos e métricas em tempo real.',
    badge: 'Web · NEO',
    imageUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'fallback-2',
    title: 'Agentes de IA 24h em Múltiplos Canais',
    subtitle: 'Atendimento humanizado no WhatsApp, Instagram e e-mail com transbordo imediato para a equipe.',
    badge: 'IA Multicanal',
    imageUrl: 'https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'fallback-3',
    title: 'Painel Unificado, Agenda & Operação',
    subtitle: 'Catálogo, clientes, agenda e atendimento em um único painel isolado para cada empresa.',
    badge: 'Plataforma NEO',
    imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80'
  }
];

const BUSINESS_PROFILES = [
  {
    type: 'SERVICES' as const,
    title: 'Serviços & Agenda',
    desc: 'Clínica, Pet, Estética, Oficina',
    segment: 'Clínica / Pet Shop / Estética / Serviços',
    icon: Scissors
  },
  {
    type: 'RETAIL' as const,
    title: 'Comércio & Varejo',
    desc: 'Ferragens, Lojas, Estoque',
    segment: 'Comércio & Materiais de Construção',
    icon: Store
  },
  {
    type: 'OFFICE' as const,
    title: 'Escritório & Contábil',
    desc: 'Boletos, Guias, Documentos',
    segment: 'Escritório Contábil / Consultoria',
    icon: Briefcase
  },
  {
    type: 'HYBRID' as const,
    title: 'Operação Completa',
    desc: 'Produtos + Serviços + Agenda',
    segment: 'Operação Mista (Varejo e Serviços)',
    icon: Layers
  }
];

const EMAIL_DOMAINS = ['@gmail.com', '@outlook.com', '@hotmail.com', '@clinica.com.br', '@empresa.com.br'];

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'login',
  prefillEmail = '',
  onSuccess,
  onBackToLanding
}) => {
  const emailId = useId();
  const passwordId = useId();
  const userNameId = useId();
  const companyNameId = useId();

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);

  const [email, setEmail] = useState(prefillEmail);
  const [password, setPassword] = useState(prefillEmail ? 'neo123' : '');
  const [showPass, setShowPass] = useState(false);

  // Campos de Registro
  const [userName, setUserName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [segment, setSegment] = useState('Clínica / Pet Shop / Estética / Serviços');
  const [businessType, setBusinessType] = useState<'SERVICES' | 'RETAIL' | 'OFFICE' | 'HYBRID'>('SERVICES');

  // Carrossel de Imagens gerenciado pelo Super Admin
  const [slides, setSlides] = useState<AuthSlide[]>(FALLBACK_SLIDES);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  // Validação e Autocomplete
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showEmailSuggestions, setShowEmailSuggestions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);

  function triggerShake() {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
    });
  }

  useEffect(() => {
    apiFetch('/api/public/auth-slides')
      .then((res) => {
        if (Array.isArray(res.slides) && res.slides.length > 0) {
          setSlides(res.slides);
        }
      })
      .catch(() => {
        // Mantém fallback local silenciosamente
      });
  }, []);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slides.length]);

  useEffect(() => {
    if (prefillEmail) {
      setEmail(prefillEmail);
      setPassword('neo123');
      setMode('login');
      setError(null);
    }
  }, [prefillEmail]);

  const atIndex = email.indexOf('@');
  const hasAt = atIndex >= 0;
  const localPart = hasAt ? email.slice(0, atIndex) : email;
  const typedDomain = hasAt ? email.slice(atIndex) : '';

  const emailSuggestions =
    localPart.length > 1 && !EMAIL_DOMAINS.some((d) => email.endsWith(d))
      ? EMAIL_DOMAINS.filter((d) => !hasAt || d.startsWith(typedDomain)).map((d) => localPart + d)
      : [];

  const fieldErrors: Record<string, string> = {};
  if (!email.trim()) {
    fieldErrors.email = 'E-mail é obrigatório';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fieldErrors.email = 'Informe um e-mail válido';
  }
  if (!password) {
    fieldErrors.password = 'Senha é obrigatória';
  } else if (password.length < 6) {
    fieldErrors.password = 'Mínimo de 6 caracteres';
  }
  if (mode === 'register') {
    if (!userName.trim()) fieldErrors.userName = 'Informe o nome do responsável';
    if (!companyName.trim()) fieldErrors.companyName = 'Informe o nome do estabelecimento';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ email: true, password: true, userName: true, companyName: true });
    if (Object.keys(fieldErrors).length > 0) {
      triggerShake();
      return;
    }

    setError(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
        setToken(res.token);
        onSuccess(res);
      } else {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            userName,
            email,
            password,
            companyName,
            segment,
            businessType
          })
        });
        setToken(res.token);
        onSuccess(res);
      }
    } catch (err: any) {
      setError(err.message || 'Falha na autenticação. Verifique suas credenciais.');
      triggerShake();
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('neo123');
    setTouched({});
    setError(null);
  }

  function handleSelectProfile(profile: (typeof BUSINESS_PROFILES)[number]) {
    setBusinessType(profile.type);
    setSegment(profile.segment);
  }

  const currentSlide = slides[activeSlideIdx % slides.length] || FALLBACK_SLIDES[0];
  const activeProfile = BUSINESS_PROFILES.find((p) => p.type === businessType) || BUSINESS_PROFILES[0];

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-between gap-4 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-6 transition-colors">
      {/* Textura sutil geométrica + brilho ambiente NEO Volt (compatível com Claro e Escuro) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-[0.06] dark:opacity-[0.075]"
          style={{
            backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
            backgroundSize: '24px 24px'
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 42% at 50% -6%, rgba(212, 255, 0, 0.13) 0%, rgba(189, 254, 1, 0.04) 46%, transparent 74%)'
          }}
        />
      </div>

      {/* Bloco centralizado fluido (sem cortes em 1366x768, 1080p @ 125% ou mobile) */}
      <div className="relative z-10 flex-1 flex flex-col justify-center gap-4 max-w-5xl w-full mx-auto">
        {/* Topo flutuante Apple Liquid Glass com Voltar e ThemeToggle */}
        <div className="w-full shrink-0 animate-fade-down">
          <div className="nx-liquid-glass rounded-full pl-4 sm:pl-5 pr-2 py-1.5 sm:py-2 flex items-center justify-between">
            <button
              onClick={onBackToLanding}
              className="inline-flex items-center gap-2 text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para a página inicial
            </button>
            <div className="flex items-center gap-2">
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </div>
        </div>

        {/* Cartão Centralizado Amplo em 2 Colunas (fundo sólido sem transparência) */}
        <div className="w-full animate-fade-up">
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-2xl shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-12 md:min-h-[540px]">
          {/* COLUNA ESQUERDA: Carrossel de Imagens / Promoções gerenciado pelo Admin (oculto no mobile para tela única sem scroll) */}
          <div className="hidden md:flex md:col-span-6 relative md:h-full bg-[#070708] overflow-hidden flex-col justify-between">
            {slides.map((slide, idx) => (
              <div
                key={slide.id}
                className={`absolute inset-0 transition-opacity duration-700 ${
                  idx === activeSlideIdx % slides.length ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <img
                  src={slide.imageUrl}
                  alt={slide.title}
                  className="w-full h-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(5,5,6,0.48) 0%, rgba(5,5,6,0.18) 45%, rgba(5,5,6,0.90) 100%)'
                  }}
                />
              </div>
            ))}

            {/* Marca NEO em branco absoluto no topo da vitrine */}
            <div className="relative z-10 p-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <NeoxyLogo variant="lockup" height={17} tone="white" />
                <div className="border-l border-white/20 pl-3">
                  <span className="text-[11px] text-white/80 block leading-none">
                    Soluções Digitais & IA
                  </span>
                </div>
              </div>

              {slides.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)
                    }
                    className="w-7 h-7 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/90 hover:bg-black/70 flex items-center justify-center transition-colors"
                    aria-label="Slide anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSlideIdx((prev) => (prev + 1) % slides.length)}
                    className="w-7 h-7 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/90 hover:bg-black/70 flex items-center justify-center transition-colors"
                    aria-label="Próximo slide"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Legenda e Indicadores do Carrossel no rodapé da imagem */}
            <div className="relative z-10 p-6 space-y-3">
              {currentSlide.badge && (
                <span className="inline-block px-3 py-0.5 rounded-full text-[11px] nx-volt-badge">
                  {currentSlide.badge}
                </span>
              )}
              <h2 className="text-[24px] font-bold text-white leading-tight">
                {currentSlide.title}
              </h2>
              {currentSlide.subtitle && (
                <p className="text-[14px] text-white/80 leading-relaxed max-w-md">
                  {currentSlide.subtitle}
                </p>
              )}

              {slides.length > 1 && (
                <div className="flex items-center gap-1.5 pt-1">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSlideIdx(idx)}
                      aria-label={`Ir para slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeSlideIdx % slides.length
                          ? 'w-8 bg-[#D4FF00]'
                          : 'w-2 bg-white/35 hover:bg-white/65'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* COLUNA DIREITA: Formulário de Login centralizado verticalmente */}
          <div className="md:col-span-6 p-5 sm:p-8 flex flex-col justify-between">
            {/* Identidade NEO compacta no mobile */}
            <div className="flex md:hidden items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--nx-border)]">
              <NeoxyLogo variant="lockup" height={17} />
              <span className="text-[10.5px] font-medium text-[var(--nx-muted)] truncate">
                Soluções Digitais & IA
              </span>
            </div>

            <div className="flex-1 flex flex-col justify-center py-1 sm:py-2">
              {/* Cabeçalho limpo de Acesso ao painel */}
              <div className="flex items-center justify-between gap-3 mb-5 pb-3.5 border-b border-[var(--nx-border)]">
                <div>
                  <h1 className="text-xl font-bold text-[var(--nx-text)] leading-tight">
                    Acesso ao painel
                  </h1>
                  <p className="text-xs text-[var(--nx-muted)] mt-0.5">
                    Entre com seu e-mail e senha.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  className={`nx-api-error mb-4 max-h-24 overflow-y-auto text-xs ${shaking ? 'nx-shake' : ''}`}
                  role="alert"
                  data-testid="auth-error-alert"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{error}</span>
                </div>
              )}

              {/* MODO LOGIN */}
              {mode === 'login' && (
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  className="flex flex-col gap-4"
                  data-testid="auth-login-form"
                >
                  <div
                    className={`nx-field !mb-0 ${
                      shaking && ((touched.email && fieldErrors.email) || error) ? 'nx-shake' : ''
                    }`}
                  >
                    <input
                      id={emailId}
                      type="email"
                      placeholder=" "
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setShowEmailSuggestions(true);
                        setError(null);
                      }}
                      onFocus={() => setShowEmailSuggestions(true)}
                      onBlur={() => {
                        setTouched((p) => ({ ...p, email: true }));
                        setTimeout(() => setShowEmailSuggestions(false), 150);
                      }}
                      className={(touched.email && fieldErrors.email) || error ? 'has-error' : ''}
                      disabled={loading}
                    />
                    <label htmlFor={emailId}>E-mail</label>

                    {showEmailSuggestions && emailSuggestions.length > 0 && (
                      <ul className="nx-email-suggestions">
                        {emailSuggestions.map((suggestion) => (
                          <li key={suggestion}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setEmail(suggestion);
                                setShowEmailSuggestions(false);
                              }}
                            >
                              <span className="font-semibold text-[var(--nx-text)]">{localPart}</span>
                              <span className="text-[var(--nx-muted)]">{suggestion.slice(localPart.length)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {touched.email && fieldErrors.email && (
                      <p className="nx-field-error">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div
                    className={`nx-field !mb-0 ${
                      shaking && ((touched.password && fieldErrors.password) || error) ? 'nx-shake' : ''
                    }`}
                  >
                    <input
                      id={passwordId}
                      type={showPass ? 'text' : 'password'}
                      placeholder=" "
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                      onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                      className={(touched.password && fieldErrors.password) || error ? 'has-error' : ''}
                      style={{ paddingRight: '42px' }}
                      disabled={loading}
                    />
                    <label htmlFor={passwordId}>Senha</label>
                    <button
                      type="button"
                      className="nx-field-suffix"
                      onClick={() => setShowPass((p) => !p)}
                      aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                      aria-pressed={showPass}
                      tabIndex={-1}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={showPass ? 'eye-off' : 'eye-on'}
                          initial={{ opacity: 0, scale: 0.72, rotate: -14 }}
                          animate={{ opacity: 1, scale: 1, rotate: 0 }}
                          exit={{ opacity: 0, scale: 0.72, rotate: 14 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                          className="inline-flex items-center justify-center"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </motion.span>
                      </AnimatePresence>
                    </button>
                    {touched.password && fieldErrors.password && (
                      <p className="nx-field-error">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="nx-btn-primary w-full py-3 px-4 text-sm mt-1"
                  >
                    {loading ? (
                      <>
                        <span className="nx-spinner" aria-hidden="true" />
                        Autenticando...
                      </>
                    ) : (
                      'Entrar no sistema'
                    )}
                  </button>
                </form>
              )}

              {/* MODO CRIAR CONTA / ETAPA 1: CAIXAS QUADRADAS 2x2 */}
              {mode === 'register' && registerStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3.5">
                    {BUSINESS_PROFILES.map((profile) => {
                      const Icon = profile.icon;
                      const isActive = businessType === profile.type;
                      return (
                        <button
                          key={profile.type}
                          type="button"
                          onClick={() => handleSelectProfile(profile)}
                          className={`nx-card-interactive p-4 text-left flex flex-col justify-between min-h-[132px] ${
                            isActive
                              ? '!border-[var(--nx-primary)] !bg-[var(--nx-primary-soft)]'
                              : ''
                          }`}
                        >
                          <div
                            className={
                              isActive
                                ? 'w-10 h-10 rounded-xl flex items-center justify-center bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] shadow-sm'
                                : 'nx-icon-tile nx-icon-tile--sm'
                            }
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="mt-3">
                            <div className="text-[15px] font-bold text-[var(--nx-text)]">
                              {profile.title}
                            </div>
                            <div className="text-[12px] text-[var(--nx-muted)] mt-0.5 leading-snug">
                              {profile.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setRegisterStep(2)}
                    className="nx-btn-primary w-full py-3 px-4 text-sm"
                  >
                    Continuar com {activeProfile.title}
                  </button>
                </div>
              )}

              {/* MODO CRIAR CONTA / ETAPA 2: DADOS DA CONTA */}
              {mode === 'register' && registerStep === 2 && (
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] text-xs">
                    <span className="font-semibold text-[var(--nx-primary)]">
                      Perfil: {activeProfile.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRegisterStep(1)}
                      className="font-medium text-[var(--nx-text)] hover:underline"
                    >
                      Alterar ramo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="nx-field !mb-0">
                      <input
                        id={userNameId}
                        type="text"
                        placeholder=" "
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        onBlur={() => setTouched((p) => ({ ...p, userName: true }))}
                        className={touched.userName && fieldErrors.userName ? 'has-error' : ''}
                        disabled={loading}
                      />
                      <label htmlFor={userNameId}>Seu nome completo</label>
                      {touched.userName && fieldErrors.userName && (
                        <p className="nx-field-error">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {fieldErrors.userName}
                        </p>
                      )}
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        id={companyNameId}
                        type="text"
                        placeholder=" "
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        onBlur={() => setTouched((p) => ({ ...p, companyName: true }))}
                        className={touched.companyName && fieldErrors.companyName ? 'has-error' : ''}
                        disabled={loading}
                      />
                      <label htmlFor={companyNameId}>Nome do estabelecimento</label>
                      {touched.companyName && fieldErrors.companyName && (
                        <p className="nx-field-error">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {fieldErrors.companyName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="nx-field !mb-0">
                    <input
                      id={emailId}
                      type="email"
                      placeholder=" "
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setShowEmailSuggestions(true);
                        setError(null);
                      }}
                      onFocus={() => setShowEmailSuggestions(true)}
                      onBlur={() => {
                        setTouched((p) => ({ ...p, email: true }));
                        setTimeout(() => setShowEmailSuggestions(false), 150);
                      }}
                      className={(touched.email && fieldErrors.email) || error ? 'has-error' : ''}
                      disabled={loading}
                    />
                    <label htmlFor={emailId}>E-mail</label>
                    {showEmailSuggestions && emailSuggestions.length > 0 && (
                      <ul className="nx-email-suggestions">
                        {emailSuggestions.map((suggestion) => (
                          <li key={suggestion}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setEmail(suggestion);
                                setShowEmailSuggestions(false);
                              }}
                            >
                              <span className="font-semibold text-[var(--nx-text)]">{localPart}</span>
                              <span className="text-[var(--nx-muted)]">{suggestion.slice(localPart.length)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {touched.email && fieldErrors.email && (
                      <p className="nx-field-error">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>

                  <div
                    className={`nx-field !mb-0 ${
                      shaking && ((touched.password && fieldErrors.password) || error) ? 'nx-shake' : ''
                    }`}
                  >
                    <input
                      id={passwordId}
                      type={showPass ? 'text' : 'password'}
                      placeholder=" "
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                      onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                      className={(touched.password && fieldErrors.password) || error ? 'has-error' : ''}
                      style={{ paddingRight: '42px' }}
                      disabled={loading}
                    />
                    <label htmlFor={passwordId}>Crie uma senha (mín. 6 caracteres)</label>
                    <button
                      type="button"
                      className="nx-field-suffix"
                      onClick={() => setShowPass((p) => !p)}
                      aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                      aria-pressed={showPass}
                      tabIndex={-1}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={showPass ? 'reg-eye-off' : 'reg-eye-on'}
                          initial={{ opacity: 0, scale: 0.72, rotate: -14 }}
                          animate={{ opacity: 1, scale: 1, rotate: 0 }}
                          exit={{ opacity: 0, scale: 0.72, rotate: 14 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                          className="inline-flex items-center justify-center"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </motion.span>
                      </AnimatePresence>
                    </button>
                    {touched.password && fieldErrors.password && (
                      <p className="nx-field-error">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="nx-btn-primary w-full py-3 px-4 text-sm mt-1"
                  >
                    {loading ? (
                      <>
                        <span className="nx-spinner" aria-hidden="true" />
                        Criando ambiente...
                      </>
                    ) : (
                      'Criar conta e abrir painel'
                    )}
                  </button>
                </form>
              )}
            </div>

            {/* Rodapé da coluna direita: Atalhos minimalistas (somente ícones) */}
            {mode === 'login' && (
              <div className="mt-4 sm:mt-5 pt-3.5 sm:pt-4 border-t border-[var(--nx-border)]">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-[11px] font-medium text-[var(--nx-muted)]">
                    Acesso rápido de demonstração
                  </span>
                  <span className="text-[10.5px] text-[var(--nx-subtle)] tabular-data">
                    senha: <code className="font-semibold text-[var(--nx-text)]">neo123</code>
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2" data-testid="auth-demo-icons">
                  {[
                    {
                      email: 'contato@brasaemalte.com.br',
                      label: 'Brasa & Malte Burger (Hamburgueria + Web Links)',
                      icon: Flame,
                      accent: true
                    },
                    {
                      email: 'contato@desentupidoraguri.com.br',
                      label: 'Desentupidora Guri (Agenda 24h + Web Links)',
                      icon: Wrench,
                      accent: true
                    },
                    {
                      email: 'contato@petshopamigofiel.com.br',
                      label: 'Clínica & Pet Amigo Fiel (Serviços & Agenda)',
                      icon: Scissors,
                      accent: false
                    },
                    {
                      email: 'contato@ferragensmarlene.com.br',
                      label: 'Ferragens Marlene (Comércio & Estoque)',
                      icon: Store,
                      accent: false
                    },
                    {
                      email: 'contato@primecontabil.com.br',
                      label: 'Prime Contábil (Escritório & Boletos)',
                      icon: Briefcase,
                      accent: false
                    },
                    {
                      email: 'admin@neoxy.ai',
                      label: 'Super Admin NEO (Módulos & Banners)',
                      icon: Shield,
                      accent: false
                    }
                  ].map((demo) => {
                    const DemoIcon = demo.icon;
                    const isSelected = email === demo.email;
                    return (
                      <button
                        key={demo.email}
                        type="button"
                        onClick={() => fillDemo(demo.email)}
                        title={demo.label}
                        aria-label={demo.label}
                        className={`h-10 rounded-xl border flex items-center justify-center transition-all active:scale-95 ${
                          isSelected
                            ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                            : demo.accent
                            ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] hover:border-[var(--nx-primary)]'
                            : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                        }`}
                      >
                        <DemoIcon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>

      {/* Rodapé discreto */}
      <div className="relative z-10 max-w-5xl w-full mx-auto text-center text-[11px] text-[var(--nx-subtle)] shrink-0">
        Sessão protegida via JWT · Isolamento Multi-Tenant ativo
      </div>
    </div>
  );
};
