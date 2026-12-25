/**
 * Teste Automatizado — Checklist de Visibilidade por Aba de Profissionais (availableScopes)
 * Valida:
 *  1. Profissional novo sem availableScopes recebe ['inbox', 'sales', 'agenda'] por padrão
 *  2. Recurso com ['agenda', 'sales'] aparece em agenda/sales e NÃO em inbox
 *  3. Atendente com ['inbox'] aparece em inbox e NÃO em sales/agenda (nem na capacidade/filtro da Agenda)
 *  4. Atualizar nome/cargo sem enviar availableScopes preserva escopos existentes
 *  5. Isolamento Multi-Tenant (Anti-IDOR)
 *  6. Endpoint REST GET /api/tenants/:slug/professionals?scope=...
 */
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('assert');
const http = require('http');
const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const businessModuleService = require('../src/modules/business/businessModuleService');
const agendaService = require('../src/modules/business/agendaService');
const authService = require('../src/modules/auth/authService');

function httpGetJson(baseUrl, urlPath, token) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      `${baseUrl}${urlPath}`,
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch {}
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const runId = Date.now().toString(36);
  let tenantA = null;
  let tenantB = null;
  let userA = null;

  try {
    console.log('\n👥 Iniciando testes de Escopos de Profissionais (availableScopes)...\n');

    tenantA = await prisma.tenant.create({
      data: {
        slug: `scope-a-${runId}`,
        name: 'Empresa Escopo A',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['services', 'appointments', 'sales']),
        settings: '{}'
      }
    });
    tenantB = await prisma.tenant.create({
      data: {
        slug: `scope-b-${runId}`,
        name: 'Empresa Escopo B',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['services', 'appointments', 'sales']),
        settings: '{}'
      }
    });
    userA = await prisma.user.create({
      data: {
        name: 'Dono A',
        email: `scope-owner-${runId}@teste.com`,
        passwordHash: 'hash',
        role: 'USER',
        memberships: { create: { tenantId: tenantA.id, role: 'OWNER' } }
      }
    });
    const tokenA = authService.generateToken(userA);

    // 1. Default sem informar availableScopes
    const pDefault = await businessModuleService.createOrUpdateProfessional(tenantA.id, {
      name: 'Equipe Padrão',
      role: 'Especialista'
    });
    assert.deepStrictEqual(pDefault.availableScopes, ['inbox', 'sales', 'agenda']);
    console.log('✅ [1/6] Profissional novo recebe todos os 3 escopos por padrão');

    // 2. Caminhão apenas em agenda + sales (não aparece em Conversas)
    const pTruck = await businessModuleService.createOrUpdateProfessional(tenantA.id, {
      name: 'Caminhão Hidrojato 02',
      role: 'Unidade Pesada',
      availableScopes: ['agenda', 'sales']
    });
    assert.deepStrictEqual(pTruck.availableScopes, ['agenda', 'sales']);

    // 3. Recepção apenas em inbox (não aparece em Orçamentos nem Agenda)
    const pReception = await businessModuleService.createOrUpdateProfessional(tenantA.id, {
      name: 'Recepção WhatsApp',
      role: 'Atendente',
      availableScopes: ['inbox']
    });
    assert.deepStrictEqual(pReception.availableScopes, ['inbox']);
    console.log('✅ [2/6] Salva availableScopes customizados por profissional');

    // 4. Filtro REST por scope
    const inboxRes = await httpGetJson(baseUrl, `/api/tenants/${tenantA.slug}/professionals?scope=inbox`, tokenA);
    assert.strictEqual(inboxRes.status, 200);
    const inboxNames = inboxRes.json.professionals.map((p) => p.name);
    assert.ok(inboxNames.includes('Equipe Padrão') && inboxNames.includes('Recepção WhatsApp'));
    assert.ok(!inboxNames.includes('Caminhão Hidrojato 02'), 'Caminhão não deve aparecer em Conversas');

    const salesRes = await httpGetJson(baseUrl, `/api/tenants/${tenantA.slug}/professionals?scope=sales`, tokenA);
    const salesNames = salesRes.json.professionals.map((p) => p.name);
    assert.ok(salesNames.includes('Caminhão Hidrojato 02') && salesNames.includes('Equipe Padrão'));
    assert.ok(!salesNames.includes('Recepção WhatsApp'), 'Recepção não deve aparecer em Orçamentos');

    const agendaRes = await httpGetJson(baseUrl, `/api/tenants/${tenantA.slug}/professionals?scope=agenda`, tokenA);
    const agendaNames = agendaRes.json.professionals.map((p) => p.name);
    assert.ok(agendaNames.includes('Caminhão Hidrojato 02') && agendaNames.includes('Equipe Padrão'));
    assert.ok(!agendaNames.includes('Recepção WhatsApp'), 'Recepção não deve aparecer em Agenda');
    console.log('✅ [3/6] Endpoint GET /professionals?scope=inbox|sales|agenda filtra corretamente');

    // 5. Capacidade/lista da Agenda ignora quem não tem escopo 'agenda'
    const parsedA = { ...tenantA, parsedSettings: {}, parsedModules: ['services', 'appointments', 'sales'] };
    const monthSummary = await agendaService.getMonthAvailabilitySummary(parsedA, '2026-12');
    const summaryProfNames = monthSummary.professionals.map((p) => p.name);
    assert.strictEqual(monthSummary.activeProfessionalsCount, 2, 'Apenas 2 profissionais devem contar na Agenda');
    assert.ok(!summaryProfNames.includes('Recepção WhatsApp'), 'Recepção não deve aparecer no filtro da Agenda');
    console.log('✅ [4/6] Motor de disponibilidade/capacidade da Agenda respeita escopo agenda');

    // 6. Atualização sem enviar availableScopes preserva o valor salvo + Anti-IDOR
    const pTruckUpdated = await businessModuleService.createOrUpdateProfessional(tenantA.id, {
      id: pTruck.id,
      name: 'Caminhão Hidrojato 02 Atualizado',
      role: 'Unidade Pesada'
    });
    assert.deepStrictEqual(pTruckUpdated.availableScopes, ['agenda', 'sales']);
    console.log('✅ [5/6] Atualização sem availableScopes preserva escopos existentes');

    let idorBlocked = false;
    try {
      await businessModuleService.createOrUpdateProfessional(tenantB.id, {
        id: pTruck.id,
        name: 'Invadido'
      });
    } catch {
      idorBlocked = true;
    }
    assert.strictEqual(idorBlocked, true, 'Tenant B não pode editar profissional do Tenant A');
    console.log('✅ [6/6] Isolamento Multi-Tenant (Anti-IDOR) validado');

    console.log('\n🎉 Todos os 6 testes de Escopos de Profissionais passaram!\n');
  } finally {
    if (userA) await prisma.user.deleteMany({ where: { id: userA.id } }).catch(() => {});
    if (tenantA) await prisma.tenant.deleteMany({ where: { id: tenantA.id } }).catch(() => {});
    if (tenantB) await prisma.tenant.deleteMany({ where: { id: tenantB.id } }).catch(() => {});
    server.close();
  }
}

run().catch((err) => {
  console.error('❌ Falha nos testes de escopos de profissionais:', err);
  process.exit(1);
});
