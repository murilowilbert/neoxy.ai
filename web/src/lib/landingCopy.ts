import type { Language } from '../components/LanguageProvider';
import type { DriftWallItem } from '../components/reactbits/DriftWall';

export interface LandingFeature {
  id: 'web' | 'ia' | 'software';
  headline: string;
  subhead: string;
  body: string;
  imageUrl: string;
  secondaryCta: string;
  primaryCta: string;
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
    cards: LandingFeature[];
    highlights: LandingHighlight[];
  };
  plansSection: {
    badge: string;
    heading: string;
    subtitle: string;
    customBannerTitle: string;
    customBannerText: string;
    customBannerCta: string;
    currency: string;
    plans: LandingPlan[];
  };
  faqSection: {
    heading: string;
    items: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    demoServices: string;
    demoRetail: string;
    admin: string;
  };
}

const WALL_IMAGES = [
  'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80', // 0 (Col 0 - TALL 2x) Landing Pages / Web UI
  'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=800&q=80', // 1 (Col 1) Agregador de Links / Bio
  'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80', // 2 (Col 2) Dados & Métricas
  'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&q=80', // 3 (Col 0) Comércio & Catálogo
  'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?auto=format&fit=crop&w=900&q=80', // 4 (Col 1 - TALL 2x) IA no WhatsApp Mobile
  'https://images.unsplash.com/photo-1557200134-90327ee9fafa?auto=format&fit=crop&w=800&q=80', // 5 (Col 2) IA para E-mail
  'https://images.unsplash.com/photo-1611162616305-c69b3fa7fbe0?auto=format&fit=crop&w=800&q=80', // 6 (Col 0) IA no Instagram
  'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=800&q=80', // 7 (Col 1) Clínicas & Agenda
  'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80', // 8 (Col 2 - TALL 2x) Software Sob Medida
  'https://images.unsplash.com/photo-1553413077-190dd305871c?auto=format&fit=crop&w=800&q=80', // 9 (Col 0) Estoque & PDV
  'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=800&q=80', // 10 (Col 1) Controle Humano
  'https://images.unsplash.com/photo-1516734212186-a967f81ad0d7?auto=format&fit=crop&w=800&q=80' // 11 (Col 2) Serviços & Pet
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
        catalogPdv: 'IA ao vivo no celular',
        plansTitle: 'Planos & Projetos',
        plansDesc: 'Assinatura de IA no WhatsApp ou projetos digitais feitos para sua marca.',
        plansLink: 'Planos IA WhatsApp',
        inquiryLink: 'Solicitar outros serviços',
        faqLink: 'Dúvidas frequentes',
        accessTitle: 'Painel & Demos',
        accessDesc: 'Explore o sistema NEO em funcionamento ou acesse sua conta.',
        enterPanel: 'Entrar no painel',
        demoServices: 'Demo Serviços',
        demoRetail: 'Demo Comércio'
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
      cards: [
        {
          id: 'web',
          headline: 'Web & Links',
          subhead: 'Landing Pages & Agregador de Links',
          body: 'Criamos páginas de alta conversão e hubs de links personalizados com o design exato da sua marca, carregamento instantâneo e foco em gerar contatos.',
          imageUrl:
            'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver detalhes',
          primaryCta: 'Solicitar site',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'IA Multicanal',
          subhead: 'WhatsApp, Instagram & E-mail',
          body: 'Agentes treinados nas regras do seu negócio que respondem em tom humano, entendem fotos, áudios e PDFs e passam para a equipe em 1 clique.',
          imageUrl:
            'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver planos',
          primaryCta: 'Testar painel',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software & Tecnologia',
          subhead: 'Sistemas sob medida & Painel NEO',
          body: 'Painéis operacionais, catálogo vivo, agenda com comissões, integrações de API e automações desenvolvidas para tirar sua empresa do improviso.',
          imageUrl:
            'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver demo',
          primaryCta: 'Falar sobre projeto',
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
      customBannerTitle: 'Quer Landing Page, Agregador de Links, IA no Instagram/E-mail ou um software próprio?',
      customBannerText:
        'Preencha nosso formulário rápido em 2 passos escolhendo seu nicho e serviço de interesse para montarmos uma proposta sob medida.',
      customBannerCta: 'Solicitar outros serviços',
      currency: 'R$',
      plans: [
        {
          name: 'Mensal',
          subhead: 'Flexibilidade total para começar',
          price: '297',
          period: '/mês',
          description: 'Para testar a IA de WhatsApp no dia a dia da operação sem compromisso de longo prazo.',
          features: [
            'WhatsApp com IA humanizada e visão de fotos',
            'Agenda, Ordens de Serviço e Catálogo',
            'Importação de estoque em CSV e Excel',
            'Pausa para atendimento humano em 1 clique',
            'Cancelamento livre a qualquer momento'
          ],
          cta: 'Começar no Mensal',
          featured: false
        },
        {
          name: 'Semestral',
          subhead: 'Previsibilidade e economia real',
          price: '247',
          period: '/mês',
          description: 'Equilíbrio entre economia e previsibilidade para empresas em crescimento.',
          features: [
            'Tudo do plano Mensal incluso',
            'Sincronização de preços com API PDV',
            'Equipe, comissões e preços por porte',
            'Suporte prioritário na configuração',
            'Economia de R$ 300 no semestre'
          ],
          cta: 'Escolher Semestral',
          featured: false
        },
        {
          name: 'Anual',
          subhead: 'Máximo retorno operacional',
          price: '197',
          period: '/mês',
          badge: 'Mais escolhido',
          description: 'Melhor custo-benefício para operar o WhatsApp e a bancada o ano todo.',
          features: [
            'Tudo do plano Semestral incluso',
            'Onboarding assistido para sua equipe',
            'Envio de fotos e vídeos do catálogo no bot',
            'Ciclos de retorno automático de clientes',
            'Economia de R$ 1.200 no ano'
          ],
          cta: 'Garantir plano Anual',
          featured: true
        }
      ]
    },
    faqSection: {
      heading: 'Dúvidas frequentes',
      items: [
        {
          q: 'Quais soluções a NEO desenvolve além da IA para WhatsApp?',
          a: 'Atuamos como parceiro de tecnologia e software: criamos landing pages de alta conversão, agregadores de links personalizados, agentes de IA para WhatsApp, Instagram e e-mail, além de painéis e automações sob medida.'
        },
        {
          q: 'Posso contratar apenas uma landing page ou um agregador de links?',
          a: 'Sim. Todas as frentes funcionam de forma independente ou integradas. Você pode começar com uma landing page ou hub de links e depois conectar a IA nos seus canais.'
        },
        {
          q: 'Como funciona a IA para WhatsApp, Instagram e E-mail?',
          a: 'Treinamos a IA com as informações reais da sua empresa (produtos, serviços, horários e regras). Ela responde em tom natural, entende fotos, áudios e PDFs e permite pausa humana em 1 clique.'
        },
        {
          q: 'Meu WhatsApp ou Instagram pode ser bloqueado?',
          a: 'A NEO responde apenas clientes que entram em contato ou aguardam retorno, com ritmo humanizado e sem disparos em massa não solicitados, preservando a reputação dos seus canais.'
        },
        {
          q: 'Qual a diferença do agregador de links da NEO para ferramentas comuns?',
          a: 'Ele é desenhado com a identidade visual exata da sua marca, domínio próprio, carregamento instantâneo, acompanhamento de cliques e integração direta com WhatsApp e campanhas.'
        },
        {
          q: 'Vocês adaptam o software para o meu nicho?',
          a: 'Sim. Nossa plataforma é modular (Comércio, Serviços, Clínicas, Escritórios ou Operação Completa) e também desenvolvemos integrações e telas sob medida quando sua operação precisa.'
        },
        {
          q: 'Como funciona a fidelidade e a contratação?',
          a: 'No plano Mensal de IA para WhatsApp não há fidelidade. Já projetos de landing pages, agregadores de links e softwares sob medida têm escopo e prazo fechados após o briefing.'
        }
      ]
    },
    footer: {
      tagline: 'Soluções Digitais & IA',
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
        catalogPdv: 'Live mobile AI',
        plansTitle: 'Plans & Projects',
        plansDesc: 'Monthly WhatsApp AI plans or custom digital projects tailored to your brand.',
        plansLink: 'WhatsApp AI Plans',
        inquiryLink: 'Request other services',
        faqLink: 'FAQ',
        accessTitle: 'Dashboard & Demos',
        accessDesc: 'Explore the live NEO dashboard with demo data or sign in.',
        enterPanel: 'Sign in to dashboard',
        demoServices: 'Services Demo',
        demoRetail: 'Retail Demo'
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
      cards: [
        {
          id: 'web',
          headline: 'Web & Links',
          subhead: 'Landing Pages & Custom Link Hubs',
          body: 'High-converting landing pages and bespoke bio link aggregators built with your exact brand identity, fast load times, and clear conversion paths.',
          imageUrl:
            'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'See how it works',
          primaryCta: 'Request a site',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'Omnichannel AI',
          subhead: 'WhatsApp, Instagram & Email',
          body: 'AI agents trained on your business rules that reply naturally, read photos, audio notes, and PDFs, and hand off to your team in 1 click.',
          imageUrl:
            'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'View plans',
          primaryCta: 'Try dashboard',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software & Tech',
          subhead: 'Custom systems & NEO Hub',
          body: 'Operational dashboards, live inventory, scheduling with commissions, API integrations, and custom automations that remove manual bottlenecks.',
          imageUrl:
            'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'View demo',
          primaryCta: 'Discuss project',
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
      customBannerTitle: 'Looking for a Landing Page, Link Hub, Instagram/Email AI, or custom software?',
      customBannerText:
        'Complete our quick 2-step form choosing your industry and services so we can prepare a tailored proposal.',
      customBannerCta: 'Request other services',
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
      ]
    },
    faqSection: {
      heading: 'Frequently asked questions',
      items: [
        {
          q: 'What does NEO build beyond WhatsApp AI?',
          a: 'We operate as a digital solutions & software studio: high-converting landing pages, custom bio link aggregators, AI agents for WhatsApp, Instagram and email, plus custom dashboards and automations.'
        },
        {
          q: 'Can I hire NEO just for a landing page or link aggregator?',
          a: 'Yes. Every solution works standalone or connected together. You can launch a landing page or link hub first and add AI channels later.'
        },
        {
          q: 'How does omnichannel AI work on WhatsApp, Instagram, and Email?',
          a: 'We train your AI on your real catalog, services, hours, and policies. It replies naturally, understands photos, voice notes, and PDFs, and lets your team step in with 1 click.'
        },
        {
          q: 'Could my WhatsApp or Instagram account get blocked?',
          a: 'NEO only replies to customers who message you or await updates—using human pacing and zero unsolicited bulk spam.'
        },
        {
          q: 'How is NEO’s link aggregator different from generic link tools?',
          a: 'It is custom-crafted to match your brand design, runs on your own domain, loads instantly, tracks traffic, and connects straight into your AI channels.'
        },
        {
          q: 'Do you tailor software for my industry?',
          a: 'Yes. Our dashboard is modular (Retail, Services, Clinics, Offices, or Hybrid) and we also build custom screens and integrations when needed.'
        },
        {
          q: 'Is there a contract lock-in?',
          a: 'Monthly WhatsApp AI has zero lock-in. Landing pages, link hubs, and bespoke software projects follow a clear, fixed scope and timeline.'
        }
      ]
    },
    footer: {
      tagline: 'Digital Solutions & AI',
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
        catalogPdv: 'IA en vivo en el móvil',
        plansTitle: 'Planes y Proyectos',
        plansDesc: 'Suscripción de IA para WhatsApp o proyectos digitales a medida.',
        plansLink: 'Planes IA WhatsApp',
        inquiryLink: 'Solicitar otros servicios',
        faqLink: 'Preguntas frecuentes',
        accessTitle: 'Panel y Demos',
        accessDesc: 'Explora el panel real con datos de demostración o inicia sesión.',
        enterPanel: 'Entrar al panel',
        demoServices: 'Demo Servicios',
        demoRetail: 'Demo Comercio'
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
      cards: [
        {
          id: 'web',
          headline: 'Web y Links',
          subhead: 'Landing Pages y Agregador de Links',
          body: 'Diseñamos páginas de alta conversión y hubs de links personalizados con la identidad visual de tu marca y carga instantánea.',
          imageUrl:
            'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver detalles',
          primaryCta: 'Solicitar sitio',
          actionTarget: 'orcamento'
        },
        {
          id: 'ia',
          headline: 'IA Multicanal',
          subhead: 'WhatsApp, Instagram y Correo',
          body: 'Agentes entrenados con las reglas de tu negocio que responden con tono humano, leen fotos, audios y PDFs y ceden al equipo en 1 clic.',
          imageUrl:
            'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver planes',
          primaryCta: 'Probar panel',
          actionTarget: 'planos'
        },
        {
          id: 'software',
          headline: 'Software y Tecnología',
          subhead: 'Sistemas a medida y Panel NEO',
          body: 'Paneles operativos, catálogo en vivo, agenda con comisiones, integraciones API y automatizaciones para eliminar cuellos de botella.',
          imageUrl:
            'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80',
          secondaryCta: 'Ver demo',
          primaryCta: 'Hablar del proyecto',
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
      customBannerTitle: '¿Necesitas Landing Page, Agregador de Links, IA en Instagram/Correo o software propio?',
      customBannerText:
        'Completa nuestro formulario rápido en 2 pasos eligiendo tu rubro y servicios de interés para armar una propuesta a medida.',
      customBannerCta: 'Solicitar otros servicios',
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
      ]
    },
    faqSection: {
      heading: 'Preguntas frecuentes',
      items: [
        {
          q: '¿Qué soluciones desarrolla NEO además de IA para WhatsApp?',
          a: 'Trabajamos como estudio de tecnología y software: creamos landing pages de alta conversión, agregadores de links personalizados, IA para WhatsApp, Instagram y correo, y paneles a medida.'
        },
        {
          q: '¿Puedo contratar solo una landing page o un agregador de links?',
          a: 'Sí. Cada solución funciona por separado o integrada. Puedes lanzar tu sitio o hub de links hoy y sumar canales con IA después.'
        },
        {
          q: '¿Cómo funciona la IA en WhatsApp, Instagram y Correo?',
          a: 'Entrenamos la IA con tus datos reales (productos, servicios, horarios y reglas). Responde con tono natural, lee fotos, audios y PDFs y cede al equipo en 1 clic.'
        },
        {
          q: '¿Mi WhatsApp o Instagram puede ser bloqueado?',
          a: 'NEO solo responde a clientes que inician contacto o esperan avisos, con ritmo humano y sin envíos masivos no solicitados.'
        },
        {
          q: '¿En qué se diferencia el agregador de links de NEO?',
          a: 'Se diseña con la identidad exacta de tu marca, dominio propio, carga veloz, medición de clics e integración directa con WhatsApp y campañas.'
        },
        {
          q: '¿Adaptan el software a mi rubro?',
          a: 'Sí. La plataforma es modular (Comercio, Servicios, Clínicas, Oficinas u Operación Completa) y también desarrollamos integraciones a medida.'
        },
        {
          q: '¿Tiene permanencia mínima?',
          a: 'El plan Mensual de IA para WhatsApp no tiene permanencia. Los proyectos web y de software a medida tienen alcance y plazo definidos tras el briefing.'
        }
      ]
    },
    footer: {
      tagline: 'Soluciones Digitales & IA',
      demoServices: 'Demo Servicios',
      demoRetail: 'Demo Comercio',
      admin: 'Admin'
    }
  }
};
