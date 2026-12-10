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
  { id: 'Criação de Landing Page', icon: Globe },
  { id: 'Agregador de Links', icon: Link2 },
  { id: 'IA para WhatsApp', icon: MessageSquare },
  { id: 'IA para Instagram', icon: Instagram },
  { id: 'IA para E-mail', icon: Mail },
  { id: 'Software sob medida', icon: Code2 },
  { id: 'Outro', icon: Plus }
];

const COPY: Record<
  Language,
  {
    back: string;
    title: string;
    step1: string;
    step2: string;
    nicheLabel: string;
    interestLabel: string;
    otherLabel: string;
    next: string;
    prev: string;
    changeStep1: string;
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
    step1: 'Nicho e serviço',
    step2: 'Contato',
    nicheLabel: 'Nicho',
    interestLabel: 'Interesse',
    otherLabel: 'Qual outra solução você procura?',
    next: 'Continuar',
    prev: 'Voltar',
    changeStep1: 'Alterar',
    name: 'Seu nome completo',
    company: 'Empresa (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'E-mail corporativo',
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
    step1: 'Industry & service',
    step2: 'Contact',
    nicheLabel: 'Industry',
    interestLabel: 'Interest',
    otherLabel: 'What other solution are you looking for?',
    next: 'Continue',
    prev: 'Back',
    changeStep1: 'Edit',
    name: 'Full name',
    company: 'Company (optional)',
    phone: 'Phone / WhatsApp',
    email: 'Work email',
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
    step1: 'Rubro y servicio',
    step2: 'Contacto',
    nicheLabel: 'Rubro',
    interestLabel: 'Interés',
    otherLabel: '¿Qué otra solución buscas?',
    next: 'Continuar',
    prev: 'Volver',
    changeStep1: 'Editar',
    name: 'Nombre completo',
    company: 'Empresa (opcional)',
    phone: 'Celular / WhatsApp',
    email: 'Correo corporativo',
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

  const [step, setStep] = useState<1 | 2>(1);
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

  function handleNext() {
    if (!niche || interests.length === 0) {
      setError('Selecione um nicho e pelo menos um serviço.');
      return;
    }
    setError(null);
    setStep(2);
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
      className="min-h-screen bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col justify-center px-4 py-8 sm:px-8 sm:py-10 transition-colors"
    >
      {/* Bloco centralizado único mantendo a barra Liquid Glass com a mesma margem harmônica da AuthPage */}
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-5 sm:gap-6">
        {/* Topo flutuante Apple Liquid Glass idêntico à AuthPage */}
        <div className="w-full shrink-0 animate-fade-down">
          <div className="nx-liquid-glass rounded-full pl-5 pr-2 py-2 flex items-center justify-between">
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

        {/* Cartão Principal Enxuto no Padrão NEO / AuthPage */}
        <div className="w-full animate-fade-up">
          <div className="bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-2xl shadow-lg overflow-hidden">
            <div className="px-6 sm:px-8 py-5 border-b border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <NeoxyLogo variant="cube" height={20} />
                <h1 className="text-lg font-bold tracking-tight">{t.title}</h1>
              </div>

              {!submitted && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors ${
                      step === 1
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {t.step1}
                  </button>
                  <span className="w-4 h-px bg-[var(--nx-border-strong)]" />
                  <button
                    type="button"
                    onClick={() => interests.length > 0 && setStep(2)}
                    className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors ${
                      step === 2
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {t.step2}
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8">
              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--nx-error-bg)] border border-[var(--nx-error)]/30 text-xs font-medium text-[var(--nx-error)]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {submitted ? (
                <div
                  data-testid="inquiry-success-state"
                  className="py-10 text-center max-w-sm mx-auto space-y-4"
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
                <div className="space-y-6" data-testid="inquiry-step-1">
                  {/* Nicho no estilo exato dos cards interativos da AuthPage */}
                  <div className="space-y-3">
                    <span className="block text-xs font-semibold text-[var(--nx-muted)]">
                      {t.nicheLabel}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {NICHES.map((item) => {
                        const Icon = item.icon;
                        const selected = niche === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setNiche(item.id)}
                            className={`nx-card-interactive px-4 py-3.5 text-left flex items-center gap-3.5 !rounded-xl ${
                              selected
                                ? '!border-[var(--nx-primary)] !bg-[var(--nx-primary-soft)]'
                                : ''
                            }`}
                          >
                            <div
                              className={
                                selected
                                  ? 'w-9 h-9 rounded-xl flex items-center justify-center bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] shadow-sm shrink-0'
                                  : 'nx-icon-tile nx-icon-tile--sm !w-9 !h-9 shrink-0'
                              }
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <span className="text-[13.5px] font-bold text-[var(--nx-text)] truncate">
                              {item.id}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interesse em botões pílula NEO */}
                  <div className="space-y-3">
                    <span className="block text-xs font-semibold text-[var(--nx-muted)]">
                      {t.interestLabel}
                    </span>
                    <div className="flex flex-wrap gap-2.5">
                      {SERVICES.map((srv) => {
                        const Icon = srv.icon;
                        const active = interests.includes(srv.id);
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() => toggleInterest(srv.id)}
                            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold border-[1.5px] transition-all ${
                              active
                                ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-[var(--nx-primary)] shadow-sm'
                                : 'bg-[var(--nx-surface)] border-[var(--nx-border-strong)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{srv.id}</span>
                            {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {hasOther && (
                      <div className="nx-field !mb-0 pt-1">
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
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      data-testid="inquiry-next-btn"
                      onClick={handleNext}
                      className="nx-btn-primary px-7 py-3 text-sm"
                    >
                      <span>{t.next}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  noValidate
                  data-testid="inquiry-step-2"
                  className="flex flex-col gap-4"
                >
                  {/* Barra de resumo idêntica à Etapa 2 da AuthPage */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] text-xs">
                    <span className="font-semibold text-[var(--nx-text)] truncate">
                      {niche} · {interests.join(', ')}
                      {hasOther && otherInterest ? ` (${otherInterest})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="font-semibold text-[var(--nx-text)] hover:underline shrink-0"
                    >
                      {t.changeStep1}
                    </button>
                  </div>

                  {/* Caixas de texto .nx-field idênticas à AuthPage (borda preta + anel NEO Volt no foco) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

                  <div className="nx-field !mb-0">
                    <textarea
                      id={messageId}
                      rows={3}
                      placeholder=" "
                      data-testid="inquiry-message-input"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      maxLength={1200}
                      disabled={submitting}
                    />
                    <label htmlFor={messageId}>{t.message}</label>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="nx-btn-secondary px-5 py-3 text-sm"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>{t.prev}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="inquiry-submit-btn"
                      className="nx-btn-primary px-7 py-3 text-sm disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <span className="nx-spinner" aria-hidden="true" />
                          <span>{t.sending}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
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
