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

  // Migração idempotente: ativa módulo de Agenda Inteligente nas empresas piloto para teste (incluindo Desentupidora Guri)
  try {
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
        settings = JSON.parse(t.settings || '{}');
      } catch {
        settings = {};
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

      if (changed) {
        await prisma.tenant.update({
          where: { id: t.id },
          data: {
            enabledModules: JSON.stringify(mods),
            settings: JSON.stringify(settings)
          }
        });
      }
    }

    // Semeia exemplos iniciais na Desentupidora Guri se agenda estiver vazia (facilita teste imediato)
    const guri = await prisma.tenant.findUnique({ where: { slug: 'desentupidora-guri' } });
    if (guri) {
      const existingAppts = await prisma.appointment.count({ where: { tenantId: guri.id } });
      if (existingAppts === 0) {
        const now = new Date();
        const tomorrow10 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0, 0);
        const tomorrow15 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 15, 0, 0);
        await prisma.appointment.createMany({
          data: [
            {
              tenantId: guri.id,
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
              tenantId: guri.id,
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

      // Garante contato operador autorizado com !agenda na Desentupidora Guri para teste
      const existingStaff = await prisma.whatsAppContact.findFirst({
        where: { tenantId: guri.id, canUseAgendaCommand: true }
      });
      if (!existingStaff) {
        await prisma.whatsAppContact.upsert({
          where: { tenantId_phone: { tenantId: guri.id, phone: '5551999000111' } },
          update: { canUseAgendaCommand: true, contactRole: 'STAFF' },
          create: {
            tenantId: guri.id,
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
      // Garante clientes piloto cadastrados na Desentupidora Guri
      const existingClientsCount = await prisma.client.count({ where: { tenantId: guri.id } });
      if (existingClientsCount === 0) {
        await prisma.client.createMany({
          data: [
            {
              tenantId: guri.id,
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
              tenantId: guri.id,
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
  } catch (err) {
    logger.warn({ err: err.message }, 'Aviso ao inicializar migração da agenda piloto');
  }
}

module.exports = { ensureDatabaseReady };
