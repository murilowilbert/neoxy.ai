import React, { useEffect, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import NeoxyLogo from '../NeoxyLogo';
import { useLanguage, type Language } from '../LanguageProvider';
import { NEO_BRAND } from '../../lib/seoCatalog';
import MagnetLines from '../reactbits/MagnetLines';
import AnimatedContent from '../reactbits/AnimatedContent';

interface CommunityContactSectionProps {
  onOpenInquiry: () => void;
}

const NEO_OFFICIAL_CONTACTS = {
  email: NEO_BRAND.email,
  emailUrl: `mailto:${NEO_BRAND.email}`,
  whatsappDisplayPt: NEO_BRAND.phoneDisplay,
  whatsappDisplayIntl: NEO_BRAND.phoneDisplayIntl,
  whatsappUrl: NEO_BRAND.communityWhatsappUrl,
  instagramUrl: NEO_BRAND.instagramUrl,
  facebookUrl: NEO_BRAND.facebookUrl
} as const;

const COMMUNITY_COPY: Record<
  Language,
  {
    joinTitle: string;
    joinSub: string;
    joinCta: string;
    requestProject: string;
    rights: string;
    contactsTitle: string;
    whatsappLabel: string;
    emailLabel: string;
    openWhatsapp: string;
    openEmail: string;
    terms: string;
    privacy: string;
    termsBody: string[];
    privacyBody: string[];
  }
> = {
  pt: {
    joinTitle: 'Junte-se à nossa comunidade',
    joinSub: 'Bastidores, lançamentos e novidades da NEO direto com quem constrói.',
    joinCta: 'Entrar na comunidade no WhatsApp',
    requestProject: 'Solicitar projeto',
    rights: '© 2026 NEO. Todos os direitos reservados.',
    contactsTitle: 'Contatos',
    whatsappLabel: NEO_OFFICIAL_CONTACTS.whatsappDisplayPt,
    emailLabel: NEO_OFFICIAL_CONTACTS.email,
    openWhatsapp: 'Abrir WhatsApp',
    openEmail: 'Enviar e-mail',
    terms: 'Termos de Uso',
    privacy: 'Política de Privacidade',
    termsBody: [
      'A plataforma NEO fornece soluções digitais, desenvolvimento de landing pages, agregadores de links, software sob medida e automação de atendimento com inteligência artificial.',
      'O cliente mantém titularidade integral sobre seus dados comerciais, catálogos, contatos e números conectados, comprometendo-se a utilizar os canais de mensageria dentro das políticas oficiais de cada provedor.',
      'Planos recorrentes podem ser ajustados ou cancelados conforme o ciclo contratado, sem cobranças ocultas.'
    ],
    privacyBody: [
      'A NEO trata dados pessoais e comerciais estritamente para operar o atendimento, entregar projetos contratados e responder solicitações enviadas nos formulários da plataforma, em conformidade com a LGPD.',
      'Os dados de cada empresa permanecem isolados por tenant, com proteção contra acesso não autorizado e criptografia em trânsito.',
      'Para solicitar atualização ou remoção de dados, entre em contato pelo e-mail contato@useneo.tech.'
    ]
  },
  en: {
    joinTitle: 'Join our community',
    joinSub: 'Releases, behind-the-scenes updates, and new tools from the NEO team.',
    joinCta: 'Join the WhatsApp community',
    requestProject: 'Request project',
    rights: '© 2026 NEO. All rights reserved.',
    contactsTitle: 'Contacts',
    whatsappLabel: NEO_OFFICIAL_CONTACTS.whatsappDisplayIntl,
    emailLabel: NEO_OFFICIAL_CONTACTS.email,
    openWhatsapp: 'Open WhatsApp',
    openEmail: 'Send email',
    terms: 'Terms of use',
    privacy: 'Privacy policy',
    termsBody: [
      'NEO provides digital solutions, landing pages, custom link hubs, tailored software, and AI messaging automation.',
      'Clients retain full ownership over their catalogs, contacts, and connected channels, and agree to follow official messaging platform guidelines.',
      'Recurring plans can be adjusted or canceled according to the selected billing cycle with zero hidden fees.'
    ],
    privacyBody: [
      'NEO processes personal and business information strictly to operate your services and respond to inquiries submitted on our platform.',
      'Each workspace is isolated per tenant with strict access controls and encryption in transit.',
      'To request data export or deletion, reach out to contato@useneo.tech.'
    ]
  },
  es: {
    joinTitle: 'Únete a nuestra comunidad',
    joinSub: 'Novedades, lanzamientos y actualizaciones directas del equipo NEO.',
    joinCta: 'Unirme a la comunidad en WhatsApp',
    requestProject: 'Solicitar proyecto',
    rights: '© 2026 NEO. Todos los derechos reservados.',
    contactsTitle: 'Contactos',
    whatsappLabel: NEO_OFFICIAL_CONTACTS.whatsappDisplayIntl,
    emailLabel: NEO_OFFICIAL_CONTACTS.email,
    openWhatsapp: 'Abrir WhatsApp',
    openEmail: 'Enviar correo',
    terms: 'Términos de uso',
    privacy: 'Política de privacidad',
    termsBody: [
      'NEO ofrece soluciones digitales, landing pages, agregadores de links, software a medida y automatización de atención con IA.',
      'Cada cliente mantiene la titularidad total de sus catálogos, contactos y canales conectados.',
      'Los planes recurrentes pueden ajustarse o cancelarse según el ciclo elegido sin cargos ocultos.'
    ],
    privacyBody: [
      'NEO trata los datos personales y comerciales únicamente para operar los servicios contratados y responder solicitudes.',
      'Los datos de cada empresa permanecen aislados por tenant con controles estrictos de acceso.',
      'Para solicitar actualización o eliminación de datos, escribe a contato@useneo.tech.'
    ]
  }
};

const WHATSAPP_URL = NEO_OFFICIAL_CONTACTS.whatsappUrl;
const EMAIL_URL = NEO_OFFICIAL_CONTACTS.emailUrl;
const INSTAGRAM_URL = NEO_OFFICIAL_CONTACTS.instagramUrl;
const FACEBOOK_URL = NEO_OFFICIAL_CONTACTS.facebookUrl;

const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V22h3.3Z" />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
    <circle cx="12" cy="12" r="4.2" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const WhatsAppBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.78 14.08c-.24.68-1.42 1.31-1.95 1.39-.5.07-1.13.1-1.83-.12-.42-.13-.96-.31-1.66-.61-2.92-1.26-4.82-4.2-4.97-4.4-.15-.19-1.19-1.58-1.19-3.02 0-1.43.75-2.14 1.02-2.43.27-.29.58-.36.78-.36.19 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.83 2.02.9 2.17.07.15.12.32.02.51-.1.19-.15.32-.29.49-.15.17-.3.38-.43.51-.15.15-.3.31-.13.6.17.29.76 1.26 1.64 2.04 1.13 1.01 2.08 1.32 2.37 1.47.29.15.46.12.63-.07.17-.19.73-.85.92-1.14.19-.29.39-.24.66-.15.27.1 1.7.8 1.99.95.29.15.49.22.56.34.07.12.07.7-.17 1.38Z" />
  </svg>
);

const EmailBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="2.5" y="4.5" width="19" height="15" rx="3.2" stroke="currentColor" strokeWidth="1.9" />
    <path
      d="M4 7.2 10.95 12.4a1.75 1.75 0 0 0 2.1 0L20 7.2"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CommunityContactSection: React.FC<CommunityContactSectionProps> = ({
  onOpenInquiry
}) => {
  const { lang } = useLanguage();
  const copy = COMMUNITY_COPY[lang];
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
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

  return (
    <section
      id="comunidade"
      data-testid="community-contact-section"
      className="relative scroll-mt-24 bg-[#1E1E22] dark:bg-[#0B0B0E] border-t border-white/10 py-24 overflow-hidden"
    >
      {/* Fundo interativo MagnetLines WebGL2 apenas no desktop / CSS leve no mobile para Core Web Vitals */}
      <div aria-hidden="true" className="absolute inset-0 z-0">
        {!isMobileViewport ? (
          <MagnetLines
            spacing={68}
            lineWidth={3}
            lineHeight={24}
            lineColor="#BDFE01"
            accentColor="#FFFD65"
            mode="attract"
            shape="line"
            radius={300}
            fade={0.18}
            edgeFade={0.08}
            stretch={0.42}
            inertia={0.35}
            bounce={0.32}
            ripple={0.28}
            clickPulse={true}
            intro={true}
            idle={true}
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              backgroundImage:
                'radial-gradient(circle at 20% 20%, rgba(212,255,0,0.14) 0%, transparent 45%), radial-gradient(circle at 80% 80%, rgba(189,254,1,0.10) 0%, transparent 50%), radial-gradient(rgba(212,255,0,0.22) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 100% 100%, 28px 28px'
            }}
          />
        )}
      </div>

      {/* Aura sutil NEO Volt para integrar o degradê das linhas ao fundo escuro */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 w-[480px] h-[340px] rounded-full blur-3xl opacity-30"
        style={{ background: 'var(--nx-volt-aura)' }}
      />

      <div className="relative z-10 max-w-6xl mx-auto px-6">
        <AnimatedContent
          distance={30}
          duration={0.58}
          stagger={0.08}
          className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch"
        >
          {/* COLUNA 1: Comunidade + Botões + Logo + Copyright */}
          <div className="md:col-span-5 nx-card-interactive !rounded-[26px] !bg-white dark:!bg-[#0E0E10] !border-white/20 dark:!border-[var(--nx-border)] shadow-[0_24px_60px_rgba(0,0,0,0.34)] p-6 sm:p-7 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <h2 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[var(--nx-text)] leading-[1.1]">
                {copy.joinTitle}
              </h2>
              <p className="text-sm text-[var(--nx-muted)] leading-relaxed">{copy.joinSub}</p>
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${copy.joinCta} — ${copy.whatsappLabel}`}
                  className="nx-btn-primary h-10 px-5 text-xs inline-flex items-center gap-2"
                >
                  <WhatsAppBrandIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.joinCta}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={onOpenInquiry}
                  className="nx-btn-secondary h-10 px-4 text-xs"
                >
                  {copy.requestProject}
                </button>
              </div>
              <p className="text-[11px] text-[var(--nx-subtle)] tabular-data">
                Abre o WhatsApp oficial da NEO · {copy.whatsappLabel}
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-[var(--nx-border)]">
              <NeoxyLogo variant="lockup" height={16} />
              <p className="text-[11px] text-[var(--nx-subtle)]">{copy.rights}</p>
            </div>
          </div>

          {/* COLUNA 2: Card de Contatos + Card de Termos/Privacidade */}
          <div className="md:col-span-5 flex flex-col gap-5">
            {/* Contatos */}
            <div className="flex-1 nx-card-interactive !rounded-[26px] !bg-white dark:!bg-[#0E0E10] !border-white/20 dark:!border-[var(--nx-border)] shadow-[0_24px_60px_rgba(0,0,0,0.34)] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <h3 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--nx-text)] leading-tight">
                {copy.contactsTitle}
              </h3>

              <div className="space-y-3">
                {/* WhatsApp — linguagem visual unificada NEO (mesmo tile, proporção e peso do E-mail) */}
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={copy.openWhatsapp}
                  className="group flex items-center justify-between gap-3 rounded-2xl bg-[var(--nx-bg)]/90 border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] px-3.5 py-3 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#0A0A0B] text-[#D4FF00] dark:bg-white/[0.08] dark:text-[#D4FF00] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0">
                      <WhatsAppBrandIcon className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-medium text-[var(--nx-subtle)]">
                        WhatsApp
                      </div>
                      <div className="text-xs sm:text-[13px] font-semibold text-[var(--nx-text)] truncate tabular-data">
                        {copy.whatsappLabel}
                      </div>
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-full bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] group-hover:scale-105 transition-transform flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                </a>

                {/* E-mail — linguagem visual unificada NEO */}
                <a
                  href={EMAIL_URL}
                  aria-label={copy.openEmail}
                  className="group flex items-center justify-between gap-3 rounded-2xl bg-[var(--nx-bg)]/90 border border-[var(--nx-border)] hover:border-[var(--nx-border-strong)] px-3.5 py-3 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#0A0A0B] text-[#D4FF00] dark:bg-white/[0.08] dark:text-[#D4FF00] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0">
                      <EmailBrandIcon className="w-[18px] h-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-medium text-[var(--nx-subtle)]">
                        E-mail
                      </div>
                      <div className="text-xs sm:text-[13px] font-semibold text-[var(--nx-text)] truncate">
                        {copy.emailLabel}
                      </div>
                    </div>
                  </div>
                  <span className="w-9 h-9 rounded-full bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] group-hover:scale-105 transition-transform flex items-center justify-center shrink-0">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                </a>
              </div>
            </div>

            {/* Termos de Uso | Política de Privacidade */}
            <div className="nx-card-interactive !rounded-[22px] !bg-white dark:!bg-[#0E0E10] !border-white/20 dark:!border-[var(--nx-border)] shadow-[0_20px_50px_rgba(0,0,0,0.3)] px-5 py-4 flex items-center justify-center gap-4 text-xs sm:text-[13px] font-semibold">
              <button
                type="button"
                onClick={() => setLegalModal('terms')}
                className="text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
              >
                {copy.terms}
              </button>
              <span className="h-4 w-px bg-[var(--nx-border-strong)]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
              >
                {copy.privacy}
              </button>
            </div>
          </div>

          {/* COLUNA 3: Card vertical (desktop) / barra horizontal (mobile) com redes oficiais */}
          <div className="md:col-span-2 nx-card-interactive !rounded-[26px] !bg-white dark:!bg-[#0E0E10] !border-white/20 dark:!border-[var(--nx-border)] shadow-[0_24px_60px_rgba(0,0,0,0.34)] p-5 flex md:flex-col items-center justify-center gap-4">
            <a
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook da NEO"
              title="Facebook"
              className="w-11 h-11 rounded-2xl bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:bg-[var(--nx-volt)] hover:text-[#09090B] hover:scale-105 transition-all flex items-center justify-center"
            >
              <FacebookIcon className="w-[18px] h-[18px]" />
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram da NEO"
              title="Instagram"
              className="w-11 h-11 rounded-2xl bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:bg-[var(--nx-volt)] hover:text-[#09090B] hover:scale-105 transition-all flex items-center justify-center"
            >
              <InstagramIcon className="w-[18px] h-[18px]" />
            </a>
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp da NEO"
              title="WhatsApp"
              className="w-11 h-11 rounded-2xl bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] hover:bg-[var(--nx-volt)] hover:text-[#09090B] hover:scale-105 transition-all flex items-center justify-center"
            >
              <WhatsAppBrandIcon className="w-[18px] h-[18px]" />
            </a>
          </div>
        </AnimatedContent>
      </div>

      {/* Modal limpo para Termos de Uso / Política de Privacidade */}
      {legalModal && (
        <div
          className="fixed inset-0 z-[9998] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={legalModal === 'terms' ? copy.terms : copy.privacy}
            className="max-w-lg w-full rounded-2xl bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border-strong)] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">
                {legalModal === 'terms' ? copy.terms : copy.privacy}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="w-8 h-8 rounded-full hover:bg-[var(--nx-surface-alt)] flex items-center justify-center"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-[var(--nx-muted)] leading-relaxed">
              {(legalModal === 'terms' ? copy.termsBody : copy.privacyBody).map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default CommunityContactSection;
