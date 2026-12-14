import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Store,
  Stethoscope,
  PawPrint,
  Briefcase,
  Utensils,
  Layers,
  Globe,
  LayoutTemplate,
  Link2,
  MessageSquare,
  Instagram,
  Mail,
  Workflow,
  Code2,
  Plus,
  Send,
  Check,
  CheckCircle2,
  AlertCircle,
  Zap,
  Calendar,
  Search
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import ThemeToggle from '../ThemeToggle';
import LanguageToggle from '../LanguageToggle';
import NeoxyLogo from '../NeoxyLogo';
import { useLanguage, type Language } from '../LanguageProvider';

interface ServiceInquiryTabProps {
  onBackToLanding: () => void;
}

const EMAIL_DOMAINS = ['@gmail.com', '@outlook.com', '@hotmail.com', '@icloud.com', '@empresa.com.br'];

const NICHES = [
  {
    id: 'Comércio & Varejo',
    icon: Store,
    idleTile:
      'bg-sky-500/12 text-sky-700 border-sky-500/25 dark:bg-sky-400/15 dark:text-sky-300 dark:border-sky-400/25',
    selectedBorder: '!border-sky-600/70 dark:!border-sky-400/70',
    selectedBg: '!bg-sky-500/[0.07] dark:!bg-sky-400/[0.09]',
    selectedTile: 'bg-sky-600 text-white dark:bg-sky-400 dark:text-[#09090B]'
  },
  {
    id: 'Saúde & Clínicas',
    icon: Stethoscope,
    idleTile:
      'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:bg-emerald-400/15 dark:text-emerald-300 dark:border-emerald-400/25',
    selectedBorder: '!border-emerald-600/70 dark:!border-emerald-400/70',
    selectedBg: '!bg-emerald-500/[0.07] dark:!bg-emerald-400/[0.09]',
    selectedTile: 'bg-emerald-600 text-white dark:bg-emerald-400 dark:text-[#09090B]'
  },
  {
    id: 'Pet & Serviços',
    icon: PawPrint,
    idleTile:
      'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:bg-amber-400/15 dark:text-amber-300 dark:border-amber-400/25',
    selectedBorder: '!border-amber-600/70 dark:!border-amber-400/70',
    selectedBg: '!bg-amber-500/[0.08] dark:!bg-amber-400/[0.09]',
    selectedTile: 'bg-amber-500 text-[#09090B] dark:bg-amber-400 dark:text-[#09090B]'
  },
  {
    id: 'Escritório & Consultoria',
    icon: Briefcase,
    idleTile:
      'bg-slate-500/12 text-slate-700 border-slate-500/25 dark:bg-zinc-400/15 dark:text-zinc-200 dark:border-zinc-400/25',
    selectedBorder: '!border-slate-700/70 dark:!border-zinc-300/70',
    selectedBg: '!bg-slate-500/[0.07] dark:!bg-zinc-300/[0.08]',
    selectedTile: 'bg-slate-800 text-white dark:bg-zinc-200 dark:text-[#09090B]'
  },
  {
    id: 'Alimentação & Delivery',
    icon: Utensils,
    idleTile:
      'bg-orange-500/12 text-orange-700 border-orange-500/25 dark:bg-orange-400/15 dark:text-orange-300 dark:border-orange-400/25',
    selectedBorder: '!border-orange-600/70 dark:!border-orange-400/70',
    selectedBg: '!bg-orange-500/[0.07] dark:!bg-orange-400/[0.09]',
    selectedTile: 'bg-orange-600 text-white dark:bg-orange-400 dark:text-[#09090B]'
  },
  {
    id: 'Outro segmento',
    icon: Layers,
    idleTile:
      'bg-lime-500/15 text-lime-800 border-lime-600/30 dark:bg-[#D4FF00]/15 dark:text-[#D4FF00] dark:border-[#D4FF00]/30',
    selectedBorder: '!border-[#0A0A0B] dark:!border-[#D4FF00]',
    selectedBg: '!bg-[var(--nx-primary-soft)]',
    selectedTile: 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#09090B]'
  }
] as const;

const SERVICES = [
  { id: 'Criação de Landing Page', label: 'Landing Page', icon: Globe },
  { id: 'Site Institucional', label: 'Site Institucional', icon: LayoutTemplate },
  { id: 'Agregador de Links', label: 'Agregador de Links', icon: Link2 },
  { id: 'IA para WhatsApp', label: 'IA WhatsApp', icon: MessageSquare },
  { id: 'IA para Instagram', label: 'IA Instagram', icon: Instagram },
  { id: 'IA para E-mail', label: 'IA para E-mail', icon: Mail },
  { id: 'Automação de Processos', label: 'Automação de Processos', icon: Workflow },
  { id: 'Software sob medida', label: 'Software sob medida', icon: Code2 },
  { id: 'Outro', label: 'Outro', icon: Plus }
] as const;

const URGENCY_OPTIONS = [
  { id: 'O quanto antes', icon: Zap },
  { id: 'Próximos 30 dias', icon: Calendar },
  { id: 'Só pesquisando', icon: Search }
] as const;

const COPY: Record<
  Language,
  {
    back: string;
    title: string;
    steps: [string, string, string, string];
    nichePrompt: string;
    otherNicheLabel: string;
    interestPrompt: string;
    interestHint: string;
    detailsPrompt: string;
    urgencyPrompt: string;
    contactPrompt: string;
    otherLabel: string;
    next: string;
    prev: string;
    change: string;
    name: string;
    company: string;
    phone: string;
    email: string;
    messageLabel: string;
    messagePlaceholder: string;
    submit: string;
    sending: string;
    doneTitle: string;
    doneBody: string;
    doneBtn: string;
  }
> = {
  pt: {
    back: 'Voltar para a página inicial',
    title: 'Solicitar projeto',
    steps: ['Nicho', 'Serviço', 'Detalhes', 'Contato'],
    nichePrompt: 'Qual é o segmento da sua empresa?',
    otherNicheLabel: 'Qual é o ramo da sua empresa?',
    interestPrompt: 'O que você precisa para o seu negócio?',
    interestHint: 'Selecione uma ou mais opções',
    detailsPrompt: 'Conte um pouco sobre o seu objetivo e prazo.',
    urgencyPrompt: 'Para quando você precisa?',
    contactPrompt: 'Por onde podemos falar com você?',
    otherLabel: 'Qual outra solução você procura?',
    next: 'Continuar',
    prev: 'Voltar',
    change: 'Alterar',
    name: 'Seu nome completo',
    company: 'Empresa ou @ do Instagram (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'E-mail',
    messageLabel: 'Conte sobre o seu projeto (opcional)',
    messagePlaceholder:
      'Ex: Quero um site para captar clientes pelo Google e uma IA no WhatsApp para responder dúvidas fora do horário comercial...',
    submit: 'Enviar solicitação',
    sending: 'Enviando...',
    doneTitle: 'Solicitação recebida!',
    doneBody: 'Enviamos uma confirmação no seu WhatsApp e e-mail.',
    doneBtn: 'Voltar ao início'
  },
  en: {
    back: 'Back to home',
    title: 'Request project',
    steps: ['Industry', 'Service', 'Details', 'Contact'],
    nichePrompt: 'What industry is your business in?',
    otherNicheLabel: 'What is your business industry?',
    interestPrompt: 'What do you need for your business?',
    interestHint: 'Select one or more options',
    detailsPrompt: 'Tell us briefly about your goal and timeline.',
    urgencyPrompt: 'When do you need it?',
    contactPrompt: 'How can we reach you?',
    otherLabel: 'What other solution are you looking for?',
    next: 'Continue',
    prev: 'Back',
    change: 'Edit',
    name: 'Full name',
    company: 'Company or Instagram @ (optional)',
    phone: 'Phone / WhatsApp',
    email: 'Email',
    messageLabel: 'Tell us about your project (optional)',
    messagePlaceholder:
      'e.g. I want a website to capture leads from Google and a WhatsApp AI to reply to customers after business hours...',
    submit: 'Send request',
    sending: 'Sending...',
    doneTitle: 'Request received!',
    doneBody: 'We sent a confirmation to your WhatsApp and email.',
    doneBtn: 'Back to home'
  },
  es: {
    back: 'Volver al inicio',
    title: 'Solicitar proyecto',
    steps: ['Rubro', 'Servicio', 'Detalles', 'Contacto'],
    nichePrompt: '¿Cuál es el rubro de tu empresa?',
    otherNicheLabel: '¿Cuál es el rubro de tu empresa?',
    interestPrompt: '¿Qué necesitas para tu negocio?',
    interestHint: 'Selecciona una o más opciones',
    detailsPrompt: 'Cuéntanos sobre tu objetivo y plazo.',
    urgencyPrompt: '¿Para cuándo lo necesitas?',
    contactPrompt: '¿Cómo podemos contactarte?',
    otherLabel: '¿Qué otra solución buscas?',
    next: 'Continuar',
    prev: 'Volver',
    change: 'Editar',
    name: 'Nombre completo',
    company: 'Empresa o @ de Instagram (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'Correo electrónico',
    messageLabel: 'Cuéntanos sobre tu proyecto (opcional)',
    messagePlaceholder:
      'Ej: Quiero un sitio para captar clientes desde Google y una IA en WhatsApp para responder dudas fuera de horario...',
    submit: 'Enviar solicitud',
    sending: 'Enviando...',
    doneTitle: '¡Solicitud recibida!',
    doneBody: 'Enviamos una confirmación a tu WhatsApp y correo electrónico.',
    doneBtn: 'Volver al inicio'
  }
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatBrPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export const ServiceInquiryTab: React.FC<ServiceInquiryTabProps> = ({ onBackToLanding }) => {
  const { lang } = useLanguage();
  const t = COPY[lang];

  const otherNicheId = useId();
  const otherId = useId();
  const nameId = useId();
  const companyId = useId();
  const phoneId = useId();
  const emailId = useId();
  const messageId = useId();

  // Nova ordem das 4 etapas: 1 Nicho -> 2 Serviço -> 3 Detalhes & Urgência -> 4 Contato
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [niche, setNiche] = useState<string>(NICHES[0].id);
  const [otherNiche, setOtherNiche] = useState('');
  const [interests, setInterests] = useState<string[]>(['Criação de Landing Page']);
  const [otherInterest, setOtherInterest] = useState('');
  const [urgency, setUrgency] = useState<string>(URGENCY_OPTIONS[0].id);
  const [message, setMessage] = useState('');

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showEmailSuggestions, setShowEmailSuggestions] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [shaking, setShaking] = useState(false);

  function triggerShake() {
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      setTimeout(() => setShaking(false), 380);
    });
  }

  // Portal positioning para o dropdown de e-mail nunca cortar na borda do card
  const emailFieldRef = useRef<HTMLDivElement | null>(null);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const hasOtherNiche = niche === 'Outro segmento';
  const hasOther = interests.includes('Outro');
  const resolvedNiche =
    hasOtherNiche && otherNiche.trim() ? `Outro: ${otherNiche.trim()}` : niche;

  function toggleInterest(id: string) {
    setInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setError(null);
  }

  function goToStep(target: 1 | 2 | 3 | 4) {
    setError(null);
    if (target > 1 && hasOtherNiche && otherNiche.trim().length < 2) {
      setError('Informe qual é o ramo da sua empresa.');
      triggerShake();
      return;
    }
    if (target > 2 && interests.length === 0) {
      setError('Selecione pelo menos um serviço.');
      triggerShake();
      return;
    }
    setStep(target);
  }

  const atIndex = email.indexOf('@');
  const hasAt = atIndex >= 0;
  const localPart = hasAt ? email.slice(0, atIndex) : email;
  const typedDomain = hasAt ? email.slice(atIndex) : '';
  const emailSuggestions =
    localPart.trim().length > 1 && !EMAIL_DOMAINS.some((d) => email.toLowerCase().endsWith(d))
      ? EMAIL_DOMAINS.filter((d) => !hasAt || d.startsWith(typedDomain.toLowerCase())).map(
          (d) => localPart.trim() + d
        )
      : [];

  const isDropdownVisible =
    step === 4 && showEmailSuggestions && emailSuggestions.length > 0 && !submitting;

  useLayoutEffect(() => {
    if (!isDropdownVisible) {
      setDropdownRect(null);
      return;
    }
    const updatePosition = () => {
      const el = emailFieldRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const estimatedHeight = Math.min(emailSuggestions.length * 40 + 12, 220);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight + 16;
      setDropdownRect({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: rect.left,
        width: rect.width,
        openUpward
      });
    };
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isDropdownVisible, emailSuggestions.length]);

  useEffect(() => {
    if (step !== 4) setShowEmailSuggestions(false);
  }, [step]);

  // Validação imediata em tempo real (Etapa 4: Contato)
  const contactErrors: Record<string, string> = {};
  if (name.trim().length < 2) {
    contactErrors.name = 'Informe seu nome completo';
  }
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 10) {
    contactErrors.phone = 'Informe DDD + número válido';
  }
  if (!email.trim()) {
    contactErrors.email = 'Informe seu e-mail';
  } else if (!EMAIL_REGEX.test(email.trim())) {
    contactErrors.email = 'Digite um e-mail válido (ex: nome@gmail.com)';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setTouched({ name: true, phone: true, email: true });

    if (Object.keys(contactErrors).length > 0) {
      setError('Revise os campos destacados para enviar sua solicitação.');
      triggerShake();
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/public/leads', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          company: company.trim() || null,
          niche: resolvedNiche,
          interests,
          otherInterest: hasOther ? otherInterest.trim() : null,
          urgency,
          phone: phone.trim(),
          email: email.trim().toLowerCase(),
          message: message.trim() || null
        })
      });
      setShowEmailSuggestions(false);
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar solicitação. Tente novamente.');
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      data-testid="service-inquiry-tab"
      className="relative min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-6 transition-colors"
    >
      {/* Textura geométrica sutil + brilho ambiente NEO Volt (consistente com AuthPage) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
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

      {/* Bloco centralizado fluido em 4 etapas */}
      <div className="relative z-10 max-w-3xl w-full mx-auto flex flex-col gap-3.5 sm:gap-5">
        {/* Topo flutuante Apple Liquid Glass */}
        <div className="w-full shrink-0 animate-fade-down select-none">
          <div className="nx-liquid-glass rounded-full pl-4 sm:pl-5 pr-2 py-1.5 sm:py-2 flex items-center justify-between">
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-2 text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.back}</span>
            </button>
            <div className="flex items-center gap-2">
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </div>
        </div>

        {/* Cartão Principal (fundo sólido sem transparência e sem overflow-hidden para dropdowns) */}
        <div className="w-full animate-fade-up">
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-2xl shadow-lg">
            {/* Cabeçalho + barra de progresso 4 etapas */}
            <div className="px-5 sm:px-7 py-4 border-b border-[var(--nx-border)] space-y-3 select-none">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <NeoxyLogo variant="cube" height={19} />
                  <h1 className="text-base sm:text-lg font-bold tracking-tight">{t.title}</h1>
                </div>

                {!submitted && (
                  <span className="text-[11px] font-semibold text-[var(--nx-muted)] tabular-data">
                    {step} / 4 · {t.steps[step - 1]}
                  </span>
                )}
              </div>

              {!submitted && (
                <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="Etapas">
                  {([1, 2, 3, 4] as const).map((idx) => {
                    const isCurrent = step === idx;
                    const isDone = step > idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => idx < step && setStep(idx)}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                          isCurrent
                            ? 'bg-[#0A0A0B] dark:bg-[#D4FF00]'
                            : isDone
                            ? 'bg-[#0A0A0B]/45 dark:bg-[#D4FF00]/50 cursor-pointer'
                            : 'bg-[var(--nx-border-strong)] cursor-default'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 sm:p-7">
              {error && (
                <div
                  role="alert"
                  className="mb-3.5 flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--nx-error-bg)] border border-[var(--nx-error)]/30 text-xs font-medium text-[var(--nx-error)]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {submitted ? (
                <div
                  data-testid="inquiry-success-state"
                  className="py-8 text-center max-w-md mx-auto space-y-4 select-none"
                >
                  <div className="w-12 h-12 rounded-2xl nx-volt-badge mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6 text-[#09090B]" />
                  </div>
                  <h2 className="text-xl font-bold">{t.doneTitle}</h2>
                  <p className="text-sm text-[var(--nx-muted)] leading-relaxed">{t.doneBody}</p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onBackToLanding}
                      className="nx-btn-primary px-6 py-3 text-sm"
                    >
                      {t.doneBtn}
                    </button>
                  </div>
                </div>
              ) : step === 1 ? (
                /* ETAPA 1: NICHO (com cores harmoniosas por nicho + campo imediato para "Outro segmento") */
                <div className="space-y-4" data-testid="inquiry-step-1">
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)] select-none">
                    {t.nichePrompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {NICHES.map((item) => {
                      const Icon = item.icon;
                      const selected = niche === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNiche(item.id);
                            setError(null);
                          }}
                          className={`nx-card-interactive px-3.5 py-2.5 sm:py-3 text-left flex items-center justify-between gap-3 !rounded-xl select-none transition-all ${
                            selected ? `${item.selectedBorder} ${item.selectedBg}` : ''
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                selected ? `${item.selectedTile} border-transparent shadow-sm` : item.idleTile
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="text-[13px] font-bold text-[var(--nx-text)] truncate">
                              {item.id}
                            </span>
                          </span>
                          {selected && (
                            <Check className="w-4 h-4 text-[var(--nx-text)] shrink-0 opacity-80" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {hasOtherNiche && (
                    <div
                      className={`nx-field !mb-0 pt-0.5 animate-fade-up ${
                        shaking && otherNiche.trim().length < 2 ? 'nx-shake' : ''
                      }`}
                    >
                      <input
                        id={otherNicheId}
                        type="text"
                        placeholder=" "
                        data-testid="inquiry-other-niche-input"
                        value={otherNiche}
                        onChange={(e) => {
                          setOtherNiche(e.target.value);
                          setError(null);
                        }}
                        maxLength={90}
                        autoFocus
                      />
                      <label htmlFor={otherNicheId}>{t.otherNicheLabel}</label>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      data-testid="inquiry-next-btn"
                      onClick={() => goToStep(2)}
                      className="nx-btn-primary w-full sm:w-auto h-11 px-7 text-sm select-none"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : step === 2 ? (
                /* ETAPA 2: SERVIÇOS / INTERESSE (consultivo + subtítulo + Site Institucional + Automação) */
                <div className="space-y-4" data-testid="inquiry-step-2">
                  <div className="space-y-0.5 select-none">
                    <p className="text-xs sm:text-sm font-semibold text-[var(--nx-text)]">
                      {t.interestPrompt}
                    </p>
                    <p className="text-[11.5px] text-[var(--nx-muted)]">{t.interestHint}</p>
                  </div>

                  <div
                    className={`grid grid-cols-2 gap-2.5 ${
                      shaking && interests.length === 0 ? 'nx-shake' : ''
                    }`}
                  >
                    {SERVICES.map((srv) => {
                      const Icon = srv.icon;
                      const active = interests.includes(srv.id);
                      const isOther = srv.id === 'Outro';
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => toggleInterest(srv.id)}
                          className={`min-h-[50px] px-3 sm:px-3.5 py-2.5 rounded-xl text-[12px] sm:text-xs font-semibold border-[1.5px] transition-all flex items-center justify-between gap-2 text-left select-none ${
                            isOther ? 'col-span-2 justify-center sm:justify-between' : ''
                          } ${
                            active
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-[var(--nx-primary)] shadow-sm'
                              : 'bg-[var(--nx-surface)] border-[var(--nx-border-strong)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="leading-[1.2]">{srv.label}</span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {hasOther && (
                    <div className="nx-field !mb-0 pt-0.5 animate-fade-up">
                      <input
                        id={otherId}
                        type="text"
                        placeholder=" "
                        value={otherInterest}
                        onChange={(e) => setOtherInterest(e.target.value)}
                        maxLength={140}
                      />
                      <label htmlFor={otherId}>{t.otherLabel}</label>
                    </div>
                  )}

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1.5 select-none">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="nx-btn-secondary col-span-5 sm:w-auto h-11 px-4 text-sm justify-center"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <span>{t.prev}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="inquiry-step2-next-btn"
                      onClick={() => goToStep(3)}
                      className="nx-btn-primary col-span-7 sm:w-auto h-11 px-6 text-sm justify-center"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              ) : step === 3 ? (
                /* ETAPA 3: DETALHES E URGÊNCIA (antes era Etapa 4 — aumenta conversão antes de pedir contato) */
                <div className="space-y-4" data-testid="inquiry-step-3">
                  {/* Resumo compacto com botão Alterar */}
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] text-xs select-none">
                    <span className="font-semibold text-[var(--nx-text)] truncate">
                      {resolvedNiche} · {interests.join(', ')}
                      {hasOther && otherInterest ? ` (${otherInterest})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="font-semibold text-[var(--nx-text)] hover:underline shrink-0"
                    >
                      {t.change}
                    </button>
                  </div>

                  {/* Chips de Urgência / Prioridade */}
                  <div className="space-y-2">
                    <p className="text-xs sm:text-[13px] font-semibold text-[var(--nx-text)] select-none">
                      {t.urgencyPrompt}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {URGENCY_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = urgency === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`inquiry-urgency-${opt.id}`}
                            onClick={() => setUrgency(opt.id)}
                            className={`h-11 px-3 rounded-xl text-xs font-semibold border-[1.5px] transition-all inline-flex items-center justify-center gap-2 select-none ${
                              active
                                ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-[var(--nx-primary)] shadow-sm'
                                : 'bg-[var(--nx-surface)] border-[var(--nx-border-strong)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="whitespace-nowrap">{opt.id}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Caixa de Mensagem com exemplo prático visível */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor={messageId}
                      className="block text-xs font-medium text-[var(--nx-muted)] select-none"
                    >
                      {t.messageLabel}
                    </label>
                    <textarea
                      id={messageId}
                      rows={4}
                      placeholder={t.messagePlaceholder}
                      data-testid="inquiry-message-input"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1200}
                      disabled={submitting}
                      className="w-full rounded-xl bg-[var(--nx-surface)] border-[1.5px] border-[var(--nx-border-strong)] px-3.5 py-3 text-[13.5px] leading-relaxed text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)] focus:ring-2 focus:ring-[var(--nx-primary-ring)] transition-all resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1 select-none">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="nx-btn-secondary col-span-5 sm:w-auto h-11 px-4 text-sm justify-center"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <span>{t.prev}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="inquiry-step3-next-btn"
                      onClick={() => goToStep(4)}
                      className="nx-btn-primary col-span-7 sm:w-auto h-11 px-6 text-sm justify-center"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              ) : (
                /* ETAPA 4: CONTATO (etapa final + máscara WhatsApp + validação real de e-mail + portal) */
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  data-testid="inquiry-step-4"
                  className="space-y-4"
                >
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)] select-none">
                    {t.contactPrompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div
                      className={`nx-field !mb-0 ${
                        shaking && contactErrors.name ? 'nx-shake' : ''
                      }`}
                    >
                      <input
                        id={nameId}
                        type="text"
                        placeholder=" "
                        required
                        data-testid="inquiry-name-input"
                        value={name}
                        onBlur={() => setTouched((p) => ({ ...p, name: true }))}
                        onChange={(e) => {
                          setName(e.target.value);
                          setError(null);
                        }}
                        className={touched.name && contactErrors.name ? 'has-error' : ''}
                        maxLength={120}
                        disabled={submitting}
                      />
                      <label htmlFor={nameId}>{t.name}</label>
                      {touched.name && contactErrors.name && (
                        <p className="nx-field-error">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{contactErrors.name}</span>
                        </p>
                      )}
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        id={companyId}
                        type="text"
                        placeholder=" "
                        data-testid="inquiry-company-input"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        maxLength={120}
                        disabled={submitting}
                      />
                      <label htmlFor={companyId}>{t.company}</label>
                    </div>

                    <div
                      className={`nx-field !mb-0 ${
                        shaking && contactErrors.phone ? 'nx-shake' : ''
                      }`}
                    >
                      <input
                        id={phoneId}
                        type="tel"
                        inputMode="numeric"
                        placeholder=" "
                        required
                        data-testid="inquiry-phone-input"
                        value={phone}
                        onBlur={() => setTouched((p) => ({ ...p, phone: true }))}
                        onChange={(e) => {
                          setPhone(formatBrPhone(e.target.value));
                          setError(null);
                        }}
                        className={`tabular-data ${
                          touched.phone && contactErrors.phone ? 'has-error' : ''
                        }`}
                        disabled={submitting}
                      />
                      <label htmlFor={phoneId}>{t.phone}</label>
                      {touched.phone && contactErrors.phone && (
                        <p className="nx-field-error">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{contactErrors.phone}</span>
                        </p>
                      )}
                    </div>

                    <div
                      className={`nx-field !mb-0 ${
                        shaking && contactErrors.email ? 'nx-shake' : ''
                      }`}
                      ref={emailFieldRef}
                    >
                      <input
                        id={emailId}
                        type="email"
                        placeholder=" "
                        autoComplete="email"
                        required
                        data-testid="inquiry-email-input"
                        value={email}
                        onFocus={() => setShowEmailSuggestions(true)}
                        onBlur={() => {
                          setTouched((p) => ({ ...p, email: true }));
                          setTimeout(() => setShowEmailSuggestions(false), 160);
                        }}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setShowEmailSuggestions(true);
                          setError(null);
                        }}
                        className={touched.email && contactErrors.email ? 'has-error' : ''}
                        disabled={submitting}
                      />
                      <label htmlFor={emailId}>{t.email}</label>
                      {touched.email && contactErrors.email && (
                        <p className="nx-field-error">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{contactErrors.email}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1.5 select-none">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="nx-btn-secondary col-span-5 sm:w-auto h-11 px-4 text-sm justify-center"
                    >
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                      <span>{t.prev}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="inquiry-submit-btn"
                      className="nx-btn-primary col-span-7 sm:w-auto h-11 px-6 text-sm justify-center disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <span className="nx-spinner" aria-hidden="true" />
                          <span>{t.sending}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4 shrink-0" />
                          <span>{t.submit}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dropdown de sugestões de e-mail renderizado via Portal no body (NUNCA cortado pelo card) */}
      {isDropdownVisible &&
        dropdownRect &&
        typeof document !== 'undefined' &&
        createPortal(
          <ul
            data-testid="inquiry-email-suggestions"
            className="nx-email-suggestions"
            style={{
              position: 'fixed',
              top: dropdownRect.top,
              left: dropdownRect.left,
              width: dropdownRect.width,
              right: 'auto',
              zIndex: 9999,
              transform: dropdownRect.openUpward ? 'translateY(-100%)' : undefined
            }}
          >
            {emailSuggestions.map((sug) => (
              <li key={sug}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setEmail(sug);
                    setTouched((p) => ({ ...p, email: true }));
                    setShowEmailSuggestions(false);
                    setError(null);
                  }}
                >
                  <span className="font-semibold text-[var(--nx-text)]">{localPart.trim()}</span>
                  <span className="text-[var(--nx-muted)]">{sug.slice(localPart.trim().length)}</span>
                </button>
              </li>
            ))}
          </ul>,
          document.body
        )}
    </div>
  );
};

export default ServiceInquiryTab;
