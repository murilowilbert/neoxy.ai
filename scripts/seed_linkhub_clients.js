/**
 * Seed idempotente das páginas do Agregador de Links (Web -> Links) para:
 *  - Moura Estética Automotiva (`estetica-moura`) — Igrejinha/RS (@esteticaautomotivamouraa)
 *  - ABG Despachante (`abg-despachante`) — Parobé/RS (@abg_despachante)
 *
 * Pode ser executado isoladamente (`node scripts/seed_linkhub_clients.js`) sem alterar outros tenants,
 * ou chamado diretamente por `prisma/seed.js`.
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

async function seedLinkEventsIfEmpty(prisma, page, tenantId, clickTargets, baseDailyViews) {
  const existingCount = await prisma.linkHubEvent.count({ where: { pageId: page.id } });
  if (existingCount > 0) return;

  const batch = [];
  const channels = ['instagram', 'instagram', 'instagram', 'whatsapp', 'whatsapp', 'direct', 'google'];
  const devices = ['MOBILE_IOS', 'MOBILE_IOS', 'MOBILE_ANDROID', 'MOBILE_ANDROID', 'MOBILE_ANDROID', 'DESKTOP'];

  for (let dayOffset = 29; dayOffset >= 0; dayOffset--) {
    const viewsToday = baseDailyViews + ((dayOffset * 7) % 9) + (dayOffset % 7 === 0 || dayOffset % 7 === 6 ? 5 : 0);
    for (let v = 0; v < viewsToday; v++) {
      const d = new Date();
      d.setDate(d.getDate() - dayOffset);
      d.setHours(9 + ((v * 3 + dayOffset) % 12), (v * 13) % 59, 0, 0);
      const visitorHash = `v_${page.slug.slice(0, 5)}_${dayOffset}_${v % Math.max(1, Math.floor(viewsToday * 0.8))}`;
      const sourceChannel = channels[(v + dayOffset) % channels.length];
      const deviceType = devices[(v * 3 + dayOffset) % devices.length];

      batch.push({
        pageId: page.id,
        tenantId,
        eventType: 'VIEW',
        visitorHash,
        sourceChannel,
        deviceType,
        createdAt: d
      });

      batch.push({
        pageId: page.id,
        tenantId,
        eventType: 'DURATION',
        visitorHash,
        sourceChannel,
        deviceType,
        durationMs: (28 + ((v * 11 + dayOffset * 7) % 58)) * 1000,
        createdAt: new Date(d.getTime() + 28000)
      });

      if ((v + dayOffset) % 4 !== 0) {
        const picked = clickTargets[(v * 3 + dayOffset) % clickTargets.length];
        batch.push({
          pageId: page.id,
          tenantId,
          eventType: picked.eventType || 'CLICK',
          blockId: picked.blockId,
          blockLabel: picked.blockLabel,
          targetUrl: picked.targetUrl || null,
          visitorHash,
          sourceChannel,
          deviceType,
          createdAt: new Date(d.getTime() + 10000)
        });
      }
    }
  }

  await prisma.linkHubEvent.createMany({ data: batch });
}

async function seedNewLinkHubClients(prisma, defaultPassHashInput) {
  const defaultPassHash = defaultPassHashInput || (await bcrypt.hash('neo123', 10));

  const superAdmin = await prisma.user.findUnique({ where: { email: 'admin@neoxy.ai' } });

  // =========================================================================
  // 1. MOURA ESTÉTICA AUTOMOTIVA — Igrejinha/RS (@esteticaautomotivamouraa)
  // =========================================================================
  const mouraOwner = await prisma.user.upsert({
    where: { email: 'contato@esteticamoura.com.br' },
    update: { name: 'Equipe Moura Estética', role: 'USER', passwordHash: defaultPassHash },
    create: {
      name: 'Equipe Moura Estética',
      email: 'contato@esteticamoura.com.br',
      role: 'USER',
      passwordHash: defaultPassHash
    }
  });

  const mouraSettings = {
    ai: {
      attendantName: 'Moura Estética',
      tone: 'direto, profissional e cuidadoso',
      botIdentity: 'atendente da Moura Estética Automotiva em Igrejinha - RS',
      greeting: 'Olá! Bem-vindo à Moura Estética Automotiva. Como podemos cuidar do seu veículo hoje?'
    },
    company: {
      about: 'Onde o cuidado vira excelência. Lavagem premium e detalhada, polimento técnico e comercial, higienização de bancos de couro, faróis, motor e motos em Igrejinha - RS.',
      address: 'Rua Berthalina Kirsch, 83 - Bairro Viaduto, Igrejinha - RS (junto à Troca Moura, 3 min do centro)',
      phone: '51995507511'
    }
  };

  const mouraTenant = await prisma.tenant.upsert({
    where: { slug: 'estetica-moura' },
    update: {
      name: 'Moura Estética Automotiva',
      segment: 'Estética Automotiva & Detalhamento',
      businessType: 'SERVICE',
      enabledModules: JSON.stringify(['agenda', 'crm', 'web_links']),
      settings: JSON.stringify(mouraSettings),
      active: true
    },
    create: {
      slug: 'estetica-moura',
      name: 'Moura Estética Automotiva',
      segment: 'Estética Automotiva & Detalhamento',
      businessType: 'SERVICE',
      enabledModules: JSON.stringify(['agenda', 'crm', 'web_links']),
      settings: JSON.stringify(mouraSettings),
      active: true
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: mouraOwner.id, tenantId: mouraTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: mouraOwner.id, tenantId: mouraTenant.id, role: 'OWNER' }
  });
  if (superAdmin) {
    await prisma.tenantMember.upsert({
      where: { userId_tenantId: { userId: superAdmin.id, tenantId: mouraTenant.id } },
      update: { role: 'OWNER' },
      create: { userId: superAdmin.id, tenantId: mouraTenant.id, role: 'OWNER' }
    });
  }

  const mouraTheme = {
    mode: 'dark',
    bg: '#0B0B0D',
    surface: '#141418',
    surfaceAlt: '#1E1E24',
    border: 'rgba(255, 255, 255, 0.10)',
    text: '#F5F5F7',
    muted: '#A1A1AA',
    accent: '#DC2626',
    accentFg: '#FFFFFF',
    couponGradient: 'linear-gradient(135deg, #18181B 0%, #7F1D1D 52%, #DC2626 100%)',
    couponBottomGradient:
      'linear-gradient(180deg, rgba(11, 11, 13, 0.72) 0%, rgba(11, 11, 13, 0.44) 100%)',
    couponText: '#FFFFFF',
    heroOverlay:
      'linear-gradient(180deg, rgba(11,11,13,0.56) 0%, rgba(11,11,13,0.14) 40%, rgba(11,11,13,0.90) 100%)',
    footerStyle: 'split_logo_terms',
    typography: {
      navbarBrand: 'oswald',
      heroTitle: 'space_grotesk',
      couponDisplay: 'oswald',
      cardTitle: 'space_grotesk',
      buttonLabel: 'dm_sans',
      body: 'dm_sans'
    },
    navbar: {
      enabled: true,
      style: 'glass_pill',
      glassBg: 'rgba(11, 11, 13, 0.74)',
      brandLabel: 'MOURA ESTÉTICA',
      ctaLabel: 'Agendar',
      ctaBg: '#DC2626',
      ctaFg: '#FFFFFF',
      ctaUrl: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Vim%20pelo%20Instagram%20e%20quero%20agendar%20um%20hor%C3%A1rio%20na%20Moura%20Est%C3%A9tica%20Automotiva.'
    }
  };

  const mouraBlocks = [
    {
      id: 'hero-moura',
      type: 'hero_carousel',
      layout: 'full_bleed',
      showStatusBadge: true,
      logoText: 'MOURA ESTÉTICA',
      statusBadge: 'Igrejinha - RS',
      statusTone: 'live',
      slides: [
        {
          id: 'moura-slide-1',
          headline: 'Onde o cuidado vira excelência.',
          pillPrefix: 'ESTÚDIO AUTOMOTIVO',
          pillLabel: 'Agendar horário no WhatsApp',
          imageUrl: 'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 55,
          imageZoom: 1,
          ctaUrl: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20agendar%20uma%20avalia%C3%A7%C3%A3o%20na%20Moura%20Est%C3%A9tica.'
        },
        {
          id: 'moura-slide-2',
          headline: 'Polimento técnico e brilho profundo.',
          pillPrefix: 'CARROS & MOTOS',
          pillLabel: 'Solicitar orçamento',
          imageUrl: 'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          ctaUrl: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20or%C3%A7amento%20para%20polimento%20t%C3%A9cnico.'
        }
      ]
    },
    {
      id: 'moura-services-accordion',
      type: 'auto_accordion_buttons',
      sectionTitle: 'Nossos serviços',
      intervalMs: 4800,
      aspectRatio: '16/10',
      items: [
        {
          id: 'moura-srv-lavagem',
          label: 'Lavagem Premium & Detalhada',
          sublabel: 'Acabamento minucioso em cada detalhe',
          badge: 'Mais procurado',
          ctaLabel: 'Agendar',
          icon: 'car',
          imageUrl: 'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20agendar%20Lavagem%20Premium%20e%20Detalhada.'
        },
        {
          id: 'moura-srv-polimento',
          label: 'Polimento Técnico & Comercial',
          sublabel: 'Correção de pintura e espelhamento',
          badge: 'Destaque',
          ctaLabel: 'Orçamento',
          icon: 'wrench',
          imageUrl: 'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20or%C3%A7amento%20para%20Polimento%20T%C3%A9cnico%20ou%20Comercial.'
        },
        {
          id: 'moura-srv-couro',
          label: 'Bancos de Couro',
          sublabel: 'Limpeza técnica e hidratação efeito fosco',
          ctaLabel: 'Agendar',
          icon: 'shield',
          imageUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 55,
          imageZoom: 1,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20limpeza%20e%20hidrata%C3%A7%C3%A3o%20dos%20bancos%20de%20couro.'
        },
        {
          id: 'moura-srv-farois',
          label: 'Faróis & Motor',
          sublabel: 'Restauração de faróis e limpeza de cofre',
          ctaLabel: 'Orçamento',
          icon: 'wrench',
          imageUrl: 'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20or%C3%A7amento%20para%20far%C3%B3is%20e%20motor.'
        },
        {
          id: 'moura-srv-motos',
          label: 'Motos & Quadriciclos',
          sublabel: 'Detalhamento completo para duas e quatro rodas',
          ctaLabel: 'Agendar',
          icon: 'car',
          imageUrl: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Quero%20agendar%20detalhamento%20para%20minha%20moto%2Fquadriciclo.'
        }
      ]
    },
    {
      id: 'moura-gallery-slideshow',
      type: 'slideshow_card_button',
      aspectRatio: '16/10',
      intervalMs: 3200,
      order: 'sequential',
      label: 'Galeria de Resultados',
      sublabel: 'Confira projetos reais no nosso Instagram',
      badge: 'Portfólio',
      icon: 'images',
      url: 'https://www.instagram.com/esteticaautomotivamouraa/',
      images: [
        {
          id: 'moura-gal-1',
          imageUrl: 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=80',
          caption: 'Polimento técnico',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        },
        {
          id: 'moura-gal-2',
          imageUrl: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=900&q=80',
          caption: 'Brilho intenso',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        },
        {
          id: 'moura-gal-3',
          imageUrl: 'https://images.unsplash.com/photo-1542362567-b07e54358753?auto=format&fit=crop&w=900&q=80',
          caption: 'Proteção de pintura',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        },
        {
          id: 'moura-gal-4',
          imageUrl: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=900&q=80',
          caption: 'Lavagem detalhada',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        }
      ]
    },
    {
      id: 'moura-location-card',
      type: 'image_card_button',
      aspectRatio: '16/10',
      label: 'Junto à Troca Moura',
      sublabel: 'A 3 min do centro · Igrejinha - RS',
      badge: 'Fácil acesso',
      ctaLabel: 'Ver rota',
      icon: 'map',
      imageUrl: 'https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=900&q=80',
      imagePosX: 50,
      imagePosY: 55,
      imageZoom: 1,
      url: 'https://maps.google.com/?q=Rua+Berthalina+Kirsch+83+Igrejinha+RS'
    },
    {
      id: 'moura-links',
      type: 'action_links',
      iconStyle: 'boxed',
      items: [
        {
          id: 'moura-btn-wpp-1',
          label: 'Agendar no WhatsApp',
          sublabel: '(51) 99550-7511 · Atendimento direto',
          icon: 'whatsapp',
          accent: true,
          url: 'https://wa.me/5551995507511?text=Ol%C3%A1!%20Vim%20pelo%20link%20da%20bio%20e%20quero%20agendar%20um%20hor%C3%A1rio.'
        },
        {
          id: 'moura-btn-wpp-2',
          label: 'WhatsApp Alternativo',
          sublabel: '(51) 98054-1124 · Orçamentos rápidos',
          icon: 'phone',
          accent: false,
          url: 'https://wa.me/5551980541124?text=Ol%C3%A1!%20Gostaria%20de%20um%20or%C3%A7amento%20na%20Moura%20Est%C3%A9tica.'
        },
        {
          id: 'moura-btn-maps',
          label: 'Como chegar — Bairro Viaduto',
          sublabel: 'Rua Berthalina Kirsch, 83 · Igrejinha - RS',
          address: 'Rua Berthalina Kirsch, 83, Bairro Viaduto, Igrejinha - RS',
          actionType: 'map_picker',
          icon: 'map',
          url: 'https://maps.google.com/?q=Rua+Berthalina+Kirsch+83+Igrejinha+RS'
        }
      ]
    },
    {
      id: 'moura-hours',
      type: 'hours_accordion',
      title: 'Horários e localização',
      rows: [
        { day: 'Localização', hours: 'Junto à Troca Moura (3 min do centro)' },
        { day: 'Segunda a Sexta', hours: 'Consulte horários disponíveis' },
        { day: 'Sábado', hours: 'Mediante agendamento' }
      ]
    },
    {
      id: 'moura-socials',
      type: 'social_circles',
      items: [
        {
          id: 'moura-soc-ig',
          label: 'Instagram',
          icon: 'instagram',
          url: 'https://www.instagram.com/esteticaautomotivamouraa/'
        },
        {
          id: 'moura-soc-wpp',
          label: 'WhatsApp',
          icon: 'whatsapp',
          url: 'https://wa.me/5551995507511'
        }
      ]
    }
  ];

  const mouraLinkPage = await prisma.linkHubPage.upsert({
    where: { tenantId: mouraTenant.id },
    update: {
      slug: 'estetica-moura',
      title: 'Moura Estética Automotiva',
      subtitle: 'Onde o cuidado vira excelência · Igrejinha - RS',
      logoText: 'MOURA ESTÉTICA',
      themeJson: JSON.stringify(mouraTheme),
      blocksJson: JSON.stringify(mouraBlocks),
      active: true
    },
    create: {
      tenantId: mouraTenant.id,
      slug: 'estetica-moura',
      title: 'Moura Estética Automotiva',
      subtitle: 'Onde o cuidado vira excelência · Igrejinha - RS',
      logoText: 'MOURA ESTÉTICA',
      themeJson: JSON.stringify(mouraTheme),
      blocksJson: JSON.stringify(mouraBlocks),
      active: true
    }
  });

  await seedLinkEventsIfEmpty(
    prisma,
    mouraLinkPage,
    mouraTenant.id,
    [
      { blockId: 'moura-btn-wpp-1', blockLabel: 'Agendar no WhatsApp', eventType: 'CLICK' },
      { blockId: 'moura-srv-lavagem', blockLabel: 'Lavagem Premium & Detalhada', eventType: 'CLICK' },
      { blockId: 'moura-srv-polimento', blockLabel: 'Polimento Técnico & Comercial', eventType: 'CLICK' },
      { blockId: 'moura-gallery-slideshow', blockLabel: 'Galeria de Resultados', eventType: 'CLICK' },
      { blockId: 'moura-location-card', blockLabel: 'Junto à Troca Moura', eventType: 'CLICK' }
    ],
    14
  );

  // =========================================================================
  // 2. ABG DESPACHANTE — Parobé/RS (@abg_despachante)
  // =========================================================================
  const abgOwner = await prisma.user.upsert({
    where: { email: 'contato@abgdespachante.com.br' },
    update: { name: 'Equipe ABG Despachante', role: 'USER', passwordHash: defaultPassHash },
    create: {
      name: 'Equipe ABG Despachante',
      email: 'contato@abgdespachante.com.br',
      role: 'USER',
      passwordHash: defaultPassHash
    }
  });

  const abgSettings = {
    ai: {
      attendantName: 'ABG Despachante',
      tone: 'ágil, claro e confiável',
      botIdentity: 'atendente da ABG Despachante em Parobé - RS',
      greeting: 'Olá! Bem-vindo à ABG Despachante. Como podemos agilizar sua documentação hoje?'
    },
    company: {
      about: 'Documentação sem burocracia, soluções com eficiência. Recursos de multa, transferência, comunicação de venda, suspensão/cassação de CNH, procurações e vistorias veiculares em Parobé - RS.',
      address: 'Avenida Taquara, 381 - Centro, Parobé - RS',
      phone: '51992269771'
    }
  };

  const abgTenant = await prisma.tenant.upsert({
    where: { slug: 'abg-despachante' },
    update: {
      name: 'ABG Despachante',
      segment: 'Despachante Veicular & Documentação de Trânsito',
      businessType: 'SERVICE',
      enabledModules: JSON.stringify(['crm', 'documents', 'web_links']),
      settings: JSON.stringify(abgSettings),
      active: true
    },
    create: {
      slug: 'abg-despachante',
      name: 'ABG Despachante',
      segment: 'Despachante Veicular & Documentação de Trânsito',
      businessType: 'SERVICE',
      enabledModules: JSON.stringify(['crm', 'documents', 'web_links']),
      settings: JSON.stringify(abgSettings),
      active: true
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: abgOwner.id, tenantId: abgTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: abgOwner.id, tenantId: abgTenant.id, role: 'OWNER' }
  });
  if (superAdmin) {
    await prisma.tenantMember.upsert({
      where: { userId_tenantId: { userId: superAdmin.id, tenantId: abgTenant.id } },
      update: { role: 'OWNER' },
      create: { userId: superAdmin.id, tenantId: abgTenant.id, role: 'OWNER' }
    });
  }

  const abgTheme = {
    mode: 'light',
    bg: '#F7F7F5',
    surface: '#FFFFFF',
    surfaceAlt: '#EFEFEA',
    border: 'rgba(17, 24, 39, 0.10)',
    text: '#111827',
    muted: '#52525B',
    accent: '#EA580C',
    accentFg: '#FFFFFF',
    couponGradient: 'linear-gradient(135deg, #111827 0%, #9A3412 56%, #EA580C 100%)',
    couponBottomGradient:
      'linear-gradient(180deg, rgba(17, 24, 39, 0.74) 0%, rgba(17, 24, 39, 0.46) 100%)',
    couponText: '#FFFFFF',
    heroOverlay:
      'linear-gradient(180deg, rgba(17,24,39,0.56) 0%, rgba(17,24,39,0.14) 40%, rgba(17,24,39,0.88) 100%)',
    footerStyle: 'split_logo_terms',
    typography: {
      navbarBrand: 'oswald',
      heroTitle: 'sora',
      couponDisplay: 'oswald',
      cardTitle: 'plus_jakarta_sans',
      buttonLabel: 'plus_jakarta_sans',
      body: 'plus_jakarta_sans'
    },
    navbar: {
      enabled: true,
      style: 'glass_pill',
      glassBg: 'rgba(17, 24, 39, 0.84)',
      brandLabel: 'ABG DESPACHANTE',
      ctaLabel: 'Falar Agora',
      ctaBg: '#EA580C',
      ctaFg: '#FFFFFF',
      ctaUrl: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Vim%20pelo%20Instagram%20e%20preciso%20de%20ajuda%20com%20documenta%C3%A7%C3%A3o.'
    }
  };

  const abgBlocks = [
    {
      id: 'hero-abg',
      type: 'hero_carousel',
      layout: 'full_bleed',
      showStatusBadge: true,
      logoText: 'ABG DESPACHANTE',
      statusBadge: 'Credenciado Detran-RS',
      statusTone: 'live',
      slides: [
        {
          id: 'abg-slide-1',
          headline: 'Documentação sem burocracia.',
          pillPrefix: 'PAROBÉ - RS',
          pillLabel: 'Atendimento sem fechar ao meio-dia',
          imageUrl: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          ctaUrl: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Quero%20atendimento%20com%20a%20ABG%20Despachante.'
        },
        {
          id: 'abg-slide-2',
          headline: 'Levou multas? Defenda sua CNH.',
          pillPrefix: 'ANÁLISE GRATUITA',
          pillLabel: 'Falar com especialista',
          imageUrl: 'https://images.unsplash.com/photo-1449965408869-eaa3f722e40d?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          ctaUrl: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Quero%20uma%20an%C3%A1lise%20gratuita%20de%20multa%20ou%20CNH.'
        }
      ]
    },
    {
      id: 'abg-analise-card',
      type: 'image_card_button',
      aspectRatio: '16/10',
      label: 'Análise Gratuita de Multas & CNH',
      sublabel: 'Evite pontos e suspensões com equipe especializada',
      badge: 'Análise gratuita',
      ctaLabel: 'Contestar',
      icon: 'shield',
      imageUrl: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=900&q=80',
      imagePosX: 50,
      imagePosY: 50,
      imageZoom: 1,
      url: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Gostaria%20de%20uma%20an%C3%A1lise%20gratuita%20da%20minha%20multa%20ou%20processo%20de%20CNH.'
    },
    {
      id: 'abg-services-accordion',
      type: 'auto_accordion_buttons',
      sectionTitle: 'Serviços de despachante veicular',
      intervalMs: 4800,
      aspectRatio: '16/10',
      items: [
        {
          id: 'abg-srv-multas',
          label: 'Recursos de Multas',
          sublabel: 'Defesa prévia e recursos em todas as instâncias',
          badge: 'Procurado',
          ctaLabel: 'Consultar',
          icon: 'shield',
          imageUrl: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 45,
          imageZoom: 1,
          url: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Quero%20informações%20sobre%20Recurso%20de%20Multa.'
        },
        {
          id: 'abg-srv-transf',
          label: 'Transferência de Propriedade',
          sublabel: 'Compra e venda sem sair de casa',
          ctaLabel: 'Iniciar',
          icon: 'file',
          imageUrl: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551996240826?text=Ol%C3%A1!%20Preciso%20fazer%20Transfer%C3%AAncia%20de%20Propriedade.'
        },
        {
          id: 'abg-srv-vistorias',
          label: 'Vistorias Veiculares',
          sublabel: 'Atendimento ágil em nossa estrutura no Centro',
          badge: 'Sem fila',
          ctaLabel: 'Agendar',
          icon: 'car',
          imageUrl: 'https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 55,
          imageZoom: 1,
          url: 'https://wa.me/5551996240826?text=Ol%C3%A1!%20Quero%20agendar%20uma%20Vistoria%20Veicular.'
        },
        {
          id: 'abg-srv-cnh',
          label: 'Suspensão / Cassação CNH & Lei Seca',
          sublabel: 'Acompanhamento completo do processo',
          ctaLabel: 'Falar agora',
          icon: 'shield',
          imageUrl: 'https://images.unsplash.com/photo-1449965408869-eaa3f722e40d?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Preciso%20de%20ajuda%20com%20processo%20de%20CNH%20%2F%20Lei%20Seca.'
        },
        {
          id: 'abg-srv-contratos',
          label: 'Comunicação de Venda & Procurações',
          sublabel: 'Contratos e regularizações com rapidez',
          ctaLabel: 'Solicitar',
          icon: 'file',
          imageUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=900&q=80',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1,
          url: 'https://wa.me/5551996240826?text=Ol%C3%A1!%20Preciso%20de%20Comunica%C3%A7%C3%A3o%20de%20Venda%20ou%20Procura%C3%A7%C3%A3o.'
        }
      ]
    },
    {
      id: 'abg-structure-slideshow',
      type: 'slideshow_card_button',
      aspectRatio: '16/10',
      intervalMs: 3600,
      order: 'random',
      label: 'Vistorias & Guia de Atendimento',
      sublabel: 'Rapidez e responsabilidade em Parobé - RS',
      badge: 'Detran-RS',
      icon: 'images',
      url: 'https://wa.me/5551996240826?text=Ol%C3%A1!%20Quero%20saber%20quais%20documentos%20levar%20para%20o%20atendimento.',
      images: [
        {
          id: 'abg-gal-1',
          imageUrl: 'https://images.unsplash.com/photo-1560472355-536de3962603?auto=format&fit=crop&w=900&q=80',
          caption: 'Consultas veiculares',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        },
        {
          id: 'abg-gal-2',
          imageUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=900&q=80',
          caption: 'Contratos e procurações',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        },
        {
          id: 'abg-gal-3',
          imageUrl: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80',
          caption: 'Vistorias em Parobé',
          imagePosX: 50,
          imagePosY: 50,
          imageZoom: 1
        }
      ]
    },
    {
      id: 'abg-links',
      type: 'action_links',
      iconStyle: 'boxed',
      items: [
        {
          id: 'abg-btn-wpp-1',
          label: 'WhatsApp — Dúvidas e Recursos',
          sublabel: '(51) 99226-9771 · Análise gratuita',
          icon: 'whatsapp',
          accent: true,
          url: 'https://wa.me/5551992269771?text=Ol%C3%A1!%20Tenho%20uma%20d%C3%BAvida%20sobre%20recursos%20e%20documenta%C3%A7%C3%A3o.'
        },
        {
          id: 'abg-btn-wpp-2',
          label: 'WhatsApp — Atendimento e Vistorias',
          sublabel: '(51) 99624-0826 · Transferências e contratos',
          icon: 'phone',
          accent: false,
          url: 'https://wa.me/5551996240826?text=Ol%C3%A1!%20Gostaria%20de%20agendar%20vistoria%20ou%20transfer%C3%AAncia.'
        },
        {
          id: 'abg-btn-maps',
          label: 'Como chegar — Centro de Parobé',
          sublabel: 'Av. Taquara, 381 · Parobé - RS',
          address: 'Avenida Taquara, 381, Centro, Parobé - RS',
          actionType: 'map_picker',
          icon: 'map',
          url: 'https://maps.google.com/?q=Avenida+Taquara+381+Parobe+RS'
        }
      ]
    },
    {
      id: 'abg-hours',
      type: 'hours_accordion',
      title: 'Horários de funcionamento',
      rows: [
        { day: 'Segunda a Sexta', hours: '08:30 às 17:30' },
        { day: 'Meio-dia', hours: 'Sem fechar ao meio-dia' },
        { day: 'Endereço', hours: 'Av. Taquara, 381 · Centro' }
      ]
    },
    {
      id: 'abg-socials',
      type: 'social_circles',
      items: [
        {
          id: 'abg-soc-ig',
          label: 'Instagram',
          icon: 'instagram',
          url: 'https://www.instagram.com/abg_despachante/'
        },
        {
          id: 'abg-soc-wpp',
          label: 'WhatsApp',
          icon: 'whatsapp',
          url: 'https://wa.me/5551992269771'
        }
      ]
    }
  ];

  const abgLinkPage = await prisma.linkHubPage.upsert({
    where: { tenantId: abgTenant.id },
    update: {
      slug: 'abg-despachante',
      title: 'ABG Despachante',
      subtitle: 'Documentação sem burocracia · Parobé - RS',
      logoText: 'ABG DESPACHANTE',
      themeJson: JSON.stringify(abgTheme),
      blocksJson: JSON.stringify(abgBlocks),
      active: true
    },
    create: {
      tenantId: abgTenant.id,
      slug: 'abg-despachante',
      title: 'ABG Despachante',
      subtitle: 'Documentação sem burocracia · Parobé - RS',
      logoText: 'ABG DESPACHANTE',
      themeJson: JSON.stringify(abgTheme),
      blocksJson: JSON.stringify(abgBlocks),
      active: true
    }
  });

  await seedLinkEventsIfEmpty(
    prisma,
    abgLinkPage,
    abgTenant.id,
    [
      { blockId: 'abg-btn-wpp-1', blockLabel: 'WhatsApp — Dúvidas e Recursos', eventType: 'CLICK' },
      { blockId: 'abg-analise-card', blockLabel: 'Análise Gratuita de Multas & CNH', eventType: 'CLICK' },
      { blockId: 'abg-srv-multas', blockLabel: 'Recursos de Multas', eventType: 'CLICK' },
      { blockId: 'abg-srv-transf', blockLabel: 'Transferência de Propriedade', eventType: 'CLICK' },
      { blockId: 'abg-srv-vistorias', blockLabel: 'Vistorias Veiculares', eventType: 'CLICK' }
    ],
    12
  );

  return { mouraTenant, mouraLinkPage, abgTenant, abgLinkPage };
}

module.exports = { seedNewLinkHubClients };

if (require.main === module) {
  const prisma = new PrismaClient();
  seedNewLinkHubClients(prisma)
    .then((res) => {
      console.log('✅ Páginas criadas/atualizadas com sucesso:');
      console.log(`   - /${res.mouraLinkPage.slug}/links (${res.mouraTenant.name})`);
      console.log(`   - /${res.abgLinkPage.slug}/links (${res.abgTenant.name})`);
    })
    .catch((err) => {
      console.error('Erro ao criar páginas LinkHub:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
