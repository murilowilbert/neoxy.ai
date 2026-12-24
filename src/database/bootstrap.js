const { execSync } = require('child_process');
const path = require('path');
const prisma = require('./prisma');
const { logger } = require('../config');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

async function ensureDatabaseReady() {
  try {
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      logger.info('Banco de dados vazio detectado. Executando seed inicial...');
      execSync('node prisma/seed.js', { cwd: PROJECT_ROOT, stdio: 'inherit' });
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Banco local não inicializado. Executando prisma db push e seed...');
    execSync('npx prisma db push --skip-generate', { cwd: PROJECT_ROOT, stdio: 'inherit' });
    const countAfterPush = await prisma.user.count().catch(() => 0);
    if (countAfterPush === 0) {
      execSync('node prisma/seed.js', { cwd: PROJECT_ROOT, stdio: 'inherit' });
    }
    logger.info('Banco de dados SQLite atualizado e pronto!');
  }

  // Migração automática: garante que Ferragens Demo consulte o banco local (e não a planilha legada externa)
  try {
    const ferragens = await prisma.tenant.findUnique({ where: { slug: 'ferragens-demo' } });
    if (ferragens && typeof ferragens.settings === 'string' && ferragens.settings.includes('google_sheets_csv')) {
      const parsed = JSON.parse(ferragens.settings);
      if (parsed?.catalogSource?.type === 'google_sheets_csv') {
        parsed.catalogSource = { type: 'database' };
        await prisma.tenant.update({
          where: { slug: 'ferragens-demo' },
          data: { settings: JSON.stringify(parsed) }
        });
        logger.info('CatalogSource de ferragens-demo migrado automaticamente para banco de dados local.');
      }
    }
  } catch {
    // Silencioso se tenant não existir
  }

  // Garante notificações iniciais da plataforma (Central de Notificações)
  try {
    const notificationService = require('../modules/notifications/notificationService');
    await notificationService.ensureInitialNotifications();
  } catch {
    // Silencioso
  }

  // Migração idempotente (executa apenas UMA vez por tenant com flag _pilotSeeded):
  // Garante que redeploys NUNCA desfaçam toggles do Super Admin nem ressuscitem itens apagados pelo cliente.
  try {
    const tenantService = require('../modules/tenants/tenantService');
    const pilotTenants = await prisma.tenant.findMany();
    for (const t of pilotTenants) {
      let mods = [];
      try {
        mods = JSON.parse(t.enabledModules || '[]');
      } catch {
        mods = [];
      }
      let settings = {};
      try {
        settings = tenantService.sanitizeSettingsObject(JSON.parse(t.settings || '{}'));
      } catch {
        settings = {};
      }

      if (settings._pilotSeeded === true) {
        continue;
      }

      let changed = false;
      if (!mods.includes('appointments')) {
        mods.push('appointments');
        changed = true;
      }
      if (!settings.agendaFeatures) {
        const isTeamOnly = t.slug === 'desentupidora-guri';
        settings.agendaFeatures = {
          manualAgenda: true,
          autoConfirmation: true,
          clientSelfBooking: !isTeamOnly,
          whatsappCommand: true,
          confirmationLeadHours: 24
        };
        changed = true;
      }
      if (t.slug === 'desentupidora-guri' && !settings.whatsappCapabilities) {
        settings.whatsappCapabilities = {
          ...tenantService.WHATSAPP_CAPABILITY_PRESETS.guri_services
        };
        changed = true;
      }

      // Semeia exemplos iniciais na Desentupidora Guri somente na primeira inicialização
      if (t.slug === 'desentupidora-guri') {
        const existingAppts = await prisma.appointment.count({ where: { tenantId: t.id } });
        if (existingAppts === 0) {
          const now = new Date();
          const tomorrow10 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0);
          const tomorrow15 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 15, 0, 0);
          await prisma.appointment.createMany({
            data: [
              {
                tenantId: t.id,
                title: 'Desentupimento de pia cozinha',
                address: 'Rua Bento Gonçalves, 420 - Centro',
                customerName: 'Carlos Eduardo',
                customerPhone: '5551999112233',
                scheduledAt: tomorrow10,
                status: 'CONFIRMED',
                confirmationStatus: 'AWAITING_REPLY',
                confirmationSentAt: new Date(),
                source: 'PANEL',
                agreedPrice: 180,
                agreedDuration: 60,
                checkinChecklist: '[]',
                notes: 'Prédio com estacionamento na frente'
              },
              {
                tenantId: t.id,
                title: 'Hidrojateamento caixa de gordura',
                address: 'Av. Independência, 1180 - Moinhos',
                customerName: 'Restaurante Sabor Sul',
                customerPhone: '5551988445566',
                scheduledAt: tomorrow15,
                status: 'CONFIRMED',
                confirmationStatus: 'CONFIRMED',
                confirmedAt: new Date(),
                confirmationReplyText: 'Sim, confirmado! Pode vir às 15h.',
                source: 'WHATSAPP_CMD',
                agreedPrice: 350,
                agreedDuration: 90,
                checkinChecklist: '[]'
              }
            ]
          });
        }

        // Garante contato operador autorizado com !agenda na Desentupidora Guri
        const existingStaff = await prisma.whatsAppContact.findFirst({
          where: { tenantId: t.id, canUseAgendaCommand: true }
        });
        if (!existingStaff) {
          await prisma.whatsAppContact.upsert({
            where: { tenantId_phone: { tenantId: t.id, phone: '5551999000111' } },
            update: { canUseAgendaCommand: true, contactRole: 'STAFF' },
            create: {
              tenantId: t.id,
              phone: '5551999000111',
              name: 'Equipe Guri (Operador !agenda)',
              aiBlocked: true,
              canUseAgendaCommand: true,
              contactRole: 'STAFF',
              tags: JSON.stringify(['Equipe', '!agenda']),
              source: 'manual'
            }
          });
        }

        const existingClientsCount = await prisma.client.count({ where: { tenantId: t.id } });
        if (existingClientsCount === 0) {
          await prisma.client.createMany({
            data: [
              {
                tenantId: t.id,
                document: '12.345.678/0001-90',
                legalName: 'Restaurante Sabor do Sul Ltda',
                tradeName: 'Restaurante Sabor do Sul',
                representativeName: 'Marcos Almeida',
                address: 'Av. Borges de Medeiros, 840 — Centro, Porto Alegre/RS',
                phone: '5551988556677',
                email: 'contato@sabordosul.com.br',
                notes: 'Manutenção preventiva trimestral de caixa de gordura.'
              },
              {
                tenantId: t.id,
                document: '23.456.789/0001-12',
                legalName: 'Condomínio Residencial Bela Vista',
                tradeName: 'Condomínio Bela Vista',
                representativeName: 'Síndica Cláudia Ribeiro',
                address: 'Rua Silva Só, 410 — Santa Cecília, Porto Alegre/RS',
                phone: '5551988223344',
                email: 'sindico@condominiobelavista.com.br',
                notes: 'Acesso pela portaria de serviço na lateral.'
              }
            ]
          });
        }
      }

      settings._pilotSeeded = true;
      changed = true;

      if (changed) {
        await prisma.tenant.update({
          where: { id: t.id },
          data: {
            enabledModules: JSON.stringify(mods),
            settings: JSON.stringify(settings)
          }
        });
        tenantService.invalidateTenantCache(t.slug);
        tenantService.invalidateTenantCache(t.id);
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Aviso ao inicializar migração da agenda piloto');
  }

  // Migração idempotente única do módulo Vendas (Orçamentos) + Equipamentos iniciais (Desentupidora Guri)
  try {
    const tenantService = require('../modules/tenants/tenantService');
    const allTenants = await prisma.tenant.findMany();
    for (const t of allTenants) {
      let mods = [];
      try {
        mods = JSON.parse(t.enabledModules || '[]');
      } catch {
        mods = [];
      }
      let settings = {};
      try {
        settings = tenantService.sanitizeSettingsObject(JSON.parse(t.settings || '{}'));
      } catch {
        settings = {};
      }

      if (settings._salesModuleBootstrapped === true) {
        continue;
      }

      if (!mods.includes('sales')) {
        mods.push('sales');
      }

      if (t.slug === 'desentupidora-guri') {
        const existingEquipCount = await prisma.equipment.count({ where: { tenantId: t.id } });
        if (existingEquipCount === 0) {
          await prisma.equipment.createMany({
            data: [
              { tenantId: t.id, name: 'Caminhão 1', category: 'Veículo', active: true },
              { tenantId: t.id, name: 'Caminhão 2', category: 'Veículo', active: true },
              { tenantId: t.id, name: 'Caminhão 3', category: 'Veículo', active: true },
              { tenantId: t.id, name: 'Máquina desentupidora', category: 'Maquinário', active: true },
              { tenantId: t.id, name: 'Gás', category: 'Equipamento', active: true }
            ]
          });
        }

        const currentStore = settings.storeInfo && typeof settings.storeInfo === 'object' ? settings.storeInfo : {};
        settings.storeInfo = {
          ...currentStore,
          pixKeyType: currentStore.pixKeyType || 'CNPJ',
          pixKey: currentStore.pixKey || '20.070.556/0001-61',
          pixMerchantName: currentStore.pixMerchantName || 'DESENTUPIDORA GURI',
          pixMerchantCity: currentStore.pixMerchantCity || 'IGREJINHA',
          contactPhones:
            Array.isArray(currentStore.contactPhones) && currentStore.contactPhones.length > 0
              ? currentStore.contactPhones
              : ['51 99132-5265', '51 98040-7391']
        };
      }

      settings._salesModuleBootstrapped = true;

      await prisma.tenant.update({
        where: { id: t.id },
        data: {
          enabledModules: JSON.stringify(mods),
          settings: JSON.stringify(settings)
        }
      });
      tenantService.invalidateTenantCache(t.slug);
      tenantService.invalidateTenantCache(t.id);
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Aviso ao inicializar módulo Vendas e Equipamentos');
  }

  // Migração idempotente: 17 serviços oficiais do Orçamento.pdf + Logo da Desentupidora Guri
  try {
    const fs = require('fs');
    const path = require('path');
    const tenantService = require('../modules/tenants/tenantService');
    const guri = await prisma.tenant.findUnique({ where: { slug: 'desentupidora-guri' } });
    if (guri) {
      let settings = {};
      try {
        settings = tenantService.sanitizeSettingsObject(JSON.parse(guri.settings || '{}'));
      } catch {
        settings = {};
      }

      if (settings._guriBudgetServicesAndLogoV2 !== true) {
        const OFFICIAL_GURI_SERVICES = [
          { name: 'Limpeza de fossa', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Limpeza de filtro', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Limpeza de sumidouro', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Limpeza de caixa de gordura', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Limpeza de caixa de passagem', category: 'Limpeza & Sucção', durationMinutes: 45 },
          { name: 'Limpeza de caixa de inspeção', category: 'Limpeza & Sucção', durationMinutes: 45 },
          { name: 'Limpeza de caixa pluvial', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Limpeza de caixa fluvial', category: 'Limpeza & Sucção', durationMinutes: 60 },
          { name: 'Desentupimento de mictório', category: 'Desentupimento', durationMinutes: 45 },
          { name: 'Hidrojateamento de canos', category: 'Hidrojateamento', durationMinutes: 90 },
          { name: 'Hidrojateamento de superfície', category: 'Hidrojateamento', durationMinutes: 90 },
          { name: 'Desentupimento de canos', category: 'Desentupimento', durationMinutes: 60 },
          { name: 'Desentupimento de ralo', category: 'Desentupimento', durationMinutes: 45 },
          { name: 'Desentupimento de vaso sanitário', category: 'Desentupimento', durationMinutes: 45 },
          { name: 'Desentupimento de calha', category: 'Desentupimento', durationMinutes: 60 },
          { name: 'Desentupimento de canos de fossa', category: 'Desentupimento', durationMinutes: 60 },
          { name: 'Desentupimento em geral', category: 'Desentupimento', durationMinutes: 60 }
        ];

        const existingServices = await prisma.serviceItem.findMany({
          where: { tenantId: guri.id },
          select: { name: true }
        });
        const existingNames = new Set(existingServices.map((s) => String(s.name || '').trim().toLowerCase()));

        const missing = OFFICIAL_GURI_SERVICES.filter((s) => !existingNames.has(s.name.toLowerCase()));
        if (missing.length > 0) {
          await prisma.serviceItem.createMany({
            data: missing.map((s, idx) => ({
              tenantId: guri.id,
              sku: `GURI-ORC-${String(idx + 1).padStart(2, '0')}`,
              name: s.name,
              unit: 'serviço',
              category: s.category,
              durationMinutes: s.durationMinutes,
              price: 0,
              active: true
            }))
          });
        }

        // Garante logo oficial da Desentupidora Guri persistida em MediaAsset + uploads
        const logoSourcePath = path.join(__dirname, '..', 'assets', 'tenants', 'desentupidora-guri', 'logo.png');
        if (fs.existsSync(logoSourcePath)) {
          const logoBuf = fs.readFileSync(logoSourcePath);
          const logoFile = 'desentupidora-guri-logo.png';
          const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
          try {
            if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
            fs.writeFileSync(path.join(uploadsDir, logoFile), logoBuf);
          } catch {
            // fallback via MediaAsset
          }
          await prisma.mediaAsset.upsert({
            where: { filename: logoFile },
            update: { data: logoBuf, sizeBytes: logoBuf.length, mimeType: 'image/png' },
            create: {
              tenantId: guri.id,
              filename: logoFile,
              mimeType: 'image/png',
              sizeBytes: logoBuf.length,
              data: logoBuf
            }
          });
          const currentStore = settings.storeInfo && typeof settings.storeInfo === 'object' ? settings.storeInfo : {};
          if (!currentStore.logoUrl) {
            settings.storeInfo = {
              ...currentStore,
              logoUrl: `/uploads/${logoFile}`
            };
          }
        }

        settings._guriBudgetServicesAndLogoV2 = true;
        if (!settings.aiToolPolicies || typeof settings.aiToolPolicies !== 'object') {
          settings.aiToolPolicies = {
            manage_appointments: 'OFF',
            send_appointment_confirmation: 'OFF',
            create_quote: 'APPROVAL',
            create_sale: 'OFF',
            send_billing: 'APPROVAL',
            query_catalog_prices: 'ON',
            query_availability: 'OFF',
            human_handoff: 'ON'
          };
        }
        await prisma.tenant.update({
          where: { id: guri.id },
          data: { settings: JSON.stringify(settings) }
        });
        tenantService.invalidateTenantCache(guri.slug);
        tenantService.invalidateTenantCache(guri.id);
      } else if (!settings.aiToolPolicies || typeof settings.aiToolPolicies !== 'object') {
        settings.aiToolPolicies = {
          manage_appointments: 'OFF',
          send_appointment_confirmation: 'OFF',
          create_quote: 'APPROVAL',
          create_sale: 'OFF',
          send_billing: 'APPROVAL',
          query_catalog_prices: 'ON',
          query_availability: 'OFF',
          human_handoff: 'ON'
        };
        await prisma.tenant.update({
          where: { id: guri.id },
          data: { settings: JSON.stringify(settings) }
        });
        tenantService.invalidateTenantCache(guri.slug);
        tenantService.invalidateTenantCache(guri.id);
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Aviso ao sincronizar serviços oficiais e logo da Desentupidora Guri');
  }
}

module.exports = { ensureDatabaseReady };
