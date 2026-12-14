import React, { useId, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Store,
  Scissors,
  Briefcase,
  Utensils,
  Layers,
  Globe,
  Link2,
  MessageSquare,
  Instagram,
  Mail,
  Code2,
  Plus,
  Send,
  Check,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import ThemeToggle from '../ThemeToggle';
import LanguageToggle from '../LanguageToggle';
import NeoxyLogo from '../NeoxyLogo';
import { useLanguage, type Language } from '../LanguageProvider';

interface ServiceInquiryTabProps {
  onBackToLanding: () => void;
}

const EMAIL_DOMAINS = ['@gmail.com', '@outlook.com', '@hotmail.com', '@empresa.com.br'];

const NICHES = [
  { id: 'Comércio & Varejo', icon: Store },
  { id: 'Clínicas, Pet & Serviços', icon: Scissors },
  { id: 'Escritório & Consultoria', icon: Briefcase },
  { id: 'Alimentação & Delivery', icon: Utensils },
  { id: 'Outro segmento', icon: Layers }
];

const SERVICES = [
  { id: 'Criação de Landing Page', label: 'Landing Page', icon: Globe },
  { id: 'Agregador de Links', label: 'Agregador de Links', icon: Link2 },
  { id: 'IA para WhatsApp', label: 'IA WhatsApp', icon: MessageSquare },
  { id: 'IA para Instagram', label: 'IA Instagram', icon: Instagram },
  { id: 'IA para E-mail', label: 'IA para E-mail', icon: Mail },
  { id: 'Software sob medida', label: 'Software sob medida', icon: Code2 },
  { id: 'Outro', label: 'Outro', icon: Plus }
];

const COPY: Record<
  Language,
  {
    back: string;
    title: string;
    steps: [string, string, string, string];
    nichePrompt: string;
    interestPrompt: string;
    contactPrompt: string;
    detailsPrompt: string;
    otherLabel: string;
    next: string;
    prev: string;
    change: string;
    name: string;
    company: string;
    phone: string;
    email: string;
    message: string;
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
    steps: ['Nicho', 'Serviço', 'Contato', 'Detalhes'],
    nichePrompt: 'Qual é o segmento da sua empresa?',
    interestPrompt: 'Quais soluções você quer ativar?',
    contactPrompt: 'Como podemos falar com você?',
    detailsPrompt: 'Conte um pouco sobre o seu objetivo (opcional).',
    otherLabel: 'Qual outra solução você procura?',
    next: 'Continuar',
    prev: 'Voltar',
    change: 'Alterar',
    name: 'Seu nome completo',
    company: 'Empresa (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'E-mail',
    message: 'Mensagem (descreva o que precisa)',
    submit: 'Enviar solicitação',
    sending: 'Enviando...',
    doneTitle: 'Solicitação enviada',
    doneBody: 'Recebemos seus dados e entraremos em contato pelo WhatsApp ou e-mail informado.',
    doneBtn: 'Voltar ao início'
  },
  en: {
    back: 'Back to home',
    title: 'Request project',
    steps: ['Industry', 'Service', 'Contact', 'Details'],
    nichePrompt: 'What industry is your business in?',
    interestPrompt: 'Which solutions are you interested in?',
    contactPrompt: 'How can we reach you?',
    detailsPrompt: 'Tell us briefly about your goal (optional).',
    otherLabel: 'What other solution are you looking for?',
    next: 'Continue',
    prev: 'Back',
    change: 'Edit',
    name: 'Full name',
    company: 'Company (optional)',
    phone: 'Phone / WhatsApp',
    email: 'Email',
    message: 'Message (describe what you need)',
    submit: 'Send request',
    sending: 'Sending...',
    doneTitle: 'Request sent',
    doneBody: 'We received your details and will reply via WhatsApp or email shortly.',
    doneBtn: 'Back to home'
  },
  es: {
    back: 'Volver al inicio',
    title: 'Solicitar proyecto',
    steps: ['Rubro', 'Servicio', 'Contacto', 'Detalles'],
    nichePrompt: '¿Cuál es el rubro de tu empresa?',
    interestPrompt: '¿Qué soluciones te gustaría activar?',
    contactPrompt: '¿Cómo podemos contactarte?',
    detailsPrompt: 'Cuéntanos brevemente tu objetivo (opcional).',
    otherLabel: '¿Qué otra solución buscas?',
    next: 'Continuar',
    prev: 'Volver',
    change: 'Editar',
    name: 'Nombre completo',
    company: 'Empresa (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'Correo',
    message: 'Mensaje (describe lo que necesitas)',
    submit: 'Enviar solicitud',
    sending: 'Enviando...',
    doneTitle: 'Solicitud enviada',
    doneBody: 'Recibimos tus datos y te contactaremos por WhatsApp o correo.',
    doneBtn: 'Volver al inicio'
  }
};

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

  const otherId = useId();
  const nameId = useId();
  const companyId = useId();
  const phoneId = useId();
  const emailId = useId();
  const messageId = useId();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [niche, setNiche] = useState<string>(NICHES[0].id);
  const [interests, setInterests] = useState<string[]>(['Criação de Landing Page']);
  const [otherInterest, setOtherInterest] = useState('');

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [showEmailSuggestions, setShowEmailSuggestions] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const hasOther = interests.includes('Outro');

  function toggleInterest(id: string) {
    setInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setError(null);
  }

  function goToStep(target: 1 | 2 | 3 | 4) {
    setError(null);
    if (target > 2 && interests.length === 0) {
      setError('Selecione pelo menos um serviço.');
      return;
    }
    if (target === 4) {
      if (name.trim().length < 2) {
        setError('Informe seu nome.');
        return;
      }
      if (phone.replace(/\D/g, '').length < 8) {
        setError('Informe um celular válido.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Informe um e-mail válido.');
        return;
      }
    }
    setStep(target);
  }

  const atIndex = email.indexOf('@');
  const hasAt = atIndex >= 0;
  const localPart = hasAt ? email.slice(0, atIndex) : email;
  const typedDomain = hasAt ? email.slice(atIndex) : '';
  const emailSuggestions =
    localPart.length > 1 && !EMAIL_DOMAINS.some((d) => email.endsWith(d))
      ? EMAIL_DOMAINS.filter((d) => !hasAt || d.startsWith(typedDomain)).map((d) => localPart + d)
      : [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setStep(3);
      setError('Informe seu nome.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setStep(3);
      setError('Informe um celular válido.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStep(3);
      setError('Informe um e-mail válido.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/public/leads', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          company: company.trim() || null,
          niche,
          interests,
          otherInterest: hasOther ? otherInterest.trim() : null,
          phone: phone.trim(),
          email: email.trim(),
          message: message.trim() || null
        })
      });
      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar solicitação.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      data-testid="service-inquiry-tab"
      className="relative min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-6 transition-colors"
    >
      {/* Textura sutil geométrica + brilho ambiente NEO Volt */}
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
              'radial-gradient(ellipse 68% 42% at 50% -6%, rgba(212, 255, 0, 0.12) 0%, rgba(189, 254, 1, 0.04) 46%, transparent 74%)'
          }}
        />
      </div>

      {/* Bloco centralizado fluido em 4 etapas */}
      <div className="relative z-10 max-w-3xl w-full mx-auto flex flex-col gap-3.5 sm:gap-5">
        {/* Topo flutuante Apple Liquid Glass */}
        <div className="w-full shrink-0 animate-fade-down">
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

        {/* Cartão Principal Enxuto em 4 Etapas (Zero Scroll) */}
        <div className="w-full animate-fade-up">
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-2xl shadow-lg overflow-hidden">
            {/* Cabeçalho + barra de progresso 4 etapas */}
            <div className="px-5 sm:px-7 py-4 border-b border-[var(--nx-border)] space-y-3">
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
                  className="py-8 text-center max-w-sm mx-auto space-y-4"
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
                /* ETAPA 1: NICHO */
                <div className="space-y-4" data-testid="inquiry-step-1">
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)]">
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
                          onClick={() => setNiche(item.id)}
                          className={`nx-card-interactive px-3.5 py-2.5 sm:py-3 text-left flex items-center gap-3 !rounded-xl ${
                            selected
                              ? '!border-[var(--nx-primary)] !bg-[var(--nx-primary-soft)]'
                              : ''
                          }`}
                        >
                          <div
                            className={
                              selected
                                ? 'w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] shadow-sm shrink-0'
                                : 'nx-icon-tile nx-icon-tile--sm !w-8 !h-8 shrink-0'
                            }
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <span className="text-[13px] font-bold text-[var(--nx-text)] truncate">
                            {item.id}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      data-testid="inquiry-next-btn"
                      onClick={() => goToStep(2)}
                      className="nx-btn-primary w-full sm:w-auto px-7 py-2.5 text-sm"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : step === 2 ? (
                /* ETAPA 2: SERVIÇOS / INTERESSE (grade simétrica 2 colunas no mobile e desktop) */
                <div className="space-y-4" data-testid="inquiry-step-2">
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)]">
                    {t.interestPrompt}
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    {SERVICES.map((srv) => {
                      const Icon = srv.icon;
                      const active = interests.includes(srv.id);
                      const isOther = srv.id === 'Outro';
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => toggleInterest(srv.id)}
                          className={`min-h-[50px] px-3 sm:px-3.5 py-2.5 rounded-xl text-[12px] sm:text-xs font-semibold border-[1.5px] transition-all flex items-center justify-between gap-2 text-left ${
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
                    <div className="nx-field !mb-0 pt-0.5">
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

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1.5">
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
                      onClick={() => goToStep(3)}
                      className="nx-btn-primary col-span-7 sm:w-auto h-11 px-6 text-sm justify-center"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              ) : step === 3 ? (
                /* ETAPA 3: DADOS DE CONTATO */
                <div className="space-y-3.5" data-testid="inquiry-step-3">
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)]">
                    {t.contactPrompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="nx-field !mb-0">
                      <input
                        id={nameId}
                        type="text"
                        placeholder=" "
                        required
                        data-testid="inquiry-name-input"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setError(null);
                        }}
                        maxLength={120}
                        disabled={submitting}
                      />
                      <label htmlFor={nameId}>{t.name}</label>
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        id={companyId}
                        type="text"
                        placeholder=" "
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        maxLength={120}
                        disabled={submitting}
                      />
                      <label htmlFor={companyId}>{t.company}</label>
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        id={phoneId}
                        type="tel"
                        placeholder=" "
                        required
                        data-testid="inquiry-phone-input"
                        value={phone}
                        onChange={(e) => {
                          setPhone(formatBrPhone(e.target.value));
                          setError(null);
                        }}
                        className="tabular-data"
                        disabled={submitting}
                      />
                      <label htmlFor={phoneId}>{t.phone}</label>
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        id={emailId}
                        type="email"
                        placeholder=" "
                        autoComplete="email"
                        required
                        data-testid="inquiry-email-input"
                        value={email}
                        onFocus={() => setShowEmailSuggestions(true)}
                        onBlur={() => setTimeout(() => setShowEmailSuggestions(false), 150)}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setShowEmailSuggestions(true);
                          setError(null);
                        }}
                        disabled={submitting}
                      />
                      <label htmlFor={emailId}>{t.email}</label>

                      {showEmailSuggestions && emailSuggestions.length > 0 && (
                        <ul className="nx-email-suggestions">
                          {emailSuggestions.map((sug) => (
                            <li key={sug}>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setEmail(sug);
                                  setShowEmailSuggestions(false);
                                }}
                              >
                                <span className="font-semibold text-[var(--nx-text)]">
                                  {localPart}
                                </span>
                                <span className="text-[var(--nx-muted)]">
                                  {sug.slice(localPart.length)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1.5">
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
                      onClick={() => goToStep(4)}
                      className="nx-btn-primary col-span-7 sm:w-auto h-11 px-6 text-sm justify-center"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              ) : (
                /* ETAPA 4: RESUMO + MENSAGEM OPCIONAL + ENVIAR */
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  data-testid="inquiry-step-4"
                  className="space-y-3.5"
                >
                  <p className="text-xs sm:text-sm font-medium text-[var(--nx-muted)]">
                    {t.detailsPrompt}
                  </p>

                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] text-xs">
                    <span className="font-semibold text-[var(--nx-text)] truncate">
                      {niche} · {interests.join(', ')}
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

                  <div className="nx-field !mb-0">
                    <textarea
                      id={messageId}
                      rows={4}
                      placeholder=" "
                      data-testid="inquiry-message-input"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1200}
                      disabled={submitting}
                    />
                    <label htmlFor={messageId}>{t.message}</label>
                  </div>

                  <div className="grid grid-cols-12 sm:flex sm:items-center sm:justify-between gap-2.5 pt-1.5">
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
    </div>
  );
};

export default ServiceInquiryTab;
