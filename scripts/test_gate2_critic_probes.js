/**
 * Gate 2 Empirical & Boundary Probes for Stages 2–5
 *
 * Critic test suite verifying:
 * 1. Multi-tenant isolation & Anti-IDOR across 2 tenants + cross-tenant entity IDs.
 * 2. Server-side Super Admin auth (403 on regular tenant tokens, forged tokens, 401 on missing/corrupt).
 * 3. Ephemeral test chat (strict zero DB writes, zero external sends, draft behavior isolation).
 * 4. Cascading blocks (disabling appointments/sales/documents blocks declarations, prompts, and execution).
 * 5. Agenda calculations (getDayScheduleMeta and getDayAvailability immediate reflection, duration, threshold, concurrency).
 */
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('assert');
const http = require('http');
const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const authService = require('../src/modules/auth/authService');
const superAdminService = require('../src/modules/auth/superAdminService');
const tenantService = require('../src/modules/tenants/tenantService');
const aiService = require('../src/modules/ai/aiService');
const aiToolsService = require('../src/modules/ai/aiToolsService');
const promptFactory = require('../src/modules/ai/promptFactory');
const toolGovernanceService = require('../src/modules/ai/toolGovernanceService');
const salesService = require('../src/modules/business/salesService');
const agendaService = require('../src/modules/business/agendaService');
const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
const emailService = require('../src/modules/notifications/emailService');

function httpJson(baseUrl, method, urlPath, token = null, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      `${baseUrl}${urlPath}`,
      {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {})
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, json, raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function snapshotAllTables(tenantId) {
  const [
    chatSessions,
    chatMessages,
    contacts,
    appointments,
    salesQuotes,
    pendingAiActions,
    demandTrackers,
    auditLogs
  ] = await Promise.all([
    prisma.chatSession.count({ where: { tenantId } }),
    prisma.chatMessage.count({ where: { tenantId } }),
    prisma.whatsAppContact.count({ where: { tenantId } }),
    prisma.appointment.count({ where: { tenantId } }),
    prisma.salesQuote.count({ where: { tenantId } }),
    prisma.pendingAiAction.count({ where: { tenantId } }),
    prisma.demandTracker.count({ where: { tenantId } }),
    prisma.auditLog.count({ where: { tenantId } })
  ]);
  return {
    chatSessions,
    chatMessages,
    contacts,
    appointments,
    salesQuotes,
    pendingAiActions,
    demandTrackers,
    auditLogs
  };
}

function getFutureDate(daysAhead, dayOfWeek = null) {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  if (dayOfWeek !== null) {
    while (d.getUTCDay() !== dayOfWeek) {
      d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return d.toISOString().slice(0, 10);
}

async function main() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const runId = `gate2-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  let tenantA = null;
  let tenantB = null;
  let userA = null;
  let serviceA = null;
  let serviceB = null;
  let profA = null;
  let profB = null;

  const origSendText = evolutionClient.sendTextMessage;
  const origSendMedia = evolutionClient.sendMediaMessage;
  const origSendAudio = evolutionClient.sendAudioMessage;
  const origSendEmail = emailService.sendEmail;

  try {
    console.log('\n🔎 === INICIANDO PROVAS EMPÍRICAS & DE FRONTEIRA GATE 2 (ETAPAS 2–5) ===\n');

    // 1. SETUP DOS 2 TENANTS ISOLADOS
    tenantA = await prisma.tenant.create({
      data: {
        slug: `t-alpha-${runId}`,
        name: 'Tenant Alpha Critic Test',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['stock', 'services', 'sales', 'appointments', 'documents', 'web_links', 'crm', 'prospecting']),
        settings: JSON.stringify({
          persona: {
            attendantName: 'Atendente Alpha Initial',
            tone: 'profissional e formal',
            botIdentity: 'Identidade Alpha',
            greeting: 'Olá da Alpha'
          },
          agendaFeatures: {
            clientSelfBooking: true,
            manualAgenda: true,
            autoConfirmation: true,
            whatsappCommand: true,
            almostFullThresholdPct: 80
          },
          aiToolPolicies: {
            manage_appointments: 'DIRECT',
            send_appointment_confirmation: 'DIRECT',
            create_quote: 'APPROVAL',
            create_sale: 'APPROVAL',
            send_billing: 'APPROVAL',
            query_catalog_prices: 'ON',
            query_availability: 'ON',
            human_handoff: 'ON'
          },
          businessHours: {
            timezone: 'America/Sao_Paulo',
            autoNationalHolidays: false,
            schedule: {
              '0': [],
              '1': [{ start: '08:00', end: '18:00' }],
              '2': [{ start: '08:00', end: '18:00' }],
              '3': [{ start: '08:00', end: '18:00' }],
              '4': [{ start: '08:00', end: '18:00' }],
              '5': [{ start: '08:00', end: '18:00' }],
              '6': [{ start: '08:00', end: '12:00' }]
            },
            exceptions: []
          }
        })
      }
    });

    tenantB = await prisma.tenant.create({
      data: {
        slug: `t-beta-${runId}`,
        name: 'Tenant Beta Isolado Critic Test',
        segment: 'saude',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['stock', 'services', 'sales', 'appointments', 'documents', 'web_links', 'crm', 'prospecting']),
        settings: JSON.stringify({
          persona: {
            attendantName: 'Atendente Beta Initial',
            tone: 'calmo e amigável',
            botIdentity: 'Identidade Beta',
            greeting: 'Olá da Beta'
          },
          agendaFeatures: {
            clientSelfBooking: true,
            manualAgenda: true,
            autoConfirmation: true,
            whatsappCommand: true,
            almostFullThresholdPct: 85
          },
          aiToolPolicies: {
            manage_appointments: 'DIRECT',
            send_appointment_confirmation: 'DIRECT',
            create_quote: 'DIRECT',
            create_sale: 'APPROVAL',
            send_billing: 'APPROVAL',
            query_catalog_prices: 'ON',
            query_availability: 'ON',
            human_handoff: 'ON'
          },
          businessHours: {
            timezone: 'America/Sao_Paulo',
            autoNationalHolidays: false,
            schedule: {
              '0': [],
              '1': [{ start: '09:00', end: '17:00' }],
              '2': [{ start: '09:00', end: '17:00' }],
              '3': [{ start: '09:00', end: '17:00' }],
              '4': [{ start: '09:00', end: '17:00' }],
              '5': [{ start: '09:00', end: '17:00' }],
              '6': []
            },
            exceptions: []
          }
        })
      }
    });

    userA = await prisma.user.create({
      data: {
        name: 'Usuario Regular Alpha',
        email: `regular-alpha-${runId}@critic.local`,
        passwordHash: 'not-used',
        role: 'USER'
      }
    });
    await prisma.tenantMember.create({
      data: { userId: userA.id, tenantId: tenantA.id, role: 'OWNER' }
    });

    serviceA = await prisma.serviceItem.create({
      data: {
        tenantId: tenantA.id,
        name: 'Servico Alpha 1',
        durationMinutes: 30,
        price: 150,
        active: true
      }
    });
    serviceB = await prisma.serviceItem.create({
      data: {
        tenantId: tenantB.id,
        name: 'Servico Beta 1',
        durationMinutes: 60,
        price: 300,
        active: true
      }
    });

    profA = await prisma.professional.create({
      data: {
        tenantId: tenantA.id,
        name: 'Profissional Alpha 1',
        role: 'Tecnico',
        specialty: 'Alpha Specialty',
        commissionPct: 20,
        active: true
      }
    });
    profB = await prisma.professional.create({
      data: {
        tenantId: tenantB.id,
        name: 'Profissional Beta 1',
        role: 'Especialista',
        specialty: 'Beta Specialty',
        commissionPct: 30,
        active: true
      }
    });

    const tenantUserToken = authService.generateToken(userA);
    const forgedToken = authService.generateToken({
      id: userA.id,
      email: userA.email,
      name: userA.name,
      role: 'SUPER_ADMIN' // Forged role without tokenScope
    });
    const superAdminToken = superAdminService.generateSuperAdminToken({
      id: 'super-admin-critic',
      email: 'critic-admin@neoxy.ai',
      name: 'Super Admin Critic'
    });

    // =========================================================================
    // PROVA 1: Multi-tenant Isolation & Anti-IDOR (Cross-tenant entity mutations)
    // =========================================================================
    console.log('📌 PROVA 1: Multi-tenant Isolation & Anti-IDOR...');

    // 1.1 Tentativa de editar duração de ServiceItem do Tenant B usando slug do Tenant A
    const idorSvcRes = await httpJson(
      baseUrl,
      'PATCH',
      `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceB.id}`,
      superAdminToken,
      { durationMinutes: 120 }
    );
    assert.strictEqual(idorSvcRes.status, 404, `IDOR em serviceItem deveria retornar 404, recebeu ${idorSvcRes.status}`);

    // Garante que serviceB permaneceu com 60 min
    const checkSvcB = await prisma.serviceItem.findUnique({ where: { id: serviceB.id } });
    assert.strictEqual(checkSvcB.durationMinutes, 60, 'ServiceB não pode ter sido modificado por IDOR!');

    // 1.2 Tentativa de atualizar Professional do Tenant B usando slug do Tenant A
    const idorProfUpdateRes = await httpJson(
      baseUrl,
      'POST',
      `/api/admin/tenants/${tenantA.slug}/agenda/professionals`,
      superAdminToken,
      { id: profB.id, name: 'Hacked Professional Name' }
    );
    assert.strictEqual(idorProfUpdateRes.status, 404, `IDOR em update professional deveria retornar 404, recebeu ${idorProfUpdateRes.status}`);

    // Garante que profB permaneceu inalterado
    const checkProfB = await prisma.professional.findUnique({ where: { id: profB.id } });
    assert.strictEqual(checkProfB.name, 'Profissional Beta 1', 'ProfB não pode ter sido modificado por IDOR!');

    // 1.3 Tentativa de deletar Professional do Tenant B usando slug do Tenant A
    const idorProfDelRes = await httpJson(
      baseUrl,
      'DELETE',
      `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${profB.id}`,
      superAdminToken
    );
    assert.strictEqual(idorProfDelRes.status, 404, `IDOR em delete professional deveria retornar 404, recebeu ${idorProfDelRes.status}`);

    const checkProfBStillExists = await prisma.professional.findUnique({ where: { id: profB.id } });
    assert.ok(checkProfBStillExists, 'ProfB não pode ser deletado por outro tenant!');

    // 1.4 Teste de ID boundary / fuzz em serviceId e professionalId
    const weirdIds = [
      'non-existent-uuid-9999',
      "' OR '1'='1",
      '../path-traversal',
      'null',
      'undefined'
    ];
    for (const badId of weirdIds) {
      const badSvcRes = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/agenda/services/${encodeURIComponent(badId)}`,
        superAdminToken,
        { durationMinutes: 45 }
      );
      assert.ok([400, 404].includes(badSvcRes.status), `Bad ID ${badId} deve retornar 400 ou 404, recebeu ${badSvcRes.status}`);

      const badProfRes = await httpJson(
        baseUrl,
        'DELETE',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${encodeURIComponent(badId)}`,
        superAdminToken
      );
      assert.ok([400, 404].includes(badProfRes.status), `Bad Prof ID ${badId} deve retornar 400 ou 404, recebeu ${badProfRes.status}`);
    }

    // 1.5 Modificações legítimas no Tenant A não vazam para Tenant B
    await httpJson(
      baseUrl,
      'PATCH',
      `/api/admin/tenants/${tenantA.slug}/ai-behavior`,
      superAdminToken,
      { attendantName: 'Novo Atendente Alpha Exclusivo', tone: 'super enérgico' }
    );
    const freshB_afterA_ai = await tenantService.getTenantBySlug(tenantB.slug);
    assert.strictEqual(freshB_afterA_ai.parsedSettings.persona.attendantName, 'Atendente Beta Initial');
    assert.strictEqual(freshB_afterA_ai.parsedSettings.persona.tone, 'calmo e amigável');

    console.log('  ✔ Prova 1 aprovada: Multi-tenant Isolation e Anti-IDOR comprovados.');

    // =========================================================================
    // PROVA 2: Server-side Super Admin Auth (Todas as rotas Etapas 2–5)
    // =========================================================================
    console.log('📌 PROVA 2: Server-side Super Admin Auth...');

    const adminEndpointsToTest = [
      { method: 'GET', path: `/api/admin/tenants/${tenantA.slug}/ai-behavior` },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/ai-behavior`, body: { tone: 'teste' } },
      { method: 'POST', path: `/api/admin/tenants/${tenantA.slug}/test-chat`, body: { message: 'oi' } },
      { method: 'GET', path: `/api/admin/tenants/${tenantA.slug}/modules` },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/modules`, body: { enabledModules: ['services'] } },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/whatsapp-capabilities`, body: { audioUnderstanding: false } },
      { method: 'GET', path: `/api/admin/tenants/${tenantA.slug}/sales-config` },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/sales-config`, body: { fields: {} } },
      { method: 'GET', path: `/api/admin/tenants/${tenantA.slug}/agenda` },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/agenda-features`, body: { clientSelfBooking: false } },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/agenda/hours`, body: { timezone: 'America/Sao_Paulo' } },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, body: { almostFullThresholdPct: 70 } },
      { method: 'PATCH', path: `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceA.id}`, body: { durationMinutes: 45 } },
      { method: 'POST', path: `/api/admin/tenants/${tenantA.slug}/agenda/professionals`, body: { name: 'Novo Prof' } },
      { method: 'DELETE', path: `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${profA.id}` }
    ];

    for (const ep of adminEndpointsToTest) {
      // 2.1 Token de usuário regular (mesmo OWNER da empresa) -> DEVE ser 403
      const resUser = await httpJson(baseUrl, ep.method, ep.path, tenantUserToken, ep.body || null);
      assert.strictEqual(
        resUser.status,
        403,
        `Token regular deve receber 403 em ${ep.method} ${ep.path}, recebeu ${resUser.status}: ${resUser.raw}`
      );

      // 2.2 Token forjado com role SUPER_ADMIN sem assinatura de super admin -> DEVE ser 403
      const resForged = await httpJson(baseUrl, ep.method, ep.path, forgedToken, ep.body || null);
      assert.strictEqual(
        resForged.status,
        403,
        `Token forjado deve receber 403 em ${ep.method} ${ep.path}, recebeu ${resForged.status}`
      );

      // 2.3 Sem token -> DEVE ser 401
      const resNoToken = await httpJson(baseUrl, ep.method, ep.path, null, ep.body || null);
      assert.strictEqual(
        resNoToken.status,
        401,
        `Sem token deve receber 401 em ${ep.method} ${ep.path}, recebeu ${resNoToken.status}`
      );

      // 2.4 Token inválido / corrompido -> DEVE ser 401
      const resBadToken = await httpJson(baseUrl, ep.method, ep.path, 'token-totalmente-invalido', ep.body || null);
      assert.strictEqual(
        resBadToken.status,
        401,
        `Token inválido deve receber 401 em ${ep.method} ${ep.path}, recebeu ${resBadToken.status}`
      );
    }

    console.log('  ✔ Prova 2 aprovada: Todos os endpoints Super Admin rejeitam tokens não autorizados com 403/401.');

    // =========================================================================
    // PROVA 3: Ephemeral Test Chat (Zero DB writes, Zero External Sends)
    // =========================================================================
    console.log('📌 PROVA 3: Ephemeral Test Chat (Zero writes & Zero sends)...');

    let textSends = 0;
    let mediaSends = 0;
    let audioSends = 0;
    let emailSends = 0;

    evolutionClient.sendTextMessage = async () => { textSends++; return { success: true }; };
    evolutionClient.sendMediaMessage = async () => { mediaSends++; return { success: true }; };
    evolutionClient.sendAudioMessage = async () => { audioSends++; return { success: true }; };
    emailService.sendEmail = async () => { emailSends++; return { success: true }; };

    // Stub de IA para simular tool calls e tags
    aiService.setModelFactory(() => ({
      generateContent: async () => ({
        response: {
          functionCalls: () => [
            {
              name: 'agendar_servico',
              args: {
                serviceName: 'Servico Alpha 1',
                date: getFutureDate(3, 1),
                time: '10:00'
              }
            }
          ],
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: 'agendar_servico',
                      args: {
                        serviceName: 'Servico Alpha 1',
                        date: getFutureDate(3, 1),
                        time: '10:00'
                      }
                    }
                  }
                ]
              }
            }
          ],
          text: () => 'Agendamento solicitado com sucesso! [TRIAGE_DATA:{"test":1}] [HANDOFF] [SENTIMENT:POSITIVE]'
        }
      })
    }));

    const countsBefore = await snapshotAllTables(tenantA.id);

    const testChatRes = await httpJson(baseUrl, 'POST', `/api/admin/tenants/${tenantA.slug}/test-chat`, superAdminToken, {
      message: 'Quero agendar servico para terca-feira',
      customerPhone: '5551988880000',
      customerName: 'Cliente Ephemere',
      draftBehavior: {
        attendantName: 'Atendente Efêmero Em Memória'
      }
    });

    assert.strictEqual(testChatRes.status, 200);
    assert.strictEqual(testChatRes.json.ephemeral, true);
    assert.strictEqual(testChatRes.json.appliedBehavior.attendantName, 'Atendente Efêmero Em Memória');
    assert.strictEqual(testChatRes.json.simulatedTags.isHandoff, true);
    assert.strictEqual(testChatRes.json.simulatedTags.sentiment, 'POSITIVE');

    // Confirma zero writes no banco
    const countsAfter = await snapshotAllTables(tenantA.id);
    assert.deepStrictEqual(
      countsAfter,
      countsBefore,
      `test-chat efêmero violou invariante de 0 DB writes! Antes: ${JSON.stringify(countsBefore)} Depois: ${JSON.stringify(countsAfter)}`
    );

    // Confirma zero disparos externos
    assert.strictEqual(textSends, 0, 'test-chat efêmero chamou sendTextMessage!');
    assert.strictEqual(mediaSends, 0, 'test-chat efêmero chamou sendMediaMessage!');
    assert.strictEqual(audioSends, 0, 'test-chat efêmero chamou sendAudioMessage!');
    assert.strictEqual(emailSends, 0, 'test-chat efêmero chamou sendEmail!');

    // Confirma que draftBehavior não persistiu no banco
    const freshA_afterChat = await tenantService.getTenantBySlug(tenantA.slug);
    assert.notStrictEqual(
      freshA_afterChat.parsedSettings.persona.attendantName,
      'Atendente Efêmero Em Memória',
      'draftBehavior vazou para o banco!'
    );

    // Reset factory
    aiService.setModelFactory(null);
    console.log('  ✔ Prova 3 aprovada: Test chat 100% efêmero com zero DB writes e zero external sends.');

    // =========================================================================
    // PROVA 4: Cascading Blocks (Disabling appointments/sales/documents)
    // =========================================================================
    console.log('📌 PROVA 4: Cascading Blocks...');

    // 4.1 Desativa appointments
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, superAdminToken, {
      enabledModules: ['stock', 'services', 'sales', 'documents', 'web_links', 'crm', 'prospecting']
    });
    let tA = await tenantService.getTenantBySlug(tenantA.slug);
    let decls = aiToolsService.getToolDeclarations(tA, { isAgendaStaff: false });
    let declsStaff = aiToolsService.getToolDeclarations(tA, { isAgendaStaff: true });
    assert.ok(!decls.some((d) => d.name === 'agendar_servico'), 'agendar_servico deveria estar ausente nas declarations');
    assert.ok(!declsStaff.some((d) => d.name === 'agendar_servico'), 'agendar_servico deveria estar ausente mesmo para staff');
    let execAppt = await aiToolsService.executeToolCall('agendar_servico', {}, { tenant: tA, customerPhone: '5551988' });
    assert.strictEqual(execAppt.blocked, true, 'Execução de agendar_servico deveria retornar blocked: true');

    // 4.2 Desativa sales
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, superAdminToken, {
      enabledModules: ['stock', 'services', 'documents', 'web_links', 'crm', 'prospecting']
    });
    tA = await tenantService.getTenantBySlug(tenantA.slug);
    decls = aiToolsService.getToolDeclarations(tA);
    assert.ok(!decls.some((d) => d.name === 'criar_orcamento'), 'criar_orcamento deveria estar ausente');
    assert.ok(!decls.some((d) => d.name === 'criar_venda'), 'criar_venda deveria estar ausente');
    let sysPrompt = promptFactory.buildSystemPrompt(tA);
    assert.ok(!sysPrompt.includes('PERGUNTAS PARA COLETA DE ORÇAMENTO'), 'Prompt não pode conter perguntas de orçamento sem o módulo sales');
    let execQuote = await aiToolsService.executeToolCall('criar_orcamento', {}, { tenant: tA, customerPhone: '5551988' });
    assert.strictEqual(execQuote.blocked, true, 'Execução de criar_orcamento deveria retornar blocked: true');

    // 4.3 Desativa documents
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, superAdminToken, {
      enabledModules: ['stock', 'services', 'web_links', 'crm', 'prospecting']
    });
    tA = await tenantService.getTenantBySlug(tenantA.slug);
    decls = aiToolsService.getToolDeclarations(tA);
    assert.ok(!decls.some((d) => d.name === 'enviar_documentos_cobranca'), 'enviar_documentos_cobranca ausente');
    let execDoc = await aiToolsService.executeToolCall('enviar_documentos_cobranca', {}, { tenant: tA, customerPhone: '5551988' });
    assert.strictEqual(execDoc.blocked, true, 'Execução de enviar_documentos_cobranca deveria retornar blocked: true');

    // 4.4 Reativa módulos -> ferramentas e prompts restauram imediatamente
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, superAdminToken, {
      enabledModules: ['stock', 'services', 'sales', 'appointments', 'documents', 'web_links', 'crm', 'prospecting']
    });
    tA = await tenantService.getTenantBySlug(tenantA.slug);
    decls = aiToolsService.getToolDeclarations(tA);
    assert.ok(decls.some((d) => d.name === 'agendar_servico'), 'agendar_servico deve voltar');
    assert.ok(decls.some((d) => d.name === 'criar_orcamento'), 'criar_orcamento deve voltar');
    assert.ok(decls.some((d) => d.name === 'enviar_documentos_cobranca'), 'enviar_documentos_cobranca deve voltar');

    console.log('  ✔ Prova 4 aprovada: Cascata de bloqueio de módulos opera com precisão cirúrgica.');

    // =========================================================================
    // PROVA 5: Agenda Calculations (Horários, Exceções, Duração, Threshold, Concorrência)
    // =========================================================================
    console.log('📌 PROVA 5: Agenda Calculations & Concurrency...');

    const testMonday = getFutureDate(7, 1); // Segunda-feira
    const testTuesday = getFutureDate(7, 2); // Terça-feira

    // 5.1 Atualiza horário semanal: Segunda aberta 08:00-12:00 (240m), Terça fechada []
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, superAdminToken, {
      timezone: 'America/Sao_Paulo',
      autoNationalHolidays: false,
      schedule: {
        '0': [],
        '1': [{ start: '08:00', end: '12:00' }],
        '2': [],
        '3': [{ start: '08:00', end: '18:00' }],
        '4': [{ start: '08:00', end: '18:00' }],
        '5': [{ start: '08:00', end: '18:00' }],
        '6': []
      },
      exceptions: [
        {
          date: testMonday,
          type: 'closed',
          reason: 'Feriado de Teste Alpha'
        }
      ]
    });

    tA = await tenantService.getTenantBySlug(tenantA.slug);

    // Segunda tem exceção closed
    const metaMonday = agendaService.getDayScheduleMeta(tA, testMonday);
    assert.strictEqual(metaMonday.isOpen, false);
    assert.strictEqual(metaMonday.source, 'exception_closed');
    assert.strictEqual(metaMonday.reason, 'Feriado de Teste Alpha');

    const availMonday = await agendaService.getDayAvailability(tA, testMonday, { serviceId: serviceA.id });
    assert.strictEqual(availMonday.isOpen, false);
    assert.strictEqual(availMonday.status, 'closed');
    assert.strictEqual(availMonday.availableTimes.length, 0);

    // Terça está fechada no schedule regular
    const metaTuesday = agendaService.getDayScheduleMeta(tA, testTuesday);
    assert.strictEqual(metaTuesday.isOpen, false);
    assert.strictEqual(metaTuesday.source, 'weekly_closed');

    // Remove exceção da Segunda e aplica horário especial (14:00 às 16:00 = 120min)
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, superAdminToken, {
      timezone: 'America/Sao_Paulo',
      autoNationalHolidays: false,
      schedule: {
        '0': [],
        '1': [{ start: '08:00', end: '18:00' }],
        '2': [{ start: '08:00', end: '18:00' }],
        '3': [{ start: '08:00', end: '18:00' }],
        '4': [{ start: '08:00', end: '18:00' }],
        '5': [{ start: '08:00', end: '18:00' }],
        '6': []
      },
      exceptions: [
        {
          date: testMonday,
          type: 'horario_especial',
          reason: 'Atendimento Reduzido',
          specialHours: { open: '14:00', close: '16:00' }
        }
      ]
    });

    tA = await tenantService.getTenantBySlug(tenantA.slug);
    const metaSpecial = agendaService.getDayScheduleMeta(tA, testMonday);
    assert.strictEqual(metaSpecial.isOpen, true);
    assert.strictEqual(metaSpecial.source, 'exception_special');
    assert.deepStrictEqual(metaSpecial.periods, [{ open: '14:00', close: '16:00' }]);

    // Com duração de 30 min e 1 profissional, capacidade = 120 min
    const availSpecial30 = await agendaService.getDayAvailability(tA, testMonday, { serviceId: serviceA.id });
    assert.strictEqual(availSpecial30.totalCapacityMinutes, 120);
    assert.strictEqual(availSpecial30.durationMinutes, 30);
    assert.ok(availSpecial30.availableTimes.includes('14:00'));
    assert.ok(availSpecial30.availableTimes.includes('15:30'));

    // Atualiza duração padrão do ServiceItem para 90 min via endpoint
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceA.id}`, superAdminToken, {
      durationMinutes: 90
    });

    tA = await tenantService.getTenantBySlug(tenantA.slug);
    const availSpecial90 = await agendaService.getDayAvailability(tA, testMonday, { serviceId: serviceA.id });
    assert.strictEqual(availSpecial90.durationMinutes, 90);
    // Em 120 min de janela (14:00-16:00), um serviço de 90min só pode começar às 14:00 ou 14:30!
    assert.ok(availSpecial90.availableTimes.includes('14:00'));
    assert.ok(availSpecial90.availableTimes.includes('14:30'));
    assert.ok(!availSpecial90.availableTimes.includes('15:00')); // 15:00 + 90min = 16:30 > 16:00 fechamento

    // Atualiza almostFullThresholdPct e cria agendamento para testar status 'almost_full'
    // Usa a terça com expediente 08:00-12:00 (240 min) e duração 30 min
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceA.id}`, superAdminToken, {
      durationMinutes: 30
    });
    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, superAdminToken, {
      timezone: 'America/Sao_Paulo',
      autoNationalHolidays: false,
      schedule: {
        '0': [],
        '1': [{ start: '08:00', end: '18:00' }],
        '2': [{ start: '08:00', end: '12:00' }], // 240 min de expediente
        '3': [{ start: '08:00', end: '18:00' }],
        '4': [{ start: '08:00', end: '18:00' }],
        '5': [{ start: '08:00', end: '18:00' }],
        '6': []
      },
      exceptions: []
    });

    await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, superAdminToken, {
      almostFullThresholdPct: 50
    });

    const [y2, m2, d2] = testTuesday.split('-').map(Number);
    const apptDate = agendaService.buildDateInTimeZone(y2, m2, d2, 8, 0, 'America/Sao_Paulo');
    const createdAppt = await prisma.appointment.create({
      data: {
        tenantId: tenantA.id,
        serviceId: serviceA.id,
        professionalId: profA.id,
        title: 'Atendimento Concorrência Test',
        customerName: 'Cliente Ocupacao',
        customerPhone: '5551977778888',
        scheduledAt: apptDate,
        agreedDuration: 150, // 150min de 240min = 63% ocupação
        status: 'CONFIRMED',
        confirmationStatus: 'CONFIRMED'
      }
    });

    tA = await tenantService.getTenantBySlug(tenantA.slug);
    const availAlmostFull = await agendaService.getDayAvailability(tA, testTuesday, { serviceId: serviceA.id });
    // 150min de 240min = 63% de ocupação. Como 63% >= 50% e restam slots (10:30, 11:00, 11:30), status é 'almost_full'
    assert.strictEqual(availAlmostFull.bookedMinutes, 150);
    assert.strictEqual(availAlmostFull.occupancyPct, 63);
    assert.strictEqual(availAlmostFull.status, 'almost_full');
    assert.ok(availAlmostFull.availableTimes.length > 0);

    // Concorrência: 10 chamadas paralelas simultâneas de getDayAvailability
    const parallelResults = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        agendaService.getDayAvailability(tA, testTuesday, { serviceId: serviceA.id })
      )
    );
    for (const res of parallelResults) {
      assert.strictEqual(res.bookedMinutes, 150);
      assert.strictEqual(res.occupancyPct, 63);
      assert.strictEqual(res.status, 'almost_full');
    }

    console.log('  ✔ Prova 5 aprovada: Cálculos de agenda, horários, duração, threshold e concorrência validados.');

    console.log('\n🎉 TODAS AS 5 PROVAS EMPÍRICAS & DE FRONTEIRA DO GATE 2 FORAM APROVADAS COM 100% DE SUCESSO!\n');
  } finally {
    aiService.setModelFactory(null);
    evolutionClient.sendTextMessage = origSendText;
    evolutionClient.sendMediaMessage = origSendMedia;
    evolutionClient.sendAudioMessage = origSendAudio;
    emailService.sendEmail = origSendEmail;

    if (server) {
      await new Promise((r) => server.close(r));
    }
    if (userA) {
      await prisma.user.delete({ where: { id: userA.id } }).catch(() => {});
    }
    if (tenantA) {
      await prisma.auditLog.deleteMany({ where: { tenantId: tenantA.id } }).catch(() => {});
      await prisma.tenant.delete({ where: { id: tenantA.id } }).catch(() => {});
    }
    if (tenantB) {
      await prisma.auditLog.deleteMany({ where: { tenantId: tenantB.id } }).catch(() => {});
      await prisma.tenant.delete({ where: { id: tenantB.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n❌ Falha nas provas empíricas do Gate 2:', err);
  process.exit(1);
});
