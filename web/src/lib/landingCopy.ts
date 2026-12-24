import type { Language } from '../components/LanguageProvider';
import type { DriftWallItem } from '../components/reactbits/DriftWall';
import { SEO_CATALOG } from './seoCatalog';

export interface LandingFeature {
  id: 'web' | 'ia' | 'software';
  headline: string;
  subhead: string;
  body: string;
  imageUrl: string;
  imageAlt: string;
  secondaryCta: string;
  primaryCta: string;
  servicePath: string;
  actionTarget: 'orcamento' | 'planos' | 'demo-retail' | 'demo-services';
}

export interface LandingHighlight {
  iconKey: 'zap' | 'eye' | 'shield';
  title: string;
  body: string;
}

export interface LandingPlan {
  name: string;
  subhead: string;
  price: string;
  period: string;
  badge?: string;
  description: string;
  features: string[];
  cta: string;
  featured: boolean;
}

export interface LandingCopy {
  nav: {
    menu: string;
    close: string;
    login: string;
    signup: string;
    cards: {
      platformTitle: string;
      platformDesc: string;
      modules: string;
      agendaOs: string;
      catalogPdv: string;
      plansTitle: string;
      plansDesc: string;
      plansLink: string;
      inquiryLink: string;
      faqLink: string;
      accessTitle: string;
      accessDesc: string;
      enterPanel: string;
      demoServices: string;
      demoRetail: string;
      servicesPage: string;
      aboutPage: string;
    };
  };
  hero: {
    badge: string;
    headlinePrefix: string;
    rotatingWords: string[];
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
  };
  wallItems: DriftWallItem[];
  featuresSection: {
    eyebrow: string;
    heading: string;
    directAnswer: string;
    cards: LandingFeature[];
    highlights: LandingHighlight[];
  };
  plansSection: {
    badge: string;
    heading: string;
    subtitle: string;
    directAnswer: string;
    customBannerTitle: string;
    customBannerText: string;
    customBannerCta: string;
    currency: string;
    plans: LandingPlan[];
    billingPolicy: {
      title: string;
      paymentSummary: string;
      cancellationSummary: string;
      items: Array<{ label: string; text: string }>;
    };
  };
  faqSection: {
    heading: string;
    directAnswer: string;
    items: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    servicesTitle: string;
    companyTitle: string;
    accessTitle: string;
    servicesAll: string;
    about: string;
    plans: string;
    faq: string;
    demoServices: string;
    demoRetail: string;
    admin: string;
  };
}

// Telas reais do sistema NEO + fotos reais curadas (Unsplash) para conceitos gerais
const WALL_IMAGES = [
  '/assets/screens/screen-landing-page.png',
  '/assets/bento/linkhub-brasa.png',
  '/assets/screens/screen-metricas.png',
  '/assets/screens/screen-catalogo-estoque.png',
  '/assets/screens/screen-inbox-whatsapp.png',
  'https://images.unsplash.com/photo-1596526131083-e8c633c948d2?auto=format&fit=crop&w=1000&q=82',
  'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=1000&q=82',
  '/assets/screens/screen-agenda.png',
  'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1000&q=82',
  '/assets/screens/screen-cobrancas.png',
  'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1000&q=82',
  '/assets/screens/screen-vendas-orcamento.png'
];

export const LANDING_COPY: Record<Language, LandingCopy> = {
  pt: {
    nav: {
      menu: 'Menu',
      close: 'Fechar',
      login: 'Entrar',
      signup: 'Solicitar projeto',
      cards: {
        platformTitle: 'Soluções NEO',
        platformDesc: 'Landing pages, agregador de links, IA multicanal e software sob medida.',
        modules: 'Frentes de atuação',
        agendaOs: 'Como funciona?',
        catalogPdv: 'Veja a IA conversando',
        plansTitle: 'Planos & Projetos',
        plansDesc: 'Assinatura de IA no WhatsApp ou projetos digitais feitos para sua marca.',
        plansLink: 'Planos IA WhatsApp',
        inquiryLink: 'Projetos sob medida',
        faqLink: 'Dúvidas frequentes',
        accessTitle: 'Painel & Demos',
        accessDesc: 'Explore o sistema NEO em funcionamento ou acesse sua conta.',
        enterPanel: 'Entrar no painel',
        demoServices: 'Demo Serviços',
        demoRetail: 'Demo Comércio',
        servicesPage: 'Todos os serviços',
        aboutPage: 'Sobre a NEO'
      }
    },
    hero: {
      badge: 'NEO | Soluções Digitais & IA',
      headlinePrefix: 'Tecnologia e software para escalar sua empresa com',
      rotatingWords: [
        'landing pages.',
        'IA no WhatsApp.',
        'IA no Instagram.',
        'IA no e-mail.',
        'links na bio.',
        'software sob medida.'
      ],
      subtitle:
        'Desenvolvemos landing pages de alta conversão, agregadores de links personalizados, agentes de IA para WhatsApp, Instagram e e-mail e softwares feitos para a rotina do seu negócio.',
      primaryCta: 'Solicitar projeto',
      secondaryCta: 'Entrar no painel'
    },
    wallItems: [
      {
        image: WALL_IMAGES[0],
        badge: 'Alta conversão',
        title: 'Landing Pages Sob Medida',
        subtitle: 'Páginas rápidas com design de produto criadas para transformar visitas em clientes.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[1],
        badge: 'Bio personalizada',
        title: 'Agregador de Links',
        subtitle: 'Hub próprio com a identidade da sua marca para Instagram, anúncios e QR Codes.'
      },
      {
        image: WALL_IMAGES[2],
        badge: 'Dados reais',
        title: 'Tráfego & Telemetria',
        subtitle: 'Acompanhe cliques, conversões, taxa da IA e demandas perdidas ao vivo.'
      },
      {
        image: WALL_IMAGES[3],
        badge: 'Varejo & Estoque',
        title: 'Catálogo Conectado',
        subtitle: 'Produtos, fotos, vídeos e preços sincronizados com o atendimento.'
      },
      {
        image: WALL_IMAGES[4],
        badge: 'Atendimento 24h',
        title: 'IA para WhatsApp',
        subtitle: 'Conversa natural com leitura de fotos, áudios, PDFs e consulta real ao estoque.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[5],
        badge: 'Caixa inteligente',
        title: 'IA para E-mail',
        subtitle: 'Triagem automática, respostas rápidas e organização de orçamentos e chamados.'
      },
      {
        image: WALL_IMAGES[6],
        badge: 'Direct & Leads',
        title: 'IA para Instagram',
        subtitle: 'Responda directs e comentários em segundos sem deixar nenhum lead esfriar.'
      },
      {
        image: WALL_IMAGES[7],
        badge: 'Agenda inteligente',
        title: 'Clínicas & Serviços',
        subtitle: 'Marcação automática, equipe, comissões e lembretes de retorno.'
      },
      {
        image: WALL_IMAGES[8],
        badge: 'Engenharia NEO',
        title: 'Software & Automações',
        subtitle: 'Sistemas web, integrações de API e painéis criados sob medida para sua operação.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[9],
        badge: 'Planilhas & PDV',
        title: 'Integrações Rápidas',
        subtitle: 'Conecte Excel, CSV, ERPs e ferramentas que sua equipe já usa.'
      },
      {
        image: WALL_IMAGES[10],
        badge: 'Pausa 1 clique',
        title: 'Controle Humano Total',
        subtitle: 'Assuma qualquer conversa ou fluxo sensível instantaneamente sem perder histórico.'
      },
      {
        image: WALL_IMAGES[11],
        badge: 'Todos os nichos',
        title: 'Negócios Locais & Digitais',
        subtitle: 'De pet shops e oficinas a escritórios, clínicas e comércios em expansão.'
      }
    ],
    featuresSection: {
      eyebrow: 'Frentes de atuação',
      heading: 'Presença digital, IA multicanal e software no mesmo ecossistema.',
      directAnswer:
        'A NEO atua em 3 frentes independentes ou integradas: páginas web e agregador de links, agentes de IA para WhatsApp, Instagram e e-mail, e software operacional sob medida.',
      cards: [
        {
          id: 'web',
          headline: 'Web & Links',
          subhead: 'Landing Pages & Agregador de Links',
          body: 'Criamos páginas de alta conversão e hubs de links personalizados com o design exato da sua marca, carregamento instantâneo e foco em gerar contatos.',
          imageUrl: '/assets/screens/screen-landing-page.png',
          imageAlt: 'Tela de landing page rápida e agregador de links personalizado desenvolvido pela NEO',
          secondaryCta: 'Ver detalhes',
          primaryCta: 'Solicitar site',
          servicePath: '/servicos/landing-pages',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'IA Multicanal',
          subhead: 'WhatsApp, Instagram & E-mail',
          body: 'Agentes treinados nas regras do seu negócio que respondem em tom humano, entendem fotos, áudios e PDFs e passam para a equipe em 1 clique.',
          imageUrl: '/assets/screens/screen-inbox-whatsapp.png',
          imageAlt: 'Tela do painel de conversas WhatsApp da NEO com IA humanizada ativa e pausa em 1 clique',
          secondaryCta: 'Ver planos',
          primaryCta: 'Ver serviço',
          servicePath: '/servicos/ia-whatsapp',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software & Tecnologia',
          subhead: 'Sistemas sob medida & Painel NEO',
          body: 'Painéis operacionais, catálogo vivo, agenda com comissões, integrações de API e automações desenvolvidas para tirar sua empresa do improviso.',
          imageUrl: '/assets/screens/screen-agenda.png',
          imageAlt: 'Tela do painel modular da NEO com vendas, agenda, cobranças e integrações de API',
          secondaryCta: 'Ver demo',
          primaryCta: 'Ver serviço',
          servicePath: '/servicos/software-sob-medida',
          actionTarget: 'demo-retail'
        }
      ],
      highlights: [
        {
          iconKey: 'zap',
          title: 'Do clique ao fechamento',
          body: 'Conecte sua landing page e agregador de links direto aos canais com IA para responder leads em segundos.'
        },
        {
          iconKey: 'eye',
          title: 'IA multimodal e humanizada',
          body: 'Entende texto livre, fotos, mensagens de voz e comprovantes PDF com linguagem natural, sem menus de "digite 1".'
        },
        {
          iconKey: 'shield',
          title: 'Software seguro e modular',
          body: 'Ative apenas os módulos que fazem sentido hoje e evolua com integrações sob medida mantendo controle total.'
        }
      ]
    },
    plansSection: {
      badge: 'Planos IA WhatsApp',
      heading: 'Planos diretos para automatizar seu WhatsApp.',
      subtitle:
        'Escolha o ciclo da plataforma NEO para WhatsApp com IA. Precisa de Landing Page, Agregador de Links, IA para Instagram/E-mail ou software sob medida? Solicite na seção abaixo.',
      directAnswer:
        'A IA para WhatsApp da NEO custa R$ 297/mês no plano Mensal, R$ 247/mês no Semestral e R$ 197/mês no Anual — com pagamento via PIX, cartão ou boleto e cancelamento livre no Mensal.',
      customBannerTitle: 'Quer Landing Page, Agregador de Links, IA no Instagram/E-mail ou um software próprio?',
      customBannerText:
        'Preencha nosso formulário rápido em 2 passos escolhendo seu nicho e serviço de interesse para montarmos uma proposta sob medida.',
      customBannerCta: 'Projetos sob medida',
      currency: 'R$',
      plans: SEO_CATALOG.plans.map((p) => ({
        name: p.name,
        subhead: p.subhead,
        price: p.price,
        period: p.period,
        badge: p.badge,
        description: p.description,
        features: p.features,
        cta: p.cta,
        featured: p.featured
      })),
      billingPolicy: SEO_CATALOG.billingPolicy
    },
    faqSection: {
      heading: 'Dúvidas frequentes',
      directAnswer:
        'Respostas diretas sobre preços, prazo de implantação, troca de número de WhatsApp, segurança LGPD, pagamento e cancelamento.',
      items: SEO_CATALOG.homeFaqs
    },
    footer: {
      tagline: 'Soluções Digitais & IA',
      servicesTitle: 'Serviços',
      companyTitle: 'Empresa',
      accessTitle: 'Acesso',
      servicesAll: 'Todos os serviços',
      about: 'Sobre a NEO',
      plans: 'Planos IA WhatsApp',
      faq: 'Dúvidas frequentes',
      demoServices: 'Demo Serviços',
      demoRetail: 'Demo Comércio',
      admin: 'Admin'
    }
  },

  en: {
    nav: {
      menu: 'Menu',
      close: 'Close',
      login: 'Sign in',
      signup: 'Request project',
      cards: {
        platformTitle: 'NEO Solutions',
        platformDesc: 'Landing pages, custom link hubs, omnichannel AI, and bespoke software.',
        modules: 'What we build',
        agendaOs: 'How it works',
        catalogPdv: 'See the AI chatting',
        plansTitle: 'Plans & Projects',
        plansDesc: 'Monthly WhatsApp AI plans or custom digital projects tailored to your brand.',
        plansLink: 'WhatsApp AI Plans',
        inquiryLink: 'Custom projects',
        faqLink: 'FAQ',
        accessTitle: 'Dashboard & Demos',
        accessDesc: 'Explore the live NEO dashboard with demo data or sign in.',
        enterPanel: 'Sign in to dashboard',
        demoServices: 'Services Demo',
        demoRetail: 'Retail Demo',
        servicesPage: 'All services',
        aboutPage: 'About NEO'
      }
    },
    hero: {
      badge: 'NEO | Digital Solutions & AI',
      headlinePrefix: 'Technology and software to scale your business with',
      rotatingWords: [
        'landing pages.',
        'WhatsApp AI.',
        'Instagram AI.',
        'email AI.',
        'custom link hubs.',
        'tailored software.'
      ],
      subtitle:
        'We build high-converting landing pages, custom bio link hubs, AI agents for WhatsApp, Instagram and email, plus tailored software engineered around your daily operations.',
      primaryCta: 'Request a project',
      secondaryCta: 'Open dashboard'
    },
    wallItems: [
      {
        image: WALL_IMAGES[0],
        badge: 'High conversion',
        title: 'Custom Landing Pages',
        subtitle: 'Fast, product-grade pages engineered to turn traffic into qualified leads.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[1],
        badge: 'Branded bio',
        title: 'Link Aggregator',
        subtitle: 'A tailored link hub matching your visual identity for Instagram and campaigns.'
      },
      {
        image: WALL_IMAGES[2],
        badge: 'Live analytics',
        title: 'Traffic & Telemetry',
        subtitle: 'Monitor clicks, conversions, AI autonomy rate, and unmet demand in real time.'
      },
      {
        image: WALL_IMAGES[3],
        badge: 'Retail & Stock',
        title: 'Connected Catalog',
        subtitle: 'Products, photos, videos, and live pricing synced with customer chats.'
      },
      {
        image: WALL_IMAGES[4],
        badge: '24/7 Support',
        title: 'WhatsApp AI',
        subtitle: 'Human-like replies with photo vision, voice understanding, PDF reading, and live stock.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[5],
        badge: 'Smart inbox',
        title: 'Email AI',
        subtitle: 'Automated triage, instant contextual replies, and organized quote requests.'
      },
      {
        image: WALL_IMAGES[6],
        badge: 'Direct & Leads',
        title: 'Instagram AI',
        subtitle: 'Reply to DMs and comments in seconds so no lead ever goes cold.'
      },
      {
        image: WALL_IMAGES[7],
        badge: 'Smart booking',
        title: 'Clinics & Services',
        subtitle: 'Automated booking, staff schedules, commissions, and recall reminders.'
      },
      {
        image: WALL_IMAGES[8],
        badge: 'NEO Engineering',
        title: 'Custom Software',
        subtitle: 'Web apps, API integrations, and internal dashboards tailored to your workflow.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[9],
        badge: 'Sheets & POS',
        title: 'Fast Integrations',
        subtitle: 'Connect Excel, CSV, ERPs, and the tools your team already relies on.'
      },
      {
        image: WALL_IMAGES[10],
        badge: '1-click handoff',
        title: 'Full Human Control',
        subtitle: 'Pause AI on any sensitive chat instantly while keeping full conversation context.'
      },
      {
        image: WALL_IMAGES[11],
        badge: 'Every industry',
        title: 'Local & Digital Brands',
        subtitle: 'From retail shops and clinics to agencies, workshops, and growing offices.'
      }
    ],
    featuresSection: {
      eyebrow: 'What we build',
      heading: 'Web presence, omnichannel AI, and software in one unified stack.',
      directAnswer:
        'NEO delivers three independent or integrated tracks: high-converting web pages and link hubs, AI agents for WhatsApp, Instagram and email, and custom operational software.',
      cards: [
        {
          id: 'web',
          headline: 'Web & Links',
          subhead: 'Landing Pages & Custom Link Hubs',
          body: 'High-converting landing pages and bespoke bio link aggregators built with your exact brand identity, fast load times, and clear conversion paths.',
          imageUrl: '/assets/screens/screen-landing-page.png',
          imageAlt: 'NEO landing page and custom bio link hub interface',
          secondaryCta: 'See details',
          primaryCta: 'Request a site',
          servicePath: '/servicos/landing-pages',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'Omnichannel AI',
          subhead: 'WhatsApp, Instagram & Email',
          body: 'AI agents trained on your business rules that reply naturally, read photos, audio notes, and PDFs, and hand off to your team in 1 click.',
          imageUrl: '/assets/screens/screen-inbox-whatsapp.png',
          imageAlt: 'NEO WhatsApp AI inbox with audio transcription and 1-click pause',
          secondaryCta: 'View plans',
          primaryCta: 'View service',
          servicePath: '/servicos/ia-whatsapp',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software & Tech',
          subhead: 'Custom systems & NEO Hub',
          body: 'Operational dashboards, live inventory, scheduling with commissions, API integrations, and custom automations that remove manual bottlenecks.',
          imageUrl: '/assets/screens/screen-agenda.png',
          imageAlt: 'NEO modular dashboard with sales, scheduling, billing and API integrations',
          secondaryCta: 'View demo',
          primaryCta: 'View service',
          servicePath: '/servicos/software-sob-medida',
          actionTarget: 'demo-retail'
        }
      ],
      highlights: [
        {
          iconKey: 'zap',
          title: 'From first click to sale',
          body: 'Connect your landing page and bio link hub directly to AI channels so leads get answers in seconds.'
        },
        {
          iconKey: 'eye',
          title: 'Humanized multimodal AI',
          body: 'Understands free text, photos, voice notes, and PDF receipts naturally—zero rigid "press 1" menus.'
        },
        {
          iconKey: 'shield',
          title: 'Secure & modular software',
          body: 'Enable only the modules you need today and expand with custom integrations while staying in control.'
        }
      ]
    },
    plansSection: {
      badge: 'WhatsApp AI Plans',
      heading: 'Straightforward plans for WhatsApp AI.',
      subtitle:
        'Pick your billing cycle for the NEO WhatsApp AI platform. Need a Landing Page, Link Hub, Instagram/Email AI, or custom software? Request it right below.',
      directAnswer:
        'NEO WhatsApp AI starts at US$ 39/mo (Annual), US$ 49/mo (Semi-Annual), or US$ 59/mo (Monthly) with transparent payment and cancel-anytime monthly billing.',
      customBannerTitle: 'Looking for a Landing Page, Link Hub, Instagram/Email AI, or custom software?',
      customBannerText:
        'Complete our quick 2-step form choosing your industry and services so we can prepare a tailored proposal.',
      customBannerCta: 'Custom projects',
      currency: 'US$',
      plans: [
        {
          name: 'Monthly',
          subhead: 'Full flexibility to start',
          price: '59',
          period: '/mo',
          description: 'Test NEO WhatsApp AI across your daily workflow with zero long-term lock-in.',
          features: [
            'Humanized WhatsApp AI with photo vision',
            'Schedule, Work Orders & Catalog',
            'CSV and Excel inventory import',
            '1-click pause for human handoff',
            'Cancel freely at any time'
          ],
          cta: 'Start Monthly',
          featured: false
        },
        {
          name: 'Semi-Annual',
          subhead: 'Predictability and real savings',
          price: '49',
          period: '/mo',
          description: 'The right balance of savings and reliability for growing operations.',
          features: [
            'Everything in Monthly included',
            'POS API live price synchronization',
            'Team schedules, commissions & tiers',
            'Priority onboarding support',
            'Save US$ 60 every 6 months'
          ],
          cta: 'Choose Semi-Annual',
          featured: false
        },
        {
          name: 'Annual',
          subhead: 'Maximum operational return',
          price: '39',
          period: '/mo',
          badge: 'Most popular',
          description: 'Best value to run your WhatsApp desk and operations all year round.',
          features: [
            'Everything in Semi-Annual included',
            'Guided team onboarding',
            'Catalog photos & videos in bot chats',
            'Automated customer recall cycles',
            'Save US$ 240 per year'
          ],
          cta: 'Lock in Annual',
          featured: true
        }
      ],
      billingPolicy: {
        title: 'Transparent payment & cancellation',
        paymentSummary: 'Pay via PIX, credit card, or bank slip depending on your cycle, with zero hidden fees.',
        cancellationSummary:
          'Cancel the Monthly plan anytime with no penalty and keep access until the end of the paid period. Semi-Annual and Annual plans lock in the discounted rate and let you disable renewal before the next due date.',
        items: [
          { label: 'Payment methods', text: 'PIX, credit card, or bank slip with clear receipts.' },
          { label: 'No lock-in on Monthly', text: 'Cancel anytime with zero penalty until the end of your billing period.' },
          { label: 'Cycle renewal', text: 'Turn off renewal before the next billing date on Semi-Annual or Annual plans.' }
        ]
      }
    },
    faqSection: {
      heading: 'Frequently asked questions',
      directAnswer: 'Straight answers on pricing, onboarding time, switching phone numbers, privacy, and billing.',
      items: [
        {
          q: 'How much does NEO cost?',
          a: 'WhatsApp AI plans are US$ 59/mo (Monthly), US$ 49/mo (Semi-Annual), or US$ 39/mo (Annual). Landing pages, link hubs, Instagram/email AI, and custom software follow a fixed scope quote.'
        },
        {
          q: 'What is the onboarding and delivery timeline?',
          a: 'WhatsApp AI goes live in 2–5 business days. Link hubs take 3–5 business days, landing pages 7–14 business days, and custom software follows a staged milestone schedule.'
        },
        {
          q: 'Can I switch my WhatsApp number later without losing data?',
          a: 'Yes. Disconnect the old number and scan the new QR Code—clients, catalog, quotes, billing, and history remain 100% intact.'
        },
        {
          q: 'How does NEO handle data privacy and security?',
          a: 'Each company is strictly isolated (multi-tenant), encrypted in transit, protected by OWASP security controls, and handled in compliance with LGPD.'
        },
        {
          q: 'Can I hire just a landing page or link aggregator?',
          a: 'Yes. Every solution works standalone or connected together.'
        },
        {
          q: 'How do payment and cancellation work?',
          a: 'Pay via PIX, card, or bank slip. Monthly plans have zero lock-in; fixed cycles allow disabling renewal before the next billing date.'
        }
      ]
    },
    footer: {
      tagline: 'Digital Solutions & AI',
      servicesTitle: 'Services',
      companyTitle: 'Company',
      accessTitle: 'Access',
      servicesAll: 'All services',
      about: 'About NEO',
      plans: 'WhatsApp AI Plans',
      faq: 'FAQ',
      demoServices: 'Services Demo',
      demoRetail: 'Retail Demo',
      admin: 'Admin'
    }
  },

  es: {
    nav: {
      menu: 'Menú',
      close: 'Cerrar',
      login: 'Entrar',
      signup: 'Solicitar proyecto',
      cards: {
        platformTitle: 'Soluciones NEO',
        platformDesc: 'Landing pages, agregador de links, IA multicanal y software a medida.',
        modules: 'Áreas de acción',
        agendaOs: '¿Cómo funciona?',
        catalogPdv: 'Ver la IA conversando',
        plansTitle: 'Planes y Proyectos',
        plansDesc: 'Suscripción de IA para WhatsApp o proyectos digitales a medida.',
        plansLink: 'Planes IA WhatsApp',
        inquiryLink: 'Proyectos a medida',
        faqLink: 'Preguntas frecuentes',
        accessTitle: 'Panel y Demos',
        accessDesc: 'Explora el panel real con datos de demostración o inicia sesión.',
        enterPanel: 'Entrar al panel',
        demoServices: 'Demo Servicios',
        demoRetail: 'Demo Comercio',
        servicesPage: 'Todos los servicios',
        aboutPage: 'Sobre NEO'
      }
    },
    hero: {
      badge: 'NEO | Soluciones Digitales & IA',
      headlinePrefix: 'Tecnología y software para escalar tu empresa con',
      rotatingWords: [
        'landing pages.',
        'IA en WhatsApp.',
        'IA en Instagram.',
        'IA en correo.',
        'links en tu bio.',
        'software a medida.'
      ],
      subtitle:
        'Creamos landing pages de alta conversión, agregadores de links personalizados, agentes de IA para WhatsApp, Instagram y correo, y software hecho para la rutina de tu negocio.',
      primaryCta: 'Solicitar proyecto',
      secondaryCta: 'Entrar al panel'
    },
    wallItems: [
      {
        image: WALL_IMAGES[0],
        badge: 'Alta conversión',
        title: 'Landing Pages a Medida',
        subtitle: 'Páginas rápidas con diseño de producto hechas para convertir visitas en clientes.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[1],
        badge: 'Bio personalizada',
        title: 'Agregador de Links',
        subtitle: 'Hub propio con la identidad de tu marca para Instagram y campañas.'
      },
      {
        image: WALL_IMAGES[2],
        badge: 'Datos reales',
        title: 'Tráfico y Telemetría',
        subtitle: 'Monitorea clics, conversiones, tasa de la IA y demandas en vivo.'
      },
      {
        image: WALL_IMAGES[3],
        badge: 'Comercio y Stock',
        title: 'Catálogo Conectado',
        subtitle: 'Productos, fotos, videos y precios sincronizados con tus chats.'
      },
      {
        image: WALL_IMAGES[4],
        badge: 'Atención 24h',
        title: 'IA para WhatsApp',
        subtitle: 'Conversación natural con lectura de fotos, audios, PDFs y stock real.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[5],
        badge: 'Bandeja inteligente',
        title: 'IA para Correo',
        subtitle: 'Clasificación automática, respuestas rápidas y organización de presupuestos.'
      },
      {
        image: WALL_IMAGES[6],
        badge: 'Direct y Leads',
        title: 'IA para Instagram',
        subtitle: 'Responde mensajes directos y comentarios en segundos sin perder oportunidades.'
      },
      {
        image: WALL_IMAGES[7],
        badge: 'Agenda IA',
        title: 'Clínicas y Servicios',
        subtitle: 'Reservas automáticas, equipo, comisiones y recordatorios de retorno.'
      },
      {
        image: WALL_IMAGES[8],
        badge: 'Ingeniería NEO',
        title: 'Software y Automatización',
        subtitle: 'Sistemas web, integraciones API y paneles diseñados para tu operación.',
        spanRows: 2
      },
      {
        image: WALL_IMAGES[9],
        badge: 'Hojas y POS',
        title: 'Integraciones Ágiles',
        subtitle: 'Conecta Excel, CSV, ERPs y las herramientas que ya usa tu equipo.'
      },
      {
        image: WALL_IMAGES[10],
        badge: 'Pausa 1 clic',
        title: 'Control Humano Total',
        subtitle: 'Asume cualquier conversación delicada al instante sin perder el historial.'
      },
      {
        image: WALL_IMAGES[11],
        badge: 'Todos los rubros',
        title: 'Negocios Locales y Digitales',
        subtitle: 'Desde tiendas y clínicas hasta oficinas, talleres y marcas digitales.'
      }
    ],
    featuresSection: {
      eyebrow: 'Áreas de acción',
      heading: 'Presencia digital, IA multicanal y software en un solo ecosistema.',
      directAnswer:
        'NEO ofrece tres áreas independientes o integradas: páginas web y agregador de links, IA para WhatsApp, Instagram y correo, y software operativo a medida.',
      cards: [
        {
          id: 'web',
          headline: 'Web y Links',
          subhead: 'Landing Pages y Agregador de Links',
          body: 'Diseñamos páginas de alta conversión y hubs de links personalizados con la identidad visual de tu marca y carga instantánea.',
          imageUrl: '/assets/screens/screen-landing-page.png',
          imageAlt: 'Pantalla de landing page y agregador de links personalizado de NEO',
          secondaryCta: 'Ver detalles',
          primaryCta: 'Solicitar sitio',
          servicePath: '/servicos/landing-pages',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'IA Multicanal',
          subhead: 'WhatsApp, Instagram y Correo',
          body: 'Agentes entrenados con las reglas de tu negocio que responden con tono humano, leen fotos, audios y PDFs y ceden al equipo en 1 clic.',
          imageUrl: '/assets/screens/screen-inbox-whatsapp.png',
          imageAlt: 'Pantalla del panel de WhatsApp con IA de NEO',
          secondaryCta: 'Ver planes',
          primaryCta: 'Ver servicio',
          servicePath: '/servicos/ia-whatsapp',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software y Tecnología',
          subhead: 'Sistemas a medida y Panel NEO',
          body: 'Paneles operativos, catálogo en vivo, agenda con comisiones, integraciones API y automatizaciones para eliminar cuellos de botella.',
          imageUrl: '/assets/screens/screen-agenda.png',
          imageAlt: 'Panel modular de software NEO con integraciones API',
          secondaryCta: 'Ver demo',
          primaryCta: 'Ver servicio',
          servicePath: '/servicos/software-sob-medida',
          actionTarget: 'demo-retail'
        }
      ],
      highlights: [
        {
          iconKey: 'zap',
          title: 'Del clic al cierre',
          body: 'Conecta tu landing page y agregador de links directo a tus canales con IA para responder en segundos.'
        },
        {
          iconKey: 'eye',
          title: 'IA multimodal y humana',
          body: 'Entiende texto libre, fotos, audios y comprobantes PDF con lenguaje natural, sin menús de "marca 1".'
        },
        {
          iconKey: 'shield',
          title: 'Software seguro y modular',
          body: 'Activa solo los módulos que necesitas hoy y crece con integraciones a medida manteniendo el control.'
        }
      ]
    },
    plansSection: {
      badge: 'Planes IA WhatsApp',
      heading: 'Planes claros para automatizar tu WhatsApp.',
      subtitle:
        'Elige el ciclo de la plataforma NEO para WhatsApp con IA. ¿Buscas Landing Page, Agregador de Links, IA en Instagram/Correo o software a medida? Solicítalo abajo.',
      directAnswer:
        'La IA para WhatsApp de NEO cuesta US$ 39/mes (Anual), US$ 49/mes (Semestral) o US$ 59/mes (Mensual) con cancelación libre en el Mensual.',
      customBannerTitle: '¿Necesitas Landing Page, Agregador de Links, IA en Instagram/Correo o software propio?',
      customBannerText:
        'Completa nuestro formulario rápido en 2 pasos eligiendo tu rubro y servicios de interés para armar una propuesta a medida.',
      customBannerCta: 'Proyectos a medida',
      currency: 'US$',
      plans: [
        {
          name: 'Mensual',
          subhead: 'Flexibilidad total para empezar',
          price: '59',
          period: '/mes',
          description: 'Para probar la IA de WhatsApp en tu rutina diaria sin compromisos a largo plazo.',
          features: [
            'WhatsApp con IA humana y visión de fotos',
            'Agenda, Órdenes de Servicio y Catálogo',
            'Importación de stock en CSV y Excel',
            'Pausa para atención humana en 1 clic',
            'Cancelación libre en cualquier momento'
          ],
          cta: 'Empezar Mensual',
          featured: false
        },
        {
          name: 'Semestral',
          subhead: 'Previsibilidad y ahorro real',
          price: '49',
          period: '/mes',
          description: 'Equilibrio entre ahorro y estabilidad para empresas en crecimiento.',
          features: [
            'Todo lo del plan Mensual incluido',
            'Sincronización de precios con API POS',
            'Equipo, comisiones y tarifas por tamaño',
            'Soporte prioritario en configuración',
            'Ahorro de US$ 60 cada semestre'
          ],
          cta: 'Elegir Semestral',
          featured: false
        },
        {
          name: 'Anual',
          subhead: 'Máximo retorno operativo',
          price: '39',
          period: '/mes',
          badge: 'Más elegido',
          description: 'Mejor relación costo-beneficio para operar WhatsApp y tu negocio todo el año.',
          features: [
            'Todo lo del plan Semestral incluido',
            'Onboarding asistido para tu equipo',
            'Envío de fotos y videos del catálogo en el bot',
            'Ciclos automáticos de retorno de clientes',
            'Ahorro de US$ 240 al año'
          ],
          cta: 'Asegurar plan Anual',
          featured: true
        }
      ],
      billingPolicy: {
        title: 'Pago y cancelación transparentes',
        paymentSummary: 'Pago mediante PIX, tarjeta o boleto según tu ciclo, sin cargos ocultos.',
        cancellationSummary:
          'Cancela el plan Mensual en cualquier momento sin penalidad. En ciclos Semestral y Anual puedes desactivar la renovación antes del próximo vencimiento.',
        items: [
          { label: 'Medios de pago', text: 'PIX, tarjeta de crédito o boleto con historial claro.' },
          { label: 'Sin permanencia en Mensual', text: 'Cancela cuando quieras manteniendo acceso hasta el fin del período pago.' },
          { label: 'Ciclos cerrados', text: 'Semestral y Anual aseguran el descuento y permiten cancelar renovación.' }
        ]
      }
    },
    faqSection: {
      heading: 'Preguntas frecuentes',
      directAnswer: 'Respuestas claras sobre precios, plazos, cambio de número, privacidad y cancelación.',
      items: [
        {
          q: '¿Cuánto cuesta NEO?',
          a: 'Los planes de IA para WhatsApp cuestan US$ 59/mes (Mensual), US$ 49/mes (Semestral) o US$ 39/mes (Anual). Proyectos web y software a medida tienen presupuesto tras el briefing.'
        },
        {
          q: '¿Cuál es el plazo de implementación?',
          a: 'WhatsApp IA en 2 a 5 días hábiles, agregador de links en 3 a 5 días hábiles, landing pages en 7 a 14 días hábiles y software a medida por etapas.'
        },
        {
          q: '¿Puedo cambiar el número de WhatsApp sin perder datos?',
          a: 'Sí. Solo escanea el nuevo QR Code: clientes, catálogo, agenda y presupuestos permanecen intactos.'
        },
        {
          q: '¿Cómo se protegen los datos?',
          a: 'Aislamiento estricto por empresa (multi-tenant), cifrado HTTPS/TLS, protecciones OWASP y cumplimiento de privacidad.'
        },
        {
          q: '¿Puedo contratar solo una landing page o un agregador de links?',
          a: 'Sí. Cada solución funciona por separado o integrada.'
        },
        {
          q: '¿Cómo funcionan el pago y la cancelación?',
          a: 'Pago por PIX, tarjeta o boleto. Cancelación libre en Mensual y desactivación de renovación en ciclos cerrados.'
        }
      ]
    },
    footer: {
      tagline: 'Soluciones Digitales & IA',
      servicesTitle: 'Servicios',
      companyTitle: 'Empresa',
      accessTitle: 'Acceso',
      servicesAll: 'Todos los servicios',
      about: 'Sobre NEO',
      plans: 'Planes IA WhatsApp',
      faq: 'Preguntas frecuentes',
      demoServices: 'Demo Servicios',
      demoRetail: 'Demo Comercio',
      admin: 'Admin'
    }
  }
};
