const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

async function main() {
  console.log('Iniciando seed completo da plataforma SaaS Neoxy.ai (Multi-Tenant + Feature Flags)...');

  const defaultPassHash = await bcrypt.hash('neo123', 10);

  // =========================================================================
  // 0. USUÁRIOS GLOBAIS E EMPRESARIAIS
  // =========================================================================
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@neoxy.ai' },
    update: { name: 'Murilo Wilbert (Super Admin)', role: 'SUPER_ADMIN', passwordHash: defaultPassHash },
    create: { name: 'Murilo Wilbert (Super Admin)', email: 'admin@neoxy.ai', role: 'SUPER_ADMIN', passwordHash: defaultPassHash }
  });

  const ferragensOwner = await prisma.user.upsert({
    where: { email: 'contato@ferragensmarlene.com.br' },
    update: { name: 'Gestor Ferragens Marlene', role: 'USER', passwordHash: defaultPassHash },
    create: { name: 'Gestor Ferragens Marlene', email: 'contato@ferragensmarlene.com.br', role: 'USER', passwordHash: defaultPassHash }
  });

  const petshopOwner = await prisma.user.upsert({
    where: { email: 'contato@petshopamigofiel.com.br' },
    update: { name: 'Gestor Pet Shop Amigo Fiel', role: 'USER', passwordHash: defaultPassHash },
    create: { name: 'Gestor Pet Shop Amigo Fiel', email: 'contato@petshopamigofiel.com.br', role: 'USER', passwordHash: defaultPassHash }
  });

  const officeOwner = await prisma.user.upsert({
    where: { email: 'contato@primecontabil.com.br' },
    update: { name: 'Dr. Ricardo — Prime Contábil', role: 'USER', passwordHash: defaultPassHash },
    create: { name: 'Dr. Ricardo — Prime Contábil', email: 'contato@primecontabil.com.br', role: 'USER', passwordHash: defaultPassHash }
  });

  // =========================================================================
  // 1. TENANT VAREJO: Ferragens Demo (Piloto Espelho Ferragem Marlene)
  // =========================================================================
  const ferragensSettings = {
    persona: {
      attendantName: 'Vendedor Balcão',
      tone: 'humano, prestativo, vendedor experiente de balcão, ágil e atencioso',
      botIdentity: 'atendente virtual que nunca se declara IA',
      forbiddenWords: ['sistema', 'robô', 'planilha', 'banco de dados', 'inteligência artificial'],
      allowedDiscounts: false,
      discountHandoffMessage: 'Sobre condições de desconto à vista, vou pedir para um dos nossos atendentes verificar as opções para você, só um segundo!'
    },
    storeInfo: {
      about: 'Loja tradicional focada em materiais hidráulicos, elétricos, ferramentas, tintas e reformas.',
      address: 'Rua Osvaldo Cruz, 417, Centro, Igrejinha - RS',
      deliveryPolicy: 'Infelizmente não possuímos tele-entrega no momento. O cliente precisa retirar no balcão da loja física.'
    },
    rules: {
      deliveryPolicy: 'Retirada exclusiva no balcão da loja física.',
      paymentMethods: 'PIX, Dinheiro, Cartão de Débito e Crédito em até 6x.',
      discountPolicy: 'Descontos apenas mediante avaliação presencial ou do gerente no balcão.'
    },
    businessHours: {
      timezone: 'America/Sao_Paulo',
      schedule: {
        '1': [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '19:00' }],
        '2': [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '19:00' }],
        '3': [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '19:00' }],
        '4': [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '19:00' }],
        '5': [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '19:00' }],
        '6': [{ start: '08:00', end: '12:00' }, { start: '14:00', end: '17:30' }],
        '0': [] // Domingo fechado
      },
      exceptions: [
        { date: '2026-12-25', type: 'closed', reason: 'Feriado de Natal' },
        { date: '2026-01-01', type: 'closed', reason: 'Confraternização Universal' }
      ]
    },
    catalogSource: {
      type: 'database',
      hasPhotos: true
    },
    features: {
      automaticHandoffHours: 6,
      visionEnabled: true
    }
  };

  const ferragensTenant = await prisma.tenant.upsert({
    where: { slug: 'ferragens-demo' },
    update: {
      name: 'Ferragens Marlene (Piloto)',
      segment: 'construcao_e_ferragem',
      businessType: 'RETAIL',
      enabledModules: JSON.stringify(['stock', 'crm']),
      active: true,
      settings: JSON.stringify(ferragensSettings)
    },
    create: {
      slug: 'ferragens-demo',
      name: 'Ferragens Marlene (Piloto)',
      segment: 'construcao_e_ferragem',
      businessType: 'RETAIL',
      enabledModules: JSON.stringify(['stock', 'crm']),
      active: true,
      settings: JSON.stringify(ferragensSettings)
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: ferragensOwner.id, tenantId: ferragensTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: ferragensOwner.id, tenantId: ferragensTenant.id, role: 'OWNER' }
  });

  await prisma.tenantWhatsAppSession.upsert({
    where: { instanceName: 'ferragens_instance_01' },
    update: { tenantId: ferragensTenant.id },
    create: {
      tenantId: ferragensTenant.id,
      instanceName: 'ferragens_instance_01',
      status: 'DISCONNECTED',
      phoneNumber: null
    }
  });
  await prisma.tenantWhatsAppSession.updateMany({
    where: { instanceName: 'ferragens_instance_01', phoneNumber: '5551999999999' },
    data: { status: 'DISCONNECTED', phoneNumber: null }
  });

  // Popula itens de amostra no banco para visualização imediata no painel da Ferragens
  await prisma.catalogItem.deleteMany({ where: { tenantId: ferragensTenant.id } });
  await prisma.catalogItem.createMany({
    data: [
      {
        tenantId: ferragensTenant.id,
        code: '7891234001',
        name: 'Ducha Elétrica Lorenzetti Advanced Multitemperaturas 220V 7500W',
        price: 159.90,
        stockQty: 14,
        category: 'Hidráulica e Chuveiros',
        brand: 'Lorenzetti'
      },
      {
        tenantId: ferragensTenant.id,
        code: '7891234002',
        name: 'Parafusadeira e Furadeira de Impacto Bosch GSB 18V-50 Bateria',
        price: 789.00,
        stockQty: 5,
        category: 'Ferramentas Elétricas',
        brand: 'Bosch'
      },
      {
        tenantId: ferragensTenant.id,
        code: '7891234003',
        name: 'Tinta Acrílica Fosca Suvinil Toque de Seda Branco Neve 18L',
        price: 429.90,
        stockQty: 9,
        category: 'Pintura e Tintas',
        brand: 'Suvinil'
      },
      {
        tenantId: ferragensTenant.id,
        code: '7891234004',
        name: 'Fechadura Digital Intelbras FR 101 Sobrepor com Senha',
        price: 399.00,
        stockQty: 7,
        category: 'Ferragens e Segurança',
        brand: 'Intelbras'
      },
      {
        tenantId: ferragensTenant.id,
        code: '7891234005',
        name: 'Massa Corrida PVA Coral Interior Balde 25kg',
        price: 84.50,
        stockQty: 22,
        category: 'Pintura e Tintas',
        brand: 'Coral'
      }
    ]
  });

  await prisma.missedDemand.upsert({
    where: { tenantId_productName: { tenantId: ferragensTenant.id, productName: 'Serra Mármore Makita 110V' } },
    update: {
      searchCount: 7,
      occurrences: JSON.stringify([
        {
          customerPhone: '5551991112233',
          customerName: 'Carlos Pedreiro',
          messageSnippet: 'Vocês têm Serra Mármore Makita 110V pronta entrega? Preciso para amanhã cedo na obra.',
          requestedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString()
        },
        {
          customerPhone: '5551994445566',
          customerName: 'Construtora Horizonte',
          messageSnippet: 'Qual o valor da Serra Mármore Makita 110V ou Bosch para 3 unidades?',
          requestedAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString()
        }
      ])
    },
    create: {
      tenantId: ferragensTenant.id,
      productName: 'Serra Mármore Makita 110V',
      searchCount: 7,
      occurrences: JSON.stringify([
        {
          customerPhone: '5551991112233',
          customerName: 'Carlos Pedreiro',
          messageSnippet: 'Vocês têm Serra Mármore Makita 110V pronta entrega? Preciso para amanhã cedo na obra.',
          requestedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString()
        },
        {
          customerPhone: '5551994445566',
          customerName: 'Construtora Horizonte',
          messageSnippet: 'Qual o valor da Serra Mármore Makita 110V ou Bosch para 3 unidades?',
          requestedAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString()
        }
      ])
    }
  });

  await prisma.missedDemand.upsert({
    where: { tenantId_productName: { tenantId: ferragensTenant.id, productName: 'Cimento Queimado Cinza Urbano 5kg' } },
    update: {
      searchCount: 4,
      occurrences: JSON.stringify([
        {
          customerPhone: '5551997778899',
          customerName: 'Juliana Arquiteta',
          messageSnippet: 'Boa tarde! Vocês trabalham com Cimento Queimado pronto cor Cinza Urbano lata 5kg?',
          requestedAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString()
        }
      ])
    },
    create: {
      tenantId: ferragensTenant.id,
      productName: 'Cimento Queimado Cinza Urbano 5kg',
      searchCount: 4,
      occurrences: JSON.stringify([
        {
          customerPhone: '5551997778899',
          customerName: 'Juliana Arquiteta',
          messageSnippet: 'Boa tarde! Vocês trabalham com Cimento Queimado pronto cor Cinza Urbano lata 5kg?',
          requestedAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString()
        }
      ])
    }
  });

  // =========================================================================
  // 2. TENANT SERVIÇOS & HÍBRIDO: Pet Shop Amigo Fiel
  // =========================================================================
  const petshopSettings = {
    persona: {
      attendantName: 'Carol (Consultora Pet)',
      tone: 'afetuoso com animais, alegre, consultor especializado em saúde, estética e nutrição pet',
      botIdentity: 'atendente carinhoso do Pet Shop Amigo Fiel',
      forbiddenWords: ['robô', 'sistema'],
      allowedDiscounts: true,
      discountHandoffMessage: 'Temos 5% de desconto no PIX para rações super premium!'
    },
    storeInfo: {
      about: 'Pet shop completo com clínica veterinária, banho & tosa humanizado, rações super premium e farmácia pet.',
      address: 'Av. Brasil, 1200, Centro',
      deliveryPolicy: 'Entregamos em até 2 horas na cidade! Tele-entrega gratuita acima de R$100 e Táxi Dog disponível.'
    },
    rules: {
      deliveryPolicy: 'Tele-entrega grátis acima de R$100. Táxi Dog sob agendamento.',
      paymentMethods: 'PIX (5% off), Cartão de Crédito em até 3x sem juros.',
      discountPolicy: '5% de desconto automático no PIX.'
    },
    businessHours: {
      timezone: 'America/Sao_Paulo',
      schedule: {
        '1': [{ start: '08:30', end: '19:00' }],
        '2': [{ start: '08:30', end: '19:00' }],
        '3': [{ start: '08:30', end: '19:00' }],
        '4': [{ start: '08:30', end: '19:00' }],
        '5': [{ start: '08:30', end: '19:00' }],
        '6': [{ start: '08:30', end: '18:00' }],
        '0': [{ start: '09:00', end: '13:00' }]
      },
      exceptions: []
    },
    catalogSource: {
      type: 'database'
    },
    features: {
      automaticHandoffHours: 4
    }
  };

  const petshopTenant = await prisma.tenant.upsert({
    where: { slug: 'petshop-demo' },
    update: {
      name: 'Pet Shop Amigo Fiel',
      segment: 'petshop_e_clinica',
      businessType: 'SERVICES',
      enabledModules: JSON.stringify(['stock', 'services', 'appointments', 'crm']),
      active: true,
      settings: JSON.stringify(petshopSettings)
    },
    create: {
      slug: 'petshop-demo',
      name: 'Pet Shop Amigo Fiel',
      segment: 'petshop_e_clinica',
      businessType: 'SERVICES',
      enabledModules: JSON.stringify(['stock', 'services', 'appointments', 'crm']),
      active: true,
      settings: JSON.stringify(petshopSettings)
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: petshopOwner.id, tenantId: petshopTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: petshopOwner.id, tenantId: petshopTenant.id, role: 'OWNER' }
  });

  await prisma.catalogItem.deleteMany({ where: { tenantId: petshopTenant.id } });
  await prisma.catalogItem.createMany({
    data: [
      {
        tenantId: petshopTenant.id,
        code: 'PET-001',
        name: 'Ração Premier Cães Adultos Frango 15kg',
        price: 249.90,
        stockQty: 20,
        category: 'Rações',
        brand: 'Premier'
      },
      {
        tenantId: petshopTenant.id,
        code: 'PET-002',
        name: 'Antipulgas e Carrapatos Simparic 10 a 20kg',
        price: 119.50,
        stockQty: 15,
        category: 'Medicamentos',
        brand: 'Zoetis'
      },
      {
        tenantId: petshopTenant.id,
        code: 'PET-003',
        name: 'Shampoo Hipoalergênico Pet Clean 500ml',
        price: 34.90,
        stockQty: 30,
        category: 'Higiene',
        brand: 'Pet Clean'
      }
    ]
  });

  await prisma.professional.deleteMany({ where: { tenantId: petshopTenant.id } });
  const profCamila = await prisma.professional.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Dra. Camila Rocha',
      role: 'Médica Veterinária (CRMV-RS 14890)',
      specialty: 'Clínica Geral & Dermatologia',
      commissionPct: 35.0,
      phone: '5551997711223',
      active: true
    }
  });
  const profLucas = await prisma.professional.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Lucas Martins',
      role: 'Esteticista & Tosador Sênior',
      specialty: 'Tosa na Tesoura & Desembolo Técnico',
      commissionPct: 25.0,
      phone: '5551996622334',
      active: true
    }
  });
  const profBox = await prisma.professional.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Bianca Oliveira (Box 01)',
      role: 'Banhista & Terapia Capilar Pet',
      specialty: 'Banhos Medicinais e Ozonioterapia',
      commissionPct: 20.0,
      phone: '5551995533445',
      active: true
    }
  });

  await prisma.serviceItem.deleteMany({ where: { tenantId: petshopTenant.id } });
  const srvBanho = await prisma.serviceItem.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Banho & Tosa Higiênica',
      description: 'Banho morno com produtos hipoalergênicos, secagem, corte de unhas e limpeza de ouvidos. Obrigatório apresentar carteira de vacinação atualizada (V8/V10 e Antirrábica) no check-in.',
      durationMinutes: 60,
      price: 75.00,
      category: 'Estética & Banho',
      returnCycleDays: 15,
      variants: JSON.stringify([
        { label: 'Porte P (até 10kg)', durationMinutes: 45, price: 55.00 },
        { label: 'Porte M (10 a 25kg)', durationMinutes: 60, price: 75.00 },
        { label: 'Porte G (acima de 25kg)', durationMinutes: 90, price: 110.00 }
      ])
    }
  });
  const srvConsulta = await prisma.serviceItem.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Consulta Veterinária Clínica Geral',
      description: 'Avaliação clínica completa, ausculta, aferição de temperatura e revisão de carteira vacinal.',
      durationMinutes: 45,
      price: 140.00,
      category: 'Clínica Veterinária',
      returnCycleDays: 30,
      variants: JSON.stringify([
        { label: 'Consulta Clínica Padrão', durationMinutes: 45, price: 140.00 },
        { label: 'Consulta Dermatológica + Raspado', durationMinutes: 60, price: 190.00 }
      ])
    }
  });
  const srvVacina = await prisma.serviceItem.create({
    data: {
      tenantId: petshopTenant.id,
      name: 'Protocolo Vacinal Importado (V10 / Antirrábica)',
      description: 'Aplicação de vacina importada com avaliação prévia de score corporal e registro no cartão.',
      durationMinutes: 30,
      price: 115.00,
      category: 'Imunização & Preventivos',
      returnCycleDays: 21,
      variants: JSON.stringify([
        { label: 'Dose V10 Importada', durationMinutes: 30, price: 115.00 },
        { label: 'Combo V10 + Antirrábica', durationMinutes: 35, price: 185.00 }
      ])
    }
  });

  await prisma.appointment.deleteMany({ where: { tenantId: petshopTenant.id } });
  await prisma.appointment.createMany({
    data: [
      {
        tenantId: petshopTenant.id,
        serviceId: srvBanho.id,
        professionalId: profLucas.id,
        customerName: 'Juliana Mendes (Thor - Golden 32kg)',
        customerPhone: '5551998765432',
        scheduledAt: new Date(Date.now() + 2 * 3600 * 1000),
        status: 'IN_PROGRESS',
        variantLabel: 'Porte G (acima de 25kg)',
        agreedPrice: 110.00,
        agreedDuration: 90,
        checkinChecklist: JSON.stringify([
          'Carteira de vacinação conferida',
          'Pertences entregues (guia/coleira)',
          'Sem ectoparasitas aparentes',
          'Pelagem com nós leves (desembolo autorizado)'
        ]),
        returnDueAt: new Date(Date.now() + 15 * 24 * 3600 * 1000),
        notes: 'Cão dócil, usar shampoo neutro hipoalergênico. Deixou guia azul na recepção.'
      },
      {
        tenantId: petshopTenant.id,
        serviceId: srvBanho.id,
        professionalId: profBox.id,
        customerName: 'Marcos Vinícius (Mel - Shih Tzu 6kg)',
        customerPhone: '5551997654321',
        scheduledAt: new Date(Date.now() - 1 * 3600 * 1000),
        status: 'READY_FOR_PICKUP',
        variantLabel: 'Porte P (até 10kg)',
        agreedPrice: 55.00,
        agreedDuration: 45,
        checkinChecklist: JSON.stringify([
          'Carteira de vacinação conferida',
          'Sem ectoparasitas aparentes',
          'Perfume hipoalergênico autorizado'
        ]),
        returnDueAt: new Date(Date.now() + 15 * 24 * 3600 * 1000),
        notes: 'Finalizado com lacinho verde. Aguardando tutor retirar no Box 01.'
      },
      {
        tenantId: petshopTenant.id,
        serviceId: srvConsulta.id,
        professionalId: profCamila.id,
        customerName: 'Carlos Eduardo (Luna - Poodle 8kg)',
        customerPhone: '5551991234567',
        scheduledAt: new Date(Date.now() + 20 * 3600 * 1000),
        status: 'CONFIRMED',
        variantLabel: 'Consulta Dermatológica + Raspado',
        agreedPrice: 190.00,
        agreedDuration: 60,
        checkinChecklist: JSON.stringify([
          'Carteira de vacinação conferida'
        ]),
        returnDueAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
        notes: 'Prurido nas orelhas há 4 dias. Recomendado jejum leve.'
      },
      {
        tenantId: petshopTenant.id,
        serviceId: srvBanho.id,
        professionalId: profLucas.id,
        customerName: 'Fernanda Lima (Bento - Bulldog Francês 13kg)',
        customerPhone: '5551993344556',
        scheduledAt: new Date(Date.now() - 15 * 24 * 3600 * 1000),
        status: 'COMPLETED',
        variantLabel: 'Porte M (10 a 25kg)',
        agreedPrice: 75.00,
        agreedDuration: 60,
        checkinChecklist: JSON.stringify([
          'Carteira de vacinação conferida',
          'Sem ectoparasitas aparentes'
        ]),
        returnDueAt: new Date(Date.now() - 6 * 3600 * 1000),
        returnNotified: false,
        notes: 'Ciclo quinzenal de banho medicinal vencendo hoje.'
      }
    ]
  });

  // =========================================================================
  // 3. TENANT ESCRITÓRIO: Prime Contabilidade & Consultoria
  // =========================================================================
  const officeSettings = {
    persona: {
      attendantName: 'Beatriz (Secretária Executiva)',
      tone: 'formal na medida certa, executivo, organizado, confiável e muito prestativo',
      botIdentity: 'secretária executiva do escritório Prime Contabilidade',
      forbiddenWords: ['robô', 'sistema', 'chatbot', 'inteligência artificial'],
      allowedDiscounts: false,
      discountHandoffMessage: 'Vou transferir sua solicitação diretamente para o sócio responsável analisar sua proposta de honorários.'
    },
    storeInfo: {
      about: 'Escritório especializado em contabilidade consultiva para empresas, folha de pagamento, fiscal, abertura de empresas e gestão financeira BPO.',
      address: 'Av. Paulista, 1000, Sala 1402 - Centro Empresarial',
      deliveryPolicy: 'Atendimento digital em todo o Brasil ou reuniões presenciais com hora marcada.'
    },
    rules: {
      deliveryPolicy: 'Envio de guias, boletos, DAS e holerites de forma 100% digital e segura.',
      paymentMethods: 'Boleto Bancário registrado, PIX Empresarial e Transferência.',
      discountPolicy: 'Honorários sob contrato personalizado.'
    },
    businessHours: {
      timezone: 'America/Sao_Paulo',
      schedule: {
        '1': [{ start: '08:30', end: '18:00' }],
        '2': [{ start: '08:30', end: '18:00' }],
        '3': [{ start: '08:30', end: '18:00' }],
        '4': [{ start: '08:30', end: '18:00' }],
        '5': [{ start: '08:30', end: '17:30' }],
        '6': [],
        '0': []
      },
      exceptions: []
    },
    catalogSource: {
      type: 'database'
    },
    features: {
      automaticHandoffHours: 8,
      visionEnabled: true
    }
  };

  const officeTenant = await prisma.tenant.upsert({
    where: { slug: 'escritorio-demo' },
    update: {
      name: 'Prime Contabilidade & Consultoria',
      segment: 'escritorio_contabil_juridico',
      businessType: 'OFFICE',
      enabledModules: JSON.stringify(['services', 'appointments', 'documents', 'crm']),
      active: true,
      settings: JSON.stringify(officeSettings)
    },
    create: {
      slug: 'escritorio-demo',
      name: 'Prime Contabilidade & Consultoria',
      segment: 'escritorio_contabil_juridico',
      businessType: 'OFFICE',
      enabledModules: JSON.stringify(['services', 'appointments', 'documents', 'crm']),
      active: true,
      settings: JSON.stringify(officeSettings)
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: officeOwner.id, tenantId: officeTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: officeOwner.id, tenantId: officeTenant.id, role: 'OWNER' }
  });

  await prisma.serviceItem.deleteMany({ where: { tenantId: officeTenant.id } });
  const srvReuniao = await prisma.serviceItem.create({
    data: {
      tenantId: officeTenant.id,
      name: 'Reunião de Planejamento Tributário / Abertura de CNPJ',
      description: 'Sessão estratégica com contador sênior (Presencial ou Google Meet).',
      durationMinutes: 60,
      price: 250.00,
      category: 'Consultoria'
    }
  });

  await prisma.appointment.deleteMany({ where: { tenantId: officeTenant.id } });
  await prisma.appointment.create({
    data: {
      tenantId: officeTenant.id,
      serviceId: srvReuniao.id,
      customerName: 'Roberto Almeida (TechSul Ltda)',
      customerPhone: '5511988887777',
      scheduledAt: new Date(Date.now() + 5 * 3600 * 1000),
      status: 'CONFIRMED',
      notes: 'Análise de migração do Simples Nacional para Lucro Presumido.'
    }
  });

  await prisma.documentSubmission.deleteMany({ where: { tenantId: officeTenant.id } });
  await prisma.documentSubmission.createMany({
    data: [
      {
        tenantId: officeTenant.id,
        title: 'Boleto Fornecedor Energia Elétrica - Matriz',
        docType: 'BOLETO',
        customerName: 'Roberto Almeida (TechSul Ltda)',
        customerPhone: '5511988887777',
        amount: 1485.40,
        dueDate: '2026-11-20',
        status: 'PENDING',
        aiSummary: 'Boleto recebido via WhatsApp. Identificado código de barras CPFL Energia, vencimento 20/11/2026, valor R$ 1.485,40.'
      },
      {
        tenantId: officeTenant.id,
        title: 'Nota Fiscal de Serviço #4092 - Conciliação',
        docType: 'NOTA_FISCAL',
        customerName: 'Mariana Costa (Clínica Vida)',
        customerPhone: '5511977776666',
        amount: 4200.00,
        dueDate: '2026-11-15',
        status: 'REVIEWED',
        aiSummary: 'NFS-e referente a serviços médicos prestados em Outubro. Encaminhado para apuração de ISS e DAS.'
      },
      {
        tenantId: officeTenant.id,
        title: 'Comprovante de Pagamento Guia DAS Outubro',
        docType: 'COMPROVANTE',
        customerName: 'Fernanda Lima (Boutique Flor)',
        customerPhone: '5511966665555',
        amount: 890.15,
        dueDate: '2026-11-10',
        status: 'PAID',
        aiSummary: 'Comprovante PIX Banco Itaú validado automaticamente pela IA. Guia baixada no controle fiscal.'
      }
    ]
  });

  // =========================================================================
  // 5. BANNERS DO CARROSSEL DA TELA DE LOGIN / CADASTRO (GERENCIÁVEL PELO ADMIN)
  // =========================================================================
  await prisma.authSlide.deleteMany({});
  await prisma.authSlide.createMany({
    data: [
      {
        title: 'Landing Pages & Agregador de Links',
        subtitle: 'Páginas sob medida e links na bio com cupons, carrosséis interativos e métricas em tempo real.',
        badge: 'Web · NEO',
        imageUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80',
        sortOrder: 1,
        active: true
      },
      {
        title: 'Agentes de IA 24h em Múltiplos Canais',
        subtitle: 'Atendimento humanizado no WhatsApp, Instagram e e-mail com transbordo imediato para a equipe.',
        badge: 'IA Multicanal',
        imageUrl: 'https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=1200&q=80',
        sortOrder: 2,
        active: true
      },
      {
        title: 'Painel Unificado, Agenda & Operação',
        subtitle: 'Catálogo, clientes, agenda e atendimento em um único painel isolado para cada empresa.',
        badge: 'Plataforma NEO',
        imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
        sortOrder: 3,
        active: true
      }
    ]
  });

  // =========================================================================
  // 6. TENANT DE TESTE: DESENTUPIDORA GURI (SERVIÇOS 24H & HIDROJATEAMENTO)
  // =========================================================================
  const guriOwner = await prisma.user.upsert({
    where: { email: 'contato@desentupidoraguri.com.br' },
    update: { name: 'Desentupidora Guri', role: 'USER', passwordHash: defaultPassHash },
    create: { name: 'Desentupidora Guri', email: 'contato@desentupidoraguri.com.br', role: 'USER', passwordHash: defaultPassHash }
  });

  const guriSettings = {
    persona: {
      attendantName: 'Equipe Desentupidora Guri',
      tone: 'ágil, claro, técnico e prestativo para emergências 24h',
      botIdentity: 'central de atendimento e despacho técnico',
      forbiddenWords: ['sistema', 'robô', 'inteligência artificial']
    },
    businessHours: {
      timezone: 'America/Sao_Paulo',
      schedule: {
        '0': [{ start: '00:00', end: '23:59' }],
        '1': [{ start: '00:00', end: '23:59' }],
        '2': [{ start: '00:00', end: '23:59' }],
        '3': [{ start: '00:00', end: '23:59' }],
        '4': [{ start: '00:00', end: '23:59' }],
        '5': [{ start: '00:00', end: '23:59' }],
        '6': [{ start: '00:00', end: '23:59' }]
      },
      exceptions: []
    },
    rules: {
      deliveryPolicy: 'Atendimento emergencial em até 40 minutos com visita técnica e orçamento sem compromisso.',
      paymentMethods: 'PIX, Cartão de Crédito em até 6x, Débito e Boleto para condomínios/empresas.'
    },
    storeInfo: {
      logoUrl: '/uploads/desentupidora-guri-logo.png',
      pixKeyType: 'CNPJ',
      pixKey: '20.070.556/0001-61',
      pixMerchantName: 'DESENTUPIDORA GURI',
      pixMerchantCity: 'IGREJINHA',
      contactPhones: ['51 99132-5265', '51 98040-7391']
    }
  };

  const guriTenant = await prisma.tenant.upsert({
    where: { slug: 'desentupidora-guri' },
    update: {
      name: 'Desentupidora Guri',
      segment: 'Desentupimento 24h, Hidrojateamento & Caça-Vazamentos',
      businessType: 'SERVICES',
      enabledModules: JSON.stringify(['services', 'sales', 'appointments', 'documents', 'crm', 'web_links']),
      settings: JSON.stringify(guriSettings),
      active: true
    },
    create: {
      slug: 'desentupidora-guri',
      name: 'Desentupidora Guri',
      segment: 'Desentupimento 24h, Hidrojateamento & Caça-Vazamentos',
      businessType: 'SERVICES',
      enabledModules: JSON.stringify(['services', 'sales', 'appointments', 'documents', 'crm', 'web_links']),
      settings: JSON.stringify(guriSettings),
      active: true
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: guriOwner.id, tenantId: guriTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: guriOwner.id, tenantId: guriTenant.id, role: 'OWNER' }
  });
  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: superAdmin.id, tenantId: guriTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: superAdmin.id, tenantId: guriTenant.id, role: 'OWNER' }
  });

  await prisma.appointment.deleteMany({ where: { tenantId: guriTenant.id } });
  await prisma.serviceItem.deleteMany({ where: { tenantId: guriTenant.id } });
  await prisma.professional.deleteMany({ where: { tenantId: guriTenant.id } });

  const guriTech1 = await prisma.professional.create({
    data: {
      tenantId: guriTenant.id,
      name: 'Equipe Móvel 01 (Carlos Guri)',
      role: 'Técnico Hidráulico Sênior',
      specialty: 'Desentupimento Roto-Rooter & Caça-Vazamento',
      commissionPct: 30,
      phone: '5551991001100'
    }
  });
  const guriTech2 = await prisma.professional.create({
    data: {
      tenantId: guriTenant.id,
      name: 'Caminhão Hidrojato 02',
      role: 'Unidade Pesada',
      specialty: 'Hidrojateamento Alta Pressão & Limpa Fossa',
      commissionPct: 25,
      phone: '5551991002200'
    }
  });

  const guriSrv1 = await prisma.serviceItem.create({
    data: {
      tenantId: guriTenant.id,
      sku: 'GURI-DES-01',
      name: 'Desentupimento de Pia, Ralo ou Vaso Sanitário',
      unit: 'serviço',
      brand: 'Máquina K-500 / Roto-Rooter',
      description: 'Desobstrução limpa sem quebrar piso ou azulejo, com garantia de 90 dias.',
      durationMinutes: 45,
      price: 180.00,
      category: 'Desentupimento Residencial',
      imageUrl: 'https://images.unsplash.com/photo-1585704032915-c3400ca199e7?auto=format&fit=crop&w=600&q=80',
      returnCycleDays: 180,
      variants: JSON.stringify([
        { label: 'Residencial Simples (até 5m)', durationMinutes: 40, price: 180 },
        { label: 'Tubulação Longa (5 a 15m)', durationMinutes: 70, price: 290 },
        { label: 'Comercial / Condomínio', durationMinutes: 90, price: 420 }
      ])
    }
  });

  const guriSrv2 = await prisma.serviceItem.create({
    data: {
      tenantId: guriTenant.id,
      sku: 'GURI-HIDRO-02',
      name: 'Hidrojateamento de Alta Pressão & Caixa de Gordura',
      unit: 'serviço',
      brand: 'Caminhão Combinado Alta Pressão',
      description: 'Remoção completa de gordura solidificada e raízes em redes de esgoto e pluviais.',
      durationMinutes: 90,
      price: 450.00,
      category: 'Hidrojateamento & Limpeza',
      imageUrl: 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=600&q=80',
      returnCycleDays: 90,
      variants: JSON.stringify([
        { label: 'Caixa de Gordura Residencial', durationMinutes: 60, price: 320 },
        { label: 'Rede Pluvial / Condomínio', durationMinutes: 120, price: 680 }
      ])
    }
  });

  await prisma.serviceItem.createMany({
    data: [
      { tenantId: guriTenant.id, sku: 'GURI-ORC-01', name: 'Limpeza de fossa', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-02', name: 'Limpeza de filtro', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-03', name: 'Limpeza de sumidouro', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-04', name: 'Limpeza de caixa de gordura', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-05', name: 'Limpeza de caixa de passagem', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 45, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-06', name: 'Limpeza de caixa de inspeção', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 45, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-07', name: 'Limpeza de caixa pluvial', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-08', name: 'Limpeza de caixa fluvial', unit: 'serviço', category: 'Limpeza & Sucção', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-09', name: 'Desentupimento de mictório', unit: 'serviço', category: 'Desentupimento', durationMinutes: 45, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-10', name: 'Hidrojateamento de canos', unit: 'serviço', category: 'Hidrojateamento', durationMinutes: 90, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-11', name: 'Hidrojateamento de superfície', unit: 'serviço', category: 'Hidrojateamento', durationMinutes: 90, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-12', name: 'Desentupimento de canos', unit: 'serviço', category: 'Desentupimento', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-13', name: 'Desentupimento de ralo', unit: 'serviço', category: 'Desentupimento', durationMinutes: 45, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-14', name: 'Desentupimento de vaso sanitário', unit: 'serviço', category: 'Desentupimento', durationMinutes: 45, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-15', name: 'Desentupimento de calha', unit: 'serviço', category: 'Desentupimento', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-16', name: 'Desentupimento de canos de fossa', unit: 'serviço', category: 'Desentupimento', durationMinutes: 60, price: 0, active: true },
      { tenantId: guriTenant.id, sku: 'GURI-ORC-17', name: 'Desentupimento em geral', unit: 'serviço', category: 'Desentupimento', durationMinutes: 60, price: 0, active: true }
    ]
  });

  await prisma.appointment.create({
    data: {
      tenantId: guriTenant.id,
      serviceId: guriSrv1.id,
      professionalId: guriTech1.id,
      customerName: 'Condomínio Residencial Bela Vista',
      customerPhone: '5551988223344',
      scheduledAt: new Date(Date.now() + 2 * 3600 * 1000),
      status: 'CONFIRMED',
      variantLabel: 'Comercial / Condomínio',
      agreedPrice: 420,
      agreedDuration: 90,
      checkinChecklist: JSON.stringify(['Acesso à caixa de inspeção liberado', 'Orçamento aprovado pelo síndico']),
      notes: 'Prumada da cozinha bloco B com escoamento lento.'
    }
  });

  await prisma.appointment.create({
    data: {
      tenantId: guriTenant.id,
      serviceId: guriSrv2.id,
      professionalId: guriTech2.id,
      customerName: 'Restaurante Sabor do Sul',
      customerPhone: '5551988556677',
      scheduledAt: new Date(Date.now() - 92 * 24 * 3600 * 1000),
      status: 'COMPLETED',
      variantLabel: 'Caixa de Gordura Residencial',
      agreedPrice: 320,
      agreedDuration: 60,
      returnDueAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
      returnNotified: false,
      notes: 'Limpeza preventiva trimestral de caixa de gordura.'
    }
  });

  // =========================================================================
  // 7. SEED DE ANALYTICS, CONTATOS (FILTRO IA), PROMOÇÕES & RESPOSTAS RÁPIDAS
  // =========================================================================
  const now = new Date();
  const makeDate = (daysAgo, hour, minute = 15) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, minute, 0, 0);
    return d;
  };

  // Contatos & Filtro IA (Ferragens Marlene)
  const ferragensContacts = [
    {
      phone: '5551991112233',
      name: 'Carlos Pedreiro',
      pushName: 'Carlos Obras & Reformas',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=120&q=80',
      tags: ['VIP', 'Obra'],
      aiBlocked: false,
      notes: 'Cliente recorrente de materiais hidráulicos.'
    },
    {
      phone: '5551992223344',
      name: 'Fornecedor Suvinil Sul',
      pushName: 'Representante Suvinil RS',
      avatarUrl: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=120&q=80',
      tags: ['Fornecedor'],
      aiBlocked: true,
      notes: 'Bloqueado para IA — negociação direta com gerência.'
    },
    {
      phone: '5551993334455',
      name: 'Marlene (Pessoal / Família)',
      pushName: 'Marlene',
      avatarUrl: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80',
      tags: ['Família'],
      aiBlocked: true,
      notes: 'Número pessoal da diretoria.'
    },
    {
      phone: '5551994445566',
      name: 'Construtora Horizonte',
      pushName: 'Compras Horizonte',
      avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=120&q=80',
      tags: ['Orçamento', 'Lead Quente'],
      aiBlocked: false,
      notes: 'Pediu cotação de tintas e fechaduras.'
    }
  ];

  for (const c of ferragensContacts) {
    await prisma.whatsAppContact.upsert({
      where: { tenantId_phone: { tenantId: ferragensTenant.id, phone: c.phone } },
      update: {
        name: c.name,
        pushName: c.pushName,
        avatarUrl: c.avatarUrl,
        tags: JSON.stringify(c.tags),
        aiBlocked: c.aiBlocked,
        notes: c.notes,
        lastMessageAt: now
      },
      create: {
        tenantId: ferragensTenant.id,
        phone: c.phone,
        name: c.name,
        pushName: c.pushName,
        avatarUrl: c.avatarUrl,
        tags: JSON.stringify(c.tags),
        aiBlocked: c.aiBlocked,
        notes: c.notes,
        source: 'whatsapp',
        lastMessageAt: now
      }
    });
  }

  // Demandas procuradas (Em Catálogo) para Ferragens Marlene & Desentupidora Guri
  const ferragensDemands = [
    { itemType: 'PRODUCT', itemName: 'Ducha Elétrica Lorenzetti Advanced 220V', searchCount: 19 },
    { itemType: 'PRODUCT', itemName: 'Tinta Acrílica Fosca Suvinil 18L', searchCount: 14 },
    { itemType: 'PRODUCT', itemName: 'Parafusadeira Bosch GSB 18V-50', searchCount: 11 },
    { itemType: 'PRODUCT', itemName: 'Fechadura Digital Intelbras FR 101', searchCount: 8 }
  ];
  for (const d of ferragensDemands) {
    await prisma.demandTracker.upsert({
      where: {
        tenantId_itemType_itemName: {
          tenantId: ferragensTenant.id,
          itemType: d.itemType,
          itemName: d.itemName
        }
      },
      update: { searchCount: d.searchCount },
      create: { tenantId: ferragensTenant.id, ...d }
    });
  }

  const guriDemands = [
    { itemType: 'SERVICE', itemName: 'Desentupimento de Pia e Ralo', searchCount: 24 },
    { itemType: 'SERVICE', itemName: 'Hidrojateamento & Caixa de Gordura', searchCount: 16 }
  ];
  for (const d of guriDemands) {
    await prisma.demandTracker.upsert({
      where: {
        tenantId_itemType_itemName: {
          tenantId: guriTenant.id,
          itemType: d.itemType,
          itemName: d.itemName
        }
      },
      update: { searchCount: d.searchCount },
      create: { tenantId: guriTenant.id, ...d }
    });
  }

  await prisma.missedDemand.upsert({
    where: { tenantId_productName: { tenantId: guriTenant.id, productName: 'Caça-Vazamento com Geofone' } },
    update: { searchCount: 9 },
    create: { tenantId: guriTenant.id, productName: 'Caça-Vazamento com Geofone', searchCount: 9 }
  });

  // Promoções de exemplo na Ferragens Marlene
  const existingPromoCount = await prisma.promotion.count({ where: { tenantId: ferragensTenant.id } });
  if (existingPromoCount === 0) {
    const duchaItem = await prisma.catalogItem.findFirst({
      where: { tenantId: ferragensTenant.id, code: '7891234001' }
    });
    await prisma.promotion.create({
      data: {
        tenantId: ferragensTenant.id,
        name: 'Semana da Pintura — 12% OFF',
        description: 'Desconto automático em toda linha de tintas e massa corrida.',
        discountType: 'PERCENT',
        discountValue: 12,
        scope: 'CATEGORY',
        targetCategory: 'Pintura e Tintas',
        active: true
      }
    });
    if (duchaItem) {
      await prisma.promotion.create({
        data: {
          tenantId: ferragensTenant.id,
          name: 'Oferta Relâmpago Ducha Lorenzetti',
          description: 'Preço promocional fixo no balcão e WhatsApp.',
          discountType: 'FIXED_PRICE',
          discountValue: 139.9,
          scope: 'PRODUCTS',
          targetItemIds: JSON.stringify([duchaItem.id]),
          active: true
        }
      });
    }
  }

  // Respostas Rápidas & Gatilhos Automáticos (Ferragens + Guri)
  const defaultQuickReplies = [
    {
      tenantId: ferragensTenant.id,
      shortcut: '/endereco',
      title: 'Endereço e Retirada',
      content: 'Olá {{cliente}}! Estamos na {{endereco}}. Retirada direto no balcão sem filas.',
      category: 'ATENDIMENTO',
      triggerKeywords: 'onde fica, qual o endereco, localizacao, endereco da loja',
      autoTrigger: true,
      triggerHandoff: false
    },
    {
      tenantId: ferragensTenant.id,
      shortcut: '/pix',
      title: 'Pagamento PIX',
      content: 'Aceitamos PIX, dinheiro e cartões em até 6x na {{empresa}}. Quer que eu separe seu pedido?',
      category: 'FINANCEIRO',
      triggerKeywords: 'chave pix, aceita pix, forma de pagamento',
      autoTrigger: false,
      triggerHandoff: false
    },
    {
      tenantId: guriTenant.id,
      shortcut: '/emergencia',
      title: 'Plantão Emergência 24h',
      content: 'Olá {{cliente}}! Nosso plantão 24h da {{empresa}} já recebeu seu chamado. Me envie seu bairro e o ponto entupido para passarmos o orçamento imediato.',
      category: 'ATENDIMENTO',
      triggerKeywords: 'urgente, emergencia, alagando, transbordando',
      autoTrigger: true,
      triggerHandoff: true
    }
  ];

  for (const qr of defaultQuickReplies) {
    await prisma.quickReply.upsert({
      where: { tenantId_shortcut: { tenantId: qr.tenantId, shortcut: qr.shortcut } },
      update: qr,
      create: qr
    });
  }

  // Histórico de mensagens nos últimos 7 dias + hoje para alimentar gráficos reais do Resumo
  const ferragensMsgCount = await prisma.chatMessage.count({ where: { tenantId: ferragensTenant.id } });
  if (ferragensMsgCount < 10) {
    const sampleSessions = [
      { phone: '5551991112233', name: 'Carlos Pedreiro', state: 'IDLE', daysAgo: 0, hour: 9, human: false },
      { phone: '5551994445566', name: 'Construtora Horizonte', state: 'HUMAN_HANDOFF', daysAgo: 0, hour: 10, human: true },
      { phone: '5551995556677', name: 'Ana Paula Reforma', state: 'IDLE', daysAgo: 0, hour: 11, human: false },
      { phone: '5551996667788', name: 'Marcos Eletricista', state: 'IDLE', daysAgo: 1, hour: 14, human: false },
      { phone: '5551997778899', name: 'Juliana Arquiteta', state: 'HUMAN_HANDOFF', daysAgo: 2, hour: 16, human: true },
      { phone: '5551998889900', name: 'Pedro Pinturas', state: 'IDLE', daysAgo: 3, hour: 10, human: false },
      { phone: '5551990001122', name: 'Lucas Serralheria', state: 'IDLE', daysAgo: 4, hour: 15, human: false }
    ];

    for (const s of sampleSessions) {
      const ts = makeDate(s.daysAgo, Math.min(s.hour, now.getHours()), 10);
      await prisma.chatSession.upsert({
        where: { tenantId_customerPhone: { tenantId: ferragensTenant.id, customerPhone: s.phone } },
        update: { customerName: s.name, state: s.state, lastInteraction: ts },
        create: {
          tenantId: ferragensTenant.id,
          customerPhone: s.phone,
          customerName: s.name,
          state: s.state,
          pausedUntil: s.human ? new Date(Date.now() + 3 * 3600 * 1000) : null,
          lastInteraction: ts
        }
      });

      await prisma.chatMessage.createMany({
        data: [
          {
            tenantId: ferragensTenant.id,
            customerPhone: s.phone,
            role: 'user',
            content: 'Olá, vocês têm ducha elétrica Lorenzetti 220V ou tinta Suvinil?',
            createdAt: ts
          },
          {
            tenantId: ferragensTenant.id,
            customerPhone: s.phone,
            role: 'model',
            content: 'Olá! Temos sim a Ducha Elétrica Lorenzetti 220V e a Tinta Suvinil 18L em oferta hoje!',
            metadata: JSON.stringify({ isHandoff: s.human }),
            createdAt: new Date(ts.getTime() + 60000)
          },
          ...(s.human
            ? [
                {
                  tenantId: ferragensTenant.id,
                  customerPhone: s.phone,
                  role: 'human_agent',
                  content: 'Olá! Aqui é o gerente, já preparei o orçamento fechado para sua obra.',
                  createdAt: new Date(ts.getTime() + 180000)
                }
              ]
            : [])
        ]
      });
    }
  }

  // =========================================================================
  // 5. TENANT HAMBURGUERIA ARTESANAL: Brasa & Malte Burger (Showcase Web -> Links)
  // =========================================================================
  const brasaOwner = await prisma.user.upsert({
    where: { email: 'contato@brasaemalte.com.br' },
    update: { name: 'Rafael Brasa', role: 'USER', passwordHash: defaultPassHash },
    create: {
      name: 'Rafael Brasa',
      email: 'contato@brasaemalte.com.br',
      passwordHash: defaultPassHash,
      role: 'USER'
    }
  });

  const brasaSettings = {
    persona: {
      attendantName: 'Gui (Brasa & Malte)',
      tone: 'descontraído, acolhedor, apetitoso e ágil para pedidos no WhatsApp',
      botIdentity: 'atendente da hamburgueria artesanal Brasa & Malte Burger',
      forbiddenWords: ['robô', 'sistema'],
      allowedDiscounts: true,
      discountHandoffMessage: 'Use o cupom BRASA15 no primeiro pedido pelo WhatsApp e ganhe 15% OFF!'
    },
    storeInfo: {
      about: 'Hamburgueria artesanal na brasa com blend Angus diário, pão brioche selado na manteiga e entrega própria.',
      address: 'Rua Padre Chagas, 310 — Moinhos de Vento, Porto Alegre/RS',
      phone: '5551981112233',
      deliveryFee: 'Taxa fixa R$ 7,90 · Retirada sem fila no balcão',
      paymentMethods: 'Pix (5% OFF), Cartões de Crédito/Débito e Vale-Refeição'
    },
    businessHours: {
      timezone: 'America/Sao_Paulo',
      schedule: {
        monday: { open: false, start: '18:00', end: '23:30' },
        tuesday: { open: true, start: '18:00', end: '23:30' },
        wednesday: { open: true, start: '18:00', end: '23:30' },
        thursday: { open: true, start: '18:00', end: '23:30' },
        friday: { open: true, start: '18:00', end: '00:30' },
        saturday: { open: true, start: '18:00', end: '00:30' },
        sunday: { open: true, start: '18:00', end: '23:00' }
      }
    }
  };

  const brasaTenant = await prisma.tenant.upsert({
    where: { slug: 'brasa-burger' },
    update: {
      name: 'Brasa & Malte Burger',
      segment: 'Hamburgueria Artesanal & Delivery',
      businessType: 'RETAIL',
      enabledModules: JSON.stringify(['stock', 'crm', 'web_links']),
      settings: JSON.stringify(brasaSettings),
      active: true
    },
    create: {
      slug: 'brasa-burger',
      name: 'Brasa & Malte Burger',
      segment: 'Hamburgueria Artesanal & Delivery',
      businessType: 'RETAIL',
      enabledModules: JSON.stringify(['stock', 'crm', 'web_links']),
      settings: JSON.stringify(brasaSettings),
      active: true
    }
  });

  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: brasaOwner.id, tenantId: brasaTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: brasaOwner.id, tenantId: brasaTenant.id, role: 'OWNER' }
  });
  await prisma.tenantMember.upsert({
    where: { userId_tenantId: { userId: superAdmin.id, tenantId: brasaTenant.id } },
    update: { role: 'OWNER' },
    create: { userId: superAdmin.id, tenantId: brasaTenant.id, role: 'OWNER' }
  });

  await prisma.catalogItem.deleteMany({ where: { tenantId: brasaTenant.id } });
  await prisma.catalogItem.createMany({
    data: [
      {
        tenantId: brasaTenant.id,
        code: 'BRASA-01',
        name: 'Smash Duplo Brasa 180g',
        description: 'Dois smash blends Angus 90g, cheddar inglês derretido, cebola caramelizada e maionese defumada no brioche.',
        unit: 'un',
        price: 36.9,
        stockQty: 48,
        category: 'Burgers na Brasa',
        brand: 'Brasa & Malte',
        imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
        hasPhoto: true
      },
      {
        tenantId: brasaTenant.id,
        code: 'BRASA-02',
        name: 'Costela 12h Defumada',
        description: 'Costela bovina desfiada por 12h no pit smoker, queijo prato maçaricado e barbecue artesanal de café.',
        unit: 'un',
        price: 44.9,
        stockQty: 32,
        category: 'Especiais da Casa',
        brand: 'Brasa & Malte',
        imageUrl: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=80',
        hasPhoto: true
      },
      {
        tenantId: brasaTenant.id,
        code: 'BRASA-03',
        name: 'Combo Casal Sextou',
        description: '2 Smash Duplos + 2 Batatas Rústicas com páprica + 2 Refrigerantes lata.',
        unit: 'kit',
        price: 84.9,
        stockQty: 25,
        category: 'Combos',
        brand: 'Brasa & Malte',
        imageUrl: 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=900&q=80',
        hasPhoto: true
      },
      {
        tenantId: brasaTenant.id,
        code: 'BRASA-04',
        name: 'Fritas Trufadas com Bacon',
        description: 'Batata palito crocante, azeite trufado, parmesão ralado na hora e farofa de bacon artesanal.',
        unit: 'un',
        price: 24.9,
        stockQty: 60,
        category: 'Acompanhamentos',
        brand: 'Brasa & Malte',
        imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=80',
        hasPhoto: true
      }
    ]
  });

  // =========================================================================
  // 6. PÁGINAS DO AGREGADOR DE LINKS (WEB -> LINKS) + ANALYTICS 30 DIAS
  // =========================================================================
  const brasaBlocks = [
    {
      id: 'hero-brasa',
      type: 'hero_carousel',
      layout: 'full_bleed',
      showStatusBadge: false,
      logoText: 'BRASA & MALTE',
      statusBadge: 'Aberto · 30–40 min',
      statusTone: 'live',
      slides: [
        {
          id: 'slide-smash',
          headline: 'Crosta perfeita na brasa.',
          pillPrefix: 'NA TELA',
          pillLabel: 'Smash Duplo Brasa',
          imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
          ctaUrl: 'https://wa.me/5551981112233?text=Oi!%20Quero%20pedir%20o%20Smash%20Duplo%20Brasa'
        },
        {
          id: 'slide-costela',
          headline: '12 horas de defumação real.',
          pillPrefix: 'NA TELA',
          pillLabel: 'Costela Defumada',
          imageUrl: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=80',
          ctaUrl: 'https://wa.me/5551981112233?text=Oi!%20Quero%20pedir%20o%20Burger%20Costela%2012h'
        },
        {
          id: 'slide-combo',
          headline: 'Combo Casal com fritas quentinhas.',
          pillPrefix: 'OFERTA',
          pillLabel: 'Combo Casal Sextou',
          imageUrl: 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=900&q=80',
          ctaUrl: 'https://wa.me/5551981112233?text=Oi!%20Quero%20pedir%20o%20Combo%20Casal%20Sextou'
        }
      ]
    },
    {
      id: 'coupon-brasa',
      type: 'coupon_ticket',
      variant: 'ticket_split',
      eyebrow: '1º PEDIDO NO WHATSAPP',
      brandTag: 'BRASA & MALTE',
      discountText: '15% OFF',
      subtitle: 'Válido para pedidos acima de R$ 55',
      code: 'BRASA15',
      ctaLabel: 'COPIAR',
      ctaUrl: 'https://wa.me/5551981112233?text=Oi!%20Quero%20usar%20o%20cupom%20BRASA15%20no%20meu%20pedido',
      perks: [
        { icon: 'truck', label: 'Entrega própria' },
        { icon: 'bag', label: 'Retirada sem fila' },
        { icon: 'sparkles', label: '+5% OFF no Pix' }
      ]
    },
    {
      id: 'offers-brasa',
      type: 'offers_carousel',
      sectionTitle: 'Ofertas na chapa hoje:',
      items: [
        {
          id: 'offer-smash-pix',
          brandName: 'Brasa Delivery',
          badgeValue: '-15%',
          title: '15% OFF no Smash Duplo Angus 180g pedindo no WhatsApp!',
          footerText: '47 pedidos hoje.',
          imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Oi!%20Quero%20a%20oferta%20do%20Smash%20Duplo%20com%2015%25%20OFF'
        },
        {
          id: 'offer-cheddar-trufado',
          brandName: 'Lançamento',
          badgeValue: 'R$ 42',
          title: 'Cheddar Trufado & Bacon Crocante no pão brioche',
          footerText: '32 pedidos hoje.',
          imageUrl: 'https://images.unsplash.com/photo-1553979459-d2229ba7433b?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Oi!%20Quero%20o%20lan%C3%A7amento%20Cheddar%20Trufado'
        },
        {
          id: 'offer-combo-casal',
          brandName: 'Combo da Casa',
          badgeValue: 'R$ 84',
          title: 'Combo Casal: 2 Burgers + Fritas Trufadas + 2 Bebidas',
          footerText: '19 combos hoje.',
          imageUrl: 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Oi!%20Quero%20pedir%20o%20Combo%20Casal'
        },
        {
          id: 'offer-shake-ovo',
          brandName: 'Sobremesa',
          badgeValue: 'R$ 22',
          title: 'Milkshake Artesanal de Ovomaltine 400ml bem cremoso',
          footerText: '25 pedidos hoje.',
          imageUrl: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Oi!%20Quero%20o%20Milkshake%20de%20Ovomaltine'
        }
      ]
    },
    {
      id: 'bento-brasa',
      type: 'bento_grid',
      layout: 'carousel_spring',
      sectionTitle: 'Mais pedidos da casa',
      items: [
        {
          id: 'item-smash',
          title: 'Smash Duplo',
          subtitle: 'R$ 36,90',
          badge: 'Top 1',
          imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Quero%20pedir%20Smash%20Duplo'
        },
        {
          id: 'item-costela',
          title: 'Costela 12h',
          subtitle: 'R$ 44,90',
          badge: 'Chef',
          imageUrl: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Quero%20pedir%20Costela%2012h'
        },
        {
          id: 'item-combo',
          title: 'Combo Casal',
          subtitle: 'R$ 84,90',
          badge: 'Oferta',
          imageUrl: 'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Quero%20pedir%20o%20Combo%20Casal'
        },
        {
          id: 'item-fritas',
          title: 'Fritas Trufadas',
          subtitle: 'R$ 24,90',
          imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Quero%20Fritas%20Trufadas'
        },
        {
          id: 'item-shake',
          title: 'Shake Ovomaltine',
          subtitle: 'R$ 22,90',
          imageUrl: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=600&q=80',
          url: 'https://wa.me/5551981112233?text=Quero%20Milkshake%20de%20Ovomaltine'
        }
      ]
    },
    {
      id: 'links-brasa',
      type: 'action_links',
      iconStyle: 'bare',
      items: [
        {
          id: 'btn-cardapio-pedido',
          label: 'Fazer pedido',
          sublabel: 'Cardápio digital · Entrega própria e retirada',
          icon: 'menu',
          accent: true,
          url: 'https://wa.me/5551981112233?text=Oi!%20Quero%20ver%20o%20card%C3%A1pio%20e%20fazer%20um%20pedido'
        },
        {
          id: 'btn-wpp-pedido',
          label: 'Falar no WhatsApp',
          sublabel: 'Dúvidas, encomendas ou eventos',
          icon: 'whatsapp',
          accent: false,
          url: 'https://wa.me/5551981112233?text=Oi!%20Tenho%20uma%20d%C3%BAvida%20sobre%20a%20Brasa%20%26%20Malte'
        },
        {
          id: 'btn-maps-brasa',
          label: 'Como chegar — Moinhos de Vento',
          sublabel: 'Rua Padre Chagas, 310 · Porto Alegre/RS',
          address: 'Rua Padre Chagas, 310, Moinhos de Vento, Porto Alegre - RS',
          actionType: 'map_picker',
          icon: 'map',
          url: 'https://maps.google.com/?q=Rua+Padre+Chagas+310+Porto+Alegre'
        }
      ]
    },
    {
      id: 'hours-brasa',
      type: 'hours_accordion',
      title: 'Horários de funcionamento',
      rows: [
        { day: 'Terça a Quinta', hours: '18:00 às 23:30' },
        { day: 'Sexta e Sábado', hours: '18:00 às 00:30' },
        { day: 'Domingo', hours: '18:00 às 23:00' },
        { day: 'Segunda', hours: 'Fechado' }
      ]
    },
    {
      id: 'socials-brasa',
      type: 'social_circles',
      items: [
        {
          id: 'social-ig-brasa',
          label: 'Instagram',
          icon: 'instagram',
          url: 'https://instagram.com/brasaemalteburger'
        },
        {
          id: 'social-fb-brasa',
          label: 'Facebook',
          icon: 'facebook',
          url: 'https://facebook.com/brasaemalteburger'
        },
        {
          id: 'social-tt-brasa',
          label: 'TikTok',
          icon: 'tiktok',
          url: 'https://tiktok.com/@brasaemalteburger'
        },
        {
          id: 'social-x-brasa',
          label: 'X',
          icon: 'x',
          url: 'https://x.com/brasaemalteburger'
        }
      ]
    }
  ];

  const brasaTheme = {
    mode: 'dark',
    bg: '#0E0C0B',
    surface: '#191513',
    surfaceAlt: '#241E1B',
    border: 'rgba(255, 255, 255, 0.10)',
    text: '#FAF8F5',
    muted: '#B5ABA2',
    accent: '#F97316',
    accentFg: '#0B0908',
    couponGradient: 'linear-gradient(135deg, #431407 0%, #C2410C 48%, #F97316 100%)',
    couponBottomGradient: 'linear-gradient(180deg, rgba(12, 6, 3, 0.62) 0%, rgba(12, 6, 3, 0.34) 100%)',
    couponText: '#FFFFFF',
    footerStyle: 'split_logo_terms',
    typography: {
      navbarBrand: 'space_grotesk',
      heroTitle: 'bricolage_grotesque',
      couponDisplay: 'oswald',
      cardTitle: 'space_grotesk',
      buttonLabel: 'dm_sans',
      body: 'dm_sans'
    },
    navbar: {
      enabled: true,
      style: 'glass_pill',
      brandLabel: 'BRASA & MALTE',
      ctaLabel: 'Pedir Agora',
      ctaUrl: 'https://wa.me/5551981112233?text=Oi!%20Quero%20fazer%20um%20pedido%20agora'
    }
  };

  const brasaLinkPage = await prisma.linkHubPage.upsert({
    where: { tenantId: brasaTenant.id },
    update: {
      slug: 'brasa-burger',
      title: 'Brasa & Malte Burger',
      subtitle: 'Hamburgueria Artesanal na Brasa · Porto Alegre',
      logoText: 'BRASA & MALTE',
      themeJson: JSON.stringify(brasaTheme),
      blocksJson: JSON.stringify(brasaBlocks),
      active: true
    },
    create: {
      tenantId: brasaTenant.id,
      slug: 'brasa-burger',
      title: 'Brasa & Malte Burger',
      subtitle: 'Hamburgueria Artesanal na Brasa · Porto Alegre',
      logoText: 'BRASA & MALTE',
      themeJson: JSON.stringify(brasaTheme),
      blocksJson: JSON.stringify(brasaBlocks),
      active: true
    }
  });

  const guriBlocks = [
    {
      id: 'hero-guri',
      type: 'hero_carousel',
      layout: 'full_bleed',
      showStatusBadge: false,
      logoText: 'DESENTUPIDORA GURI',
      statusBadge: 'Atendimento RS',
      statusTone: 'live',
      slides: [
        {
          id: 'guri-slide-1',
          headline: 'Desentupimento & Hidrojateamento.',
          pillPrefix: 'SOLUÇÕES AMBIENTAIS',
          pillLabel: 'Orçamento no WhatsApp',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/caminhao-predios.jpg',
          ctaUrl: 'https://wa.me/5551991325265?text=Ol%C3%A1!%20Vim%20pelo%20Instagram%20e%20preciso%20de%20um%20or%C3%A7amento.'
        },
        {
          id: 'guri-slide-2',
          headline: 'Fossa, esgoto, ralos e caixa de gordura.',
          pillPrefix: 'ATENDIMENTO RS',
          pillLabel: 'Vale do Sinos • Paranhana • Serra',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/hidrojateamento-patio.jpg',
          ctaUrl: 'https://wa.me/5551991325265?text=Quero%20or%C3%A7amento%20de%20hidrojateamento%20ou%20limpeza%20de%20fossa'
        },
        {
          id: 'guri-slide-3',
          headline: 'Frota própria com alta pressão e sucção.',
          pillPrefix: 'QUALIDADE GURI',
          pillLabel: 'Chamar Equipe Técnica',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/caminhao-serra-geada.jpg',
          ctaUrl: 'https://wa.me/5551991325265?text=Quero%20agendar%20uma%20visita%20t%C3%A9cnica'
        }
      ]
    },
    {
      id: 'countdown-guri',
      type: 'countdown_banner',
      variant: 'black_yellow',
      eyebrow: 'BLACK FRIDAY GURI',
      badge: 'OFERTA LIMITADA',
      title: 'Começo da Black Friday',
      subtitle: 'Condições exclusivas em desentupimento, hidrojateamento e fossa.',
      ctaLabel: 'Ativar lembrete',
      ctaActiveLabel: 'Lembrete ativado',
      fallbackOffsetSeconds: 457191,
      reminderWhatsappUrl:
        'https://wa.me/5551991325265?text=Ol%C3%A1!%20Quero%20ser%20avisado%20quando%20come%C3%A7ar%20a%20Black%20Friday%20da%20Desentupidora%20Guri!'
    },
    {
      id: 'bento-guri',
      type: 'bento_grid',
      layout: 'carousel_deck',
      sectionTitle: 'Nossos principais serviços',
      items: [
        {
          id: 'guri-pia',
          title: 'Desentupimento',
          subtitle: 'Esgoto, pias e ralos',
          badge: 'Mais pedido',
          ctaLabel: 'Solicitar orçamento',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/desentupimento-ralo.jpg',
          url: 'https://wa.me/5551991325265?text=Preciso%20desentupir%20esgoto%2C%20pia%20ou%20ralo'
        },
        {
          id: 'guri-hidro',
          title: 'Hidrojateamento',
          subtitle: 'Alta pressão em redes',
          badge: 'Frota própria',
          ctaLabel: 'Pedir hidrojato',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/caminhoes-predios.jpg',
          url: 'https://wa.me/5551991325265?text=Preciso%20de%20hidrojateamento'
        },
        {
          id: 'guri-fossa',
          title: 'Limpeza de Fossa',
          subtitle: 'Sucção ambiental certificada',
          badge: 'Soluções Ambientais',
          ctaLabel: 'Agendar sucção',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/succao-fossa-quintal.jpg',
          url: 'https://wa.me/5551991325265?text=Quero%20or%C3%A7amento%20para%20limpeza%20de%20fossa'
        },
        {
          id: 'guri-gordura',
          title: 'Caixa de Gordura',
          subtitle: 'Residencial e comercial',
          badge: 'Preventivo',
          ctaLabel: 'Limpar caixa',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/atendimento-empresa.jpg',
          url: 'https://wa.me/5551991325265?text=Quero%20limpeza%20de%20caixa%20de%20gordura'
        },
        {
          id: 'guri-condominio',
          title: 'Condomínios & Serra',
          subtitle: 'Frota equipada no RS',
          badge: 'Plantão 24h',
          ctaLabel: 'Falar com a equipe',
          imageUrl: 'https://desentupidoraguri.com.br/assets/img/caminhao-geada.jpg',
          url: 'https://wa.me/5551991325265?text=Or%C3%A7amento%20para%20condom%C3%ADnio%20ou%20empresa'
        }
      ]
    },
    {
      id: 'links-guri',
      type: 'action_links',
      iconStyle: 'bare',
      items: [
        {
          id: 'guri-btn-wpp',
          label: 'Solicitar orçamento no WhatsApp',
          sublabel: '(51) 99132-5265 · Resposta rápida',
          icon: 'whatsapp',
          accent: true,
          url: 'https://wa.me/5551991325265?text=Ol%C3%A1!%20Vim%20pelo%20Instagram%20e%20gostaria%20de%20um%20or%C3%A7amento.'
        },
        {
          id: 'guri-btn-tel',
          label: 'Ligar para a Central',
          sublabel: '(51) 99132-5265 · Vale do Sinos, Paranhana e Serra',
          icon: 'phone',
          url: 'tel:+5551991325265'
        },
        {
          id: 'guri-btn-site',
          label: 'Site Oficial — Soluções Ambientais',
          sublabel: 'desentupidoraguri.com.br',
          icon: 'globe',
          url: 'https://desentupidoraguri.com.br'
        },
        {
          id: 'guri-btn-insta',
          label: 'Acompanhe no Instagram',
          sublabel: '@desentupidora.guri',
          icon: 'instagram',
          url: 'https://www.instagram.com/desentupidora.guri/'
        },
        {
          id: 'guri-btn-maps',
          label: 'Onde estamos & Área de cobertura',
          sublabel: 'Vale do Sinos • Paranhana • Serra — RS',
          address: 'Desentupidora Guri, Vale do Sinos, Rio Grande do Sul - RS',
          actionType: 'map_picker',
          icon: 'map',
          url: 'https://maps.google.com/?q=Desentupidora+Guri+RS'
        }
      ]
    },
    {
      id: 'hours-guri',
      type: 'hours_accordion',
      title: 'Cobertura e horários',
      rows: [
        { day: 'Região atendida', hours: 'Vale do Sinos • Paranhana • Serra' },
        { day: 'Plantão & Emergências', hours: 'Atendimento ágil via WhatsApp' },
        { day: 'Central Direta', hours: '(51) 99132-5265' }
      ]
    }
  ];

  const guriTheme = {
    mode: 'light',
    bg: '#F2F6FA',
    surface: '#FFFFFF',
    surfaceAlt: '#E7F0F8',
    border: 'rgba(18, 49, 97, 0.10)',
    text: '#0F2447',
    muted: '#516582',
    accent: '#0B7AC8',
    accentFg: '#FFFFFF',
    heroOverlay:
      'linear-gradient(180deg, rgba(11, 29, 59, 0.50) 0%, rgba(11, 29, 59, 0.12) 38%, rgba(11, 29, 59, 0.88) 100%)',
    couponGradient: 'linear-gradient(135deg, #132F5E 0%, #0B7AC8 58%, #259A5A 100%)',
    couponBottomGradient:
      'linear-gradient(180deg, rgba(10, 26, 54, 0.72) 0%, rgba(12, 34, 68, 0.44) 100%)',
    couponText: '#FFFFFF',
    footerStyle: 'split_logo_terms',
    typography: {
      navbarBrand: 'outfit',
      heroTitle: 'outfit',
      couponDisplay: 'sora',
      cardTitle: 'plus_jakarta_sans',
      buttonLabel: 'plus_jakarta_sans',
      body: 'plus_jakarta_sans'
    },
    navbar: {
      enabled: true,
      style: 'glass_pill',
      glassBg: 'rgba(15, 36, 71, 0.76)',
      brandLabel: 'DESENTUPIDORA GURI',
      ctaLabel: 'Orçamento',
      ctaBg: '#259A5A',
      ctaFg: '#FFFFFF',
      ctaUrl: 'https://wa.me/5551991325265?text=Ol%C3%A1!%20Vim%20pelo%20Instagram%20e%20preciso%20de%20um%20or%C3%A7amento.'
    }
  };

  const guriLinkPage = await prisma.linkHubPage.upsert({
    where: { tenantId: guriTenant.id },
    update: {
      slug: 'desentupidora-guri',
      title: 'Desentupidora Guri | RS',
      subtitle: 'Desentupimento & Hidrojateamento · Soluções Ambientais',
      logoText: 'DESENTUPIDORA GURI',
      avatarUrl: 'https://desentupidoraguri.com.br/assets/img/logo.png',
      themeJson: JSON.stringify(guriTheme),
      blocksJson: JSON.stringify(guriBlocks),
      active: true
    },
    create: {
      tenantId: guriTenant.id,
      slug: 'desentupidora-guri',
      title: 'Desentupidora Guri | RS',
      subtitle: 'Desentupimento & Hidrojateamento · Soluções Ambientais',
      logoText: 'DESENTUPIDORA GURI',
      avatarUrl: 'https://desentupidoraguri.com.br/assets/img/logo.png',
      themeJson: JSON.stringify(guriTheme),
      blocksJson: JSON.stringify(guriBlocks),
      active: true
    }
  });

  // Popula histórico realista de 30 dias em LinkHubEvent se ainda estiver vazio
  async function seedLinkEventsForPage(page, tenantId, clickTargets, baseDailyViews) {
    const existingCount = await prisma.linkHubEvent.count({ where: { pageId: page.id } });
    if (existingCount > 0) return;

    const batch = [];
    const channels = ['instagram', 'instagram', 'instagram', 'whatsapp', 'whatsapp', 'direct', 'google'];
    const devices = ['MOBILE_IOS', 'MOBILE_IOS', 'MOBILE_ANDROID', 'MOBILE_ANDROID', 'MOBILE_ANDROID', 'DESKTOP'];

    for (let dayOffset = 29; dayOffset >= 0; dayOffset--) {
      const viewsToday = baseDailyViews + ((dayOffset * 7) % 11) + (dayOffset % 7 === 0 || dayOffset % 7 === 1 ? 8 : 0);
      for (let v = 0; v < viewsToday; v++) {
        const d = new Date();
        d.setDate(d.getDate() - dayOffset);
        d.setHours(10 + ((v * 3 + dayOffset) % 13), (v * 11) % 59, 0, 0);
        const visitorHash = `v_${page.slug.slice(0, 4)}_${dayOffset}_${v % Math.max(1, Math.floor(viewsToday * 0.78))}`;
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

        // Duração média realista (25s a 85s)
        batch.push({
          pageId: page.id,
          tenantId,
          eventType: 'DURATION',
          visitorHash,
          sourceChannel,
          deviceType,
          durationMs: (24 + ((v * 13 + dayOffset * 5) % 62)) * 1000,
          createdAt: new Date(d.getTime() + 30000)
        });

        // ~58% dos visitantes clicam em algum bloco/link
        if ((v + dayOffset) % 5 !== 0 && (v + dayOffset) % 7 !== 0) {
          const picked = clickTargets[(v * 5 + dayOffset) % clickTargets.length];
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
            createdAt: new Date(d.getTime() + 9000)
          });
        }
      }
    }

    await prisma.linkHubEvent.createMany({ data: batch });
  }

  await seedLinkEventsForPage(
    brasaLinkPage,
    brasaTenant.id,
    [
      { blockId: 'btn-wpp-pedido', blockLabel: 'Fazer pedido pelo WhatsApp', eventType: 'CLICK' },
      { blockId: 'btn-wpp-pedido', blockLabel: 'Fazer pedido pelo WhatsApp', eventType: 'CLICK' },
      { blockId: 'coupon-brasa', blockLabel: 'Cupom 15% OFF (BRASA15)', eventType: 'COUPON_COPY' },
      { blockId: 'coupon-brasa', blockLabel: 'Cupom 15% OFF (BRASA15)', eventType: 'COUPON_COPY' },
      { blockId: 'item-smash', blockLabel: 'Smash Duplo Brasa', eventType: 'CLICK' },
      { blockId: 'featured-brasa', blockLabel: 'Lançamento Cheddar Trufado', eventType: 'CLICK' },
      { blockId: 'item-costela', blockLabel: 'Costela 12h Defumada', eventType: 'CLICK' },
      { blockId: 'slide-combo', blockLabel: 'Hero · Combo Casal Sextou', eventType: 'CLICK' },
      { blockId: 'btn-maps-brasa', blockLabel: 'Como chegar — Moinhos de Vento', eventType: 'CLICK' }
    ],
    18
  );

  await seedLinkEventsForPage(
    guriLinkPage,
    guriTenant.id,
    [
      { blockId: 'guri-btn-wpp', blockLabel: 'Chamar Plantão 24h no WhatsApp', eventType: 'CLICK' },
      { blockId: 'guri-btn-wpp', blockLabel: 'Chamar Plantão 24h no WhatsApp', eventType: 'CLICK' },
      { blockId: 'coupon-guri', blockLabel: 'Cupom Visita Grátis (GURI24H)', eventType: 'COUPON_COPY' },
      { blockId: 'guri-pia', blockLabel: 'Pia, Ralo & Vaso', eventType: 'CLICK' },
      { blockId: 'guri-hidro', blockLabel: 'Hidrojateamento Alta Pressão', eventType: 'CLICK' },
      { blockId: 'guri-btn-tel', blockLabel: 'Ligar para Central 24h', eventType: 'CLICK' },
      { blockId: 'guri-gordura', blockLabel: 'Caixa de Gordura', eventType: 'CLICK' }
    ],
    13
  );

  // Novas páginas LinkHub: Moura Estética Automotiva & ABG Despachante
  const { seedNewLinkHubClients } = require('../scripts/seed_linkhub_clients');
  await seedNewLinkHubClients(prisma, defaultPassHash);

  console.log('✅ Seed completo finalizado com sucesso!');
  console.log('--------------------------------------------------');
  console.log('🔑 Credenciais de Acesso (Senha padrão: neo123):');
  console.log('1. Super Admin (vê todas as lojas e controla Feature Flags): admin@neoxy.ai');
  console.log('2. Comércio/Varejo (Ferragens Marlene): contato@ferragensmarlene.com.br');
  console.log('3. Serviços/Clínica (Pet Shop Amigo Fiel): contato@petshopamigofiel.com.br');
  console.log('4. Escritório/Contas (Prime Contabilidade): contato@primecontabil.com.br');
  console.log('5. Serviços 24h (Desentupidora Guri): contato@desentupidoraguri.com.br');
  console.log('6. Hamburgueria Artesanal (Brasa & Malte Burger): contato@brasaemalte.com.br');
  console.log('--------------------------------------------------');
}

main()
  .catch((e) => {
    console.error('Erro no seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
