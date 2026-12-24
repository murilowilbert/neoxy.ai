/**
 * Suíte Automatizada da ETAPA 1 — Painel Admin (Aba 1: Ferramentas da IA),
 * Triagem Estrita (Desentupidora Guri) e Relatório de Dados na Conversa.
 */
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('assert');
const http = require('http');
const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const authService = require('../src/modules/auth/authService');
const superAdminService = require('../src/modules/auth/superAdminService');
const tenantService = require('../src/modules/tenants/tenantService');
const aiToolsService = require('../src/modules/ai/aiToolsService');
const promptFactory = require('../src/modules/ai/promptFactory');
const agendaService = require('../src/modules/business/agendaService');
const toolGovernanceService = require('../src/modules/ai/toolGovernanceService');

function httpJson(baseUrl, method, urlPath, token = null, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      `${baseUrl}${urlPath}`,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(raw); } catch { json = null; }
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const runId = Date.now().toString(36);
  const testPhone = '5551988112233';

  let tenantGuri = null;
  let tenantClinic = null;
  let userOwner = null;
  let passed = 0;

  async function check(name, fn) {
    await fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  }

  try {
    console.log('\n🛡️  Iniciando Suíte da Etapa 1 (Admin Tools + Triagem Guri + Relatório)...\n');

    // Cria 2 empresas isoladas para validação cruzada + 1 usuário comum OWNER
    tenantGuri = await prisma.tenant.create({
      data: {
        slug: `s1-guri-${runId}`,
        name: 'Guri Teste Etapa 1',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['services', 'appointments', 'sales', 'documents', 'crm']),
        settings: JSON.stringify({
          agendaFeatures: { clientSelfBooking: false, manualAgenda: true, autoConfirmation: false, whatsappCommand: true }
        })
      }
    });
    tenantClinic = await prisma.tenant.create({
      data: {
        slug: `s1-clinic-${runId}`,
        name: 'Clínica Teste Etapa 1',
        segment: 'saude',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['services', 'appointments', 'sales', 'documents', 'crm']),
        settings: JSON.stringify({
          agendaFeatures: { clientSelfBooking: true, manualAgenda: false, autoConfirmation: true }
        })
      }
    });

    userOwner = await prisma.user.create({
      data: {
        name: 'Dono Empresa Teste',
        email: `owner-${runId}@test.local`,
        passwordHash: 'not-used',
        role: 'USER'
      }
    });
    await prisma.tenantMember.create({ data: { userId: userOwner.id, tenantId: tenantGuri.id, role: 'OWNER' } });
    const ownerToken = authService.generateToken(userOwner);
    const regularUserAsAdminAttempt = authService.generateToken({
      id: userOwner.id,
      email: userOwner.email,
      name: userOwner.name,
      role: 'SUPER_ADMIN' // sem tokenScope/assinatura admin!
    });
    const adminToken = superAdminService.generateSuperAdminToken({
      id: 'test-admin',
      email: 'admin@neoxy.ai',
      name: 'Admin Teste'
    });

    // 1. Auth exclusiva do Super Admin
    await check('1. Auth exclusiva de Super Admin bloqueia tokens de empresa e tokens forjados (403)', async () => {
      const r1 = await httpJson(baseUrl, 'GET', `/api/admin/tenants/${tenantGuri.slug}/ai-tools`, ownerToken);
      assert.strictEqual(r1.status, 403);

      const r2 = await httpJson(baseUrl, 'GET', `/api/admin/tenants/${tenantGuri.slug}/ai-tools`, regularUserAsAdminAttempt);
      assert.strictEqual(r2.status, 403);

      const r3 = await httpJson(baseUrl, 'GET', `/api/admin/auth/session`, adminToken);
      assert.strictEqual(r3.status, 200);
      assert.strictEqual(r3.json?.admin?.role, 'SUPER_ADMIN');
    });

    // 2. Modelos prontos & isolamento entre 2 empresas
    await check('2. Modelos prontos aplicados em 2 empresas distintas com isolamento total', async () => {
      const pGuri = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantGuri.slug}/ai-tools`, adminToken, {
        preset: 'owner_controls_agenda'
      });
      assert.strictEqual(pGuri.status, 200);
      assert.strictEqual(pGuri.json.policies.manage_appointments, 'OFF');
      assert.strictEqual(pGuri.json.policies.query_availability, 'OFF');
      assert.strictEqual(pGuri.json.policies.human_handoff, 'ON');

      const pClinic = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantClinic.slug}/ai-tools`, adminToken, {
        preset: 'clinic_direct_booking'
      });
      assert.strictEqual(pClinic.status, 200);
      assert.strictEqual(pClinic.json.policies.manage_appointments, 'DIRECT');
      assert.strictEqual(pClinic.json.policies.query_availability, 'ON');

      // Re-lê Guri e confirma que mudar Clínica NÃO afetou Guri
      const checkGuri = await tenantService.getTenantBySlug(tenantGuri.slug);
      const checkClinic = await tenantService.getTenantBySlug(tenantClinic.slug);
      assert.strictEqual(checkGuri.parsedSettings.aiToolPolicies.manage_appointments, 'OFF');
      assert.strictEqual(checkClinic.parsedSettings.aiToolPolicies.manage_appointments, 'DIRECT');

      // Bloqueia tentar desligar transferir_para_humano
      const tryOffHandoff = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantGuri.slug}/ai-tools`, adminToken, {
        policies: { human_handoff: 'OFF' }
      });
      assert.strictEqual(tryOffHandoff.status, 400);
    });

    // 3. Bloqueio triplo (Declaração + Prompt + Execução) na Guri vs Clínica
    await check('3. Guri bloqueia ferramentas/horários/prompt; Clínica libera normalmente', async () => {
      const guri = await tenantService.getTenantBySlug(tenantGuri.slug);
      const clinic = await tenantService.getTenantBySlug(tenantClinic.slug);

      const guriDecls = aiToolsService.getToolDeclarations(guri, { isAgendaStaff: false });
      assert.ok(!guriDecls.some((d) => d.name === 'agendar_servico'));
      assert.ok(!guriDecls.some((d) => d.name === 'verificar_disponibilidade_dia'));
      assert.ok(guriDecls.some((d) => d.name === 'transferir_para_humano'));

      const guriAvailPrompt = await agendaService.buildAvailabilityPromptContext(guri);
      assert.strictEqual(guriAvailPrompt, '');

      const guriSysPrompt = promptFactory.buildSystemPrompt(guri);
      assert.ok(guriSysPrompt.includes('MODO TRIAGEM ESTRITA'));
      assert.ok(guriSysPrompt.includes('TRIAGE_DATA'));

      // Chamada direta forçada no servidor -> recusada + AuditLog AI_TOOL_BLOCKED
      const blockedExec = await aiToolsService.executeToolCall(
        'agendar_servico',
        { date: '2026-12-28', time: '14:00', serviceName: 'Limpeza' },
        { tenant: guri, customerPhone: testPhone, customerName: 'Restaurante Sabor do Sul' }
      );
      assert.strictEqual(blockedExec.blocked, true);

      const blockedLogs = await prisma.auditLog.findMany({
        where: { tenantId: guri.id, action: 'AI_TOOL_BLOCKED' }
      });
      assert.ok(blockedLogs.length >= 1);

      // Clínica continua com declarações e disponibilidade ativas
      const clinicDecls = aiToolsService.getToolDeclarations(clinic, { isAgendaStaff: false });
      assert.ok(clinicDecls.some((d) => d.name === 'agendar_servico'));
      assert.ok(clinicDecls.some((d) => d.name === 'verificar_disponibilidade_dia'));
      const clinicAvailPrompt = await agendaService.buildAvailabilityPromptContext(clinic);
      assert.ok(clinicAvailPrompt.includes('DISPONIBILIDADE REAL DA AGENDA'));
    });

    // 4. Cascata de módulo desligado
    await check('4. Módulo desligado bloqueia em cascata as ferramentas ligadas a ele', async () => {
      await tenantService.updateTenantSettings(tenantClinic.slug, {}, { enabledModules: ['services', 'crm'] });
      const freshClinic = await tenantService.getTenantBySlug(tenantClinic.slug);
      const eff = toolGovernanceService.resolveEffectiveToolPolicies(freshClinic);
      assert.strictEqual(eff.effective.manage_appointments, 'OFF');
      assert.strictEqual(eff.details.manage_appointments.blockedByModule, true);
      assert.strictEqual(eff.effective.create_quote, 'OFF');
      assert.strictEqual(eff.effective.send_billing, 'OFF');
      // Restaura módulos
      await tenantService.updateTenantSettings(tenantClinic.slug, {}, {
        enabledModules: ['services', 'appointments', 'sales', 'documents', 'crm']
      });
    });

    // 5. Modo "Com aprovação" (deduplicação + notificação + aprovação atômica + bloqueio de duplo clique)
    await check('5. Modo "Com aprovação" gera PendingAiAction deduplicado e aprova atomicamente', async () => {
      const guri = await tenantService.getTenantBySlug(tenantGuri.slug);
      const r1 = await aiToolsService.executeToolCall(
        'criar_orcamento',
        { customerName: 'Restaurante Sabor do Sul', address: 'Rua Osvaldo Cruz, 417', serviceDescription: 'Limpeza de caixa' },
        { tenant: guri, customerPhone: testPhone, customerName: 'Restaurante Sabor do Sul' }
      );
      assert.strictEqual(r1.pendingApproval, true);

      // Segunda chamada idêntica deduplica
      const r2 = await aiToolsService.executeToolCall(
        'criar_orcamento',
        { customerName: 'Restaurante Sabor do Sul', address: 'Rua Osvaldo Cruz, 417', serviceDescription: 'Limpeza de caixa' },
        { tenant: guri, customerPhone: testPhone, customerName: 'Restaurante Sabor do Sul' }
      );
      assert.strictEqual(r2.deduplicated, true);
      assert.strictEqual(r2.approvalId, r1.approvalId);

      // Aprova via HTTP
      const approveRes = await httpJson(
        baseUrl,
        'POST',
        `/api/tenants/${tenantGuri.slug}/ai-approvals/${r1.approvalId}/approve`,
        ownerToken
      );
      assert.strictEqual(approveRes.status, 200);
      assert.strictEqual(approveRes.json?.action?.status === 'EXECUTED' || approveRes.json?.action?.status === 'EXECUTED_WITH_SEND_ERROR', true);

      // Segundo clique retorna 409 Conflict (idempotência)
      const doubleApprove = await httpJson(
        baseUrl,
        'POST',
        `/api/tenants/${tenantGuri.slug}/ai-approvals/${r1.approvalId}/approve`,
        ownerToken
      );
      assert.strictEqual(doubleApprove.status, 409);
    });

    // 6. Relatório de Triagem na Conversa + Deduplicação de Cliente + Anti-IDOR
    await check('6. Relatório de triagem consolida conversa/e-mail/documentos, bloqueia IDOR e deduplica cliente', async () => {
      await prisma.chatSession.create({
        data: {
          tenantId: tenantGuri.id,
          customerPhone: testPhone,
          customerName: 'Restaurante Sabor do Sul',
          stateData: JSON.stringify({
            triageData: {
              customerName: 'Restaurante Sabor do Sul',
              address: 'Rua Osvaldo Cruz, 417, Igrejinha',
              serviceRequested: 'Limpeza de caixa de gordura',
              summary: 'Solicitou orçamento para limpeza.'
            }
          })
        }
      });
      await prisma.chatMessage.create({
        data: {
          tenantId: tenantGuri.id,
          customerPhone: testPhone,
          role: 'user',
          content: 'Meu email é financeiro@sabordosul.com.br e CNPJ 12.345.678/0001-90'
        }
      });
      await prisma.documentSubmission.create({
        data: {
          tenantId: tenantGuri.id,
          customerName: 'Restaurante Sabor do Sul',
          customerPhone: testPhone,
          customerEmail: 'financeiro@sabordosul.com.br',
          customerDocument: '12.345.678/0001-90',
          docType: 'NF',
          title: 'NF Exemplo Triagem',
          amount: 450,
          aiSummary: 'Nota fiscal de serviço anterior.'
        }
      });

      const reportRes = await httpJson(
        baseUrl,
        'GET',
        `/api/tenants/${tenantGuri.slug}/inbox/${testPhone}/triage-report`,
        ownerToken
      );
      assert.strictEqual(reportRes.status, 200);
      const fields = reportRes.json?.report?.fields || [];
      assert.ok(fields.some((f) => f.key === 'email' && f.value === 'financeiro@sabordosul.com.br'));
      assert.ok(fields.some((f) => f.key === 'cpfCnpj' && f.value === '12.345.678/0001-90'));
      assert.ok(fields.some((f) => f.key === 'address' && f.value.includes('Osvaldo Cruz')));
      assert.strictEqual(reportRes.json?.report?.documents?.length, 1);

      // Anti-IDOR: dono da Guri não lê relatório da Clínica
      const idorReport = await httpJson(
        baseUrl,
        'GET',
        `/api/tenants/${tenantClinic.slug}/inbox/${testPhone}/triage-report`,
        ownerToken
      );
      assert.strictEqual(idorReport.status, 403);

      // Adicionar em clientes + deduplicação na 2ª tentativa
      const c1 = await httpJson(baseUrl, 'POST', `/api/tenants/${tenantGuri.slug}/clients`, ownerToken, {
        ...reportRes.json.report.clientPrefill,
        source: 'inbox_triage'
      });
      assert.strictEqual(c1.status, 200);
      const c2 = await httpJson(baseUrl, 'POST', `/api/tenants/${tenantGuri.slug}/clients`, ownerToken, {
        ...reportRes.json.report.clientPrefill,
        id: undefined,
        source: 'inbox_triage'
      });
      assert.strictEqual(c2.status, 200);
      assert.strictEqual(c2.json.client.id, c1.json.client.id);
      assert.strictEqual(c2.json.client.deduplicated, true);

      const clientAudit = await prisma.auditLog.findMany({
        where: { tenantId: tenantGuri.id, action: 'INBOX_ADD_CLIENT' }
      });
      assert.ok(clientAudit.length >= 1);
    });

    console.log(`\n✅ Todos os ${passed} blocos de teste da ETAPA 1 passaram com 100% de sucesso!\n`);
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (userOwner) await prisma.user.delete({ where: { id: userOwner.id } }).catch(() => {});
    if (tenantGuri) await prisma.tenant.delete({ where: { id: tenantGuri.id } }).catch(() => {});
    if (tenantClinic) await prisma.tenant.delete({ where: { id: tenantClinic.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ Falha na suíte da Etapa 1:', err);
  process.exit(1);
});
