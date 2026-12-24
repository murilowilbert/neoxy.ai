/**
 * Suíte Automatizada das ETAPAS 2, 3, 4 e 5 — Painel Super Admin (NEO)
 *
 * Verifica de ponta a ponta (HTTP + Serviços + Runtime Effect + Isolamento Multi-Tenant + Anti-IDOR + AuditLog):
 *  1. Auth exclusiva de Super Admin (403 p/ token de empresa e token forjado) + Anti-IDOR & validação em todas as rotas Etapas 2–5
 *  2. Etapa 2: Comportamento da IA (promptFactory.buildSystemPrompt / buildSessionPrompt) & Chat de Teste Efêmero (0 gravações, 0 envios)
 *  3. Etapa 3: Módulos (cascata em resolveEffectiveToolPolicies, getToolDeclarations inclusive staff, executeToolCall; restauração) & WhatsApp Capabilities
 *  4. Etapa 4: Campos de Orçamento/Vendas (enabled sem hidden, label, order, width, required, options custom, aiQuestion no prompt, preservação de SalesQuote)
 *  5. Etapa 5: Agenda (horários, feriados/horário especial, duração do serviço, CRUD de profissionais, limiar "Quase cheio", Anti-IDOR)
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

async function snapshotEphemeralTables(tenantId) {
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

function getFutureDateIso(daysAhead, targetDow = null) {
  const base = new Date();
  base.setUTCHours(12, 0, 0, 0);
  base.setUTCDate(base.getUTCDate() + daysAhead);
  if (targetDow !== null) {
    while (base.getUTCDay() !== targetDow) {
      base.setUTCDate(base.getUTCDate() + 1);
    }
  }
  return base.toISOString().slice(0, 10);
}

async function run() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  let tenantA = null;
  let tenantB = null;
  let userOwner = null;
  let serviceA = null;
  let serviceB = null;
  let profA = null;
  let profB = null;
  let guriBeforeSnapshot = null;
  let passed = 0;

  // Guarda referências originais para restaurar em finally
  const originalSendText = evolutionClient.sendTextMessage;
  const originalSendMedia = evolutionClient.sendMediaMessage;
  const originalSendAudio = evolutionClient.sendAudioMessage;
  const originalSendEmail = emailService.sendEmail;

  async function check(name, fn) {
    await fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  }

  try {
    console.log('\n🚀 Iniciando Suíte Completa das Etapas 2–5 (Admin Console + Runtime Effect)...\n');

    // Snapshot preventivo de desentupidora-guri (se existir no banco)
    const guriInitial = await prisma.tenant.findUnique({ where: { slug: 'desentupidora-guri' } });
    if (guriInitial) {
      guriBeforeSnapshot = {
        settings: guriInitial.settings,
        enabledModules: guriInitial.enabledModules,
        businessType: guriInitial.businessType,
        active: guriInitial.active
      };
    }

    // Cria 2 tenants isolados (Tenant A e Tenant B) + 1 usuário OWNER em Tenant A
    tenantA = await prisma.tenant.create({
      data: {
        slug: `s25-alpha-${runId}`,
        name: 'Alpha Servicos Teste',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify([
          'stock',
          'services',
          'sales',
          'appointments',
          'documents',
          'web_links',
          'crm',
          'prospecting'
        ]),
        settings: JSON.stringify({
          persona: {
            attendantName: 'Atendente Alpha',
            botIdentity: 'Identidade Preservada Alpha',
            discountHandoffMessage: 'Mensagem Desconto Preservada Alpha'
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
        slug: `s25-beta-${runId}`,
        name: 'Beta Clinica Isolada',
        segment: 'saude',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify([
          'stock',
          'services',
          'sales',
          'appointments',
          'documents',
          'web_links',
          'crm',
          'prospecting'
        ]),
        settings: JSON.stringify({
          persona: {
            attendantName: 'Beatriz Beta',
            tone: 'acolhedor e objetivo',
            useEmojis: true,
            forbiddenWords: ['palavra-beta-original']
          },
          agendaFeatures: {
            clientSelfBooking: true,
            manualAgenda: true,
            autoConfirmation: true,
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

    userOwner = await prisma.user.create({
      data: {
        name: 'Dono Alpha Teste',
        email: `owner-s25-${runId}@test.local`,
        passwordHash: 'not-used',
        role: 'USER'
      }
    });
    await prisma.tenantMember.create({
      data: { userId: userOwner.id, tenantId: tenantA.id, role: 'OWNER' }
    });

    serviceA = await prisma.serviceItem.create({
      data: {
        tenantId: tenantA.id,
        name: 'Manutencao Geral Alpha',
        durationMinutes: 30,
        price: 180,
        active: true
      }
    });
    serviceB = await prisma.serviceItem.create({
      data: {
        tenantId: tenantB.id,
        name: 'Consulta Beta Original',
        durationMinutes: 45,
        price: 220,
        active: true
      }
    });
    profA = await prisma.professional.create({
      data: {
        tenantId: tenantA.id,
        name: 'Tecnico Alpha 1',
        role: 'Tecnico',
        specialty: 'Geral',
        commissionPct: 25,
        active: true
      }
    });
    profB = await prisma.professional.create({
      data: {
        tenantId: tenantB.id,
        name: 'Doutora Beta Original',
        role: 'Especialista',
        specialty: 'Clinica',
        commissionPct: 35,
        active: true
      }
    });

    const ownerToken = authService.generateToken(userOwner);
    const forgedAdminToken = authService.generateToken({
      id: userOwner.id,
      email: userOwner.email,
      name: userOwner.name,
      role: 'SUPER_ADMIN' // sem tokenScope: 'super_admin' nem assinatura superAdmin!
    });
    const adminToken = superAdminService.generateSuperAdminToken({
      id: 'super-admin-s25',
      email: 'admin@neoxy.ai',
      name: 'Super Admin Suíte 2-5'
    });

    // =========================================================================
    // BLOCO 1: Auth & Anti-IDOR / Validação em TODAS as rotas das Etapas 2–5
    // =========================================================================
    await check('1. Auth (403 p/ token de empresa e forjado) + Anti-IDOR & validação em todas as rotas Etapas 2–5', async () => {
      const stageRoutes = [
        ['GET', `/api/admin/tenants/${tenantA.slug}/ai-behavior`],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/ai-behavior`, { tone: 'direto' }],
        ['POST', `/api/admin/tenants/${tenantA.slug}/test-chat`, { message: 'oi' }],
        ['GET', `/api/admin/tenants/${tenantA.slug}/modules`],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, { enabledModules: ['services'] }],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/whatsapp-capabilities`, { antiBan: true }],
        ['GET', `/api/admin/tenants/${tenantA.slug}/sales-config`],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/sales-config`, { fields: {} }],
        ['GET', `/api/admin/tenants/${tenantA.slug}/agenda`],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, { timezone: 'America/Sao_Paulo' }],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, { almostFullThresholdPct: 75 }],
        ['PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceA.id}`, { durationMinutes: 45 }],
        ['POST', `/api/admin/tenants/${tenantA.slug}/agenda/professionals`, { name: 'Intruso' }],
        ['DELETE', `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${profA.id}`]
      ];

      for (const [method, urlPath, body] of stageRoutes) {
        const resOwner = await httpJson(baseUrl, method, urlPath, ownerToken, body ?? null);
        assert.strictEqual(resOwner.status, 403, `OWNER deveria receber 403 em ${method} ${urlPath}, recebeu ${resOwner.status}`);

        const resForged = await httpJson(baseUrl, method, urlPath, forgedAdminToken, body ?? null);
        assert.strictEqual(resForged.status, 403, `Token forjado deveria receber 403 em ${method} ${urlPath}, recebeu ${resForged.status}`);
      }

      // Validações estritas (400 / 404)
      const thrLow = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, adminToken, {
        almostFullThresholdPct: 49
      });
      assert.strictEqual(thrLow.status, 400);

      const thrHigh = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, adminToken, {
        almostFullThresholdPct: 100
      });
      assert.strictEqual(thrHigh.status, 400);

      const fakeMod = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, adminToken, {
        enabledModules: ['services', 'fake_mod']
      });
      assert.strictEqual(fakeMod.status, 400);

      const invalidDate = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, adminToken, {
        exceptions: [{ date: '2026-02-30', type: 'closed', reason: 'Data impossivel' }]
      });
      assert.strictEqual(invalidDate.status, 400);

      const xssGreeting = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/ai-behavior`, adminToken, {
        greeting: '<script>alert(1)</script>Ola'
      });
      assert.strictEqual(xssGreeting.status, 400);

      const xssSalesLabel = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/sales-config`, adminToken, {
        fields: { cpfCnpj: { enabled: true, required: false, label: '<script>xss</script>' } }
      });
      assert.strictEqual(xssSalesLabel.status, 400);

      // Anti-IDOR cruzado: IDs de serviço e profissional do Tenant B enviados no slug do Tenant A
      const idorSvc = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceB.id}`,
        adminToken,
        { durationMinutes: 120 }
      );
      assert.strictEqual(idorSvc.status, 404);

      const idorProfUpsert = await httpJson(
        baseUrl,
        'POST',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals`,
        adminToken,
        { id: profB.id, name: 'Sequestrado' }
      );
      assert.strictEqual(idorProfUpsert.status, 404);

      const idorProfDel = await httpJson(
        baseUrl,
        'DELETE',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${profB.id}`,
        adminToken
      );
      assert.strictEqual(idorProfDel.status, 404);

      // Garante que Tenant B permanece intacto
      const checkSvcB = await prisma.serviceItem.findUnique({ where: { id: serviceB.id } });
      const checkProfB = await prisma.professional.findUnique({ where: { id: profB.id } });
      assert.strictEqual(checkSvcB.durationMinutes, 45);
      assert.strictEqual(checkProfB.name, 'Doutora Beta Original');
    });

    // =========================================================================
    // BLOCO 2: Etapa 2 — Runtime Effect do Comportamento da IA & Test Chat Efêmero
    // =========================================================================
    await check('2. Etapa 2 altera promptFactory só no Tenant A, executa test-chat determinístico com 0 writes/0 envios e grava AuditLog', async () => {
      const behaviorUpdate = {
        attendantName: 'Lucas Consultor Alpha',
        tone: 'objetivo, cordial e tecnico sem jargoes',
        greeting: 'Oi! Aqui e o Lucas da Alpha, como posso te ajudar agora?',
        useEmojis: false,
        serviceHoursNote: 'Plantao emergencial 24h via equipe tecnica.',
        afterHoursBehavior: 'custom_message',
        afterHoursMessage: 'Estamos fora do horario comercial agora, mas ja anotei seu contato para retorno as 08h.',
        instructions: 'Sempre confirme o bairro do atendimento antes de encerrar a triagem.',
        handoffRules: 'Encaminhar imediatamente quando o cliente citar contrato corporativo.',
        handoffTriggers: ['contrato anual', 'urgencia maxima'],
        forbiddenWords: ['descontinho-proibido', 'termo-vetado-alpha']
      };

      const patchRes = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/ai-behavior`,
        adminToken,
        behaviorUpdate
      );
      assert.strictEqual(patchRes.status, 200);
      assert.strictEqual(patchRes.json.behavior.attendantName, 'Lucas Consultor Alpha');
      assert.strictEqual(patchRes.json.behavior.useEmojis, false);

      // Preservação de sub-chaves irmãs em persona
      const freshA = await tenantService.getTenantBySlug(tenantA.slug);
      const freshB = await tenantService.getTenantBySlug(tenantB.slug);
      assert.strictEqual(freshA.parsedSettings.persona.botIdentity, 'Identidade Preservada Alpha');
      assert.strictEqual(freshA.parsedSettings.persona.discountHandoffMessage, 'Mensagem Desconto Preservada Alpha');

      // Runtime effect no promptFactory: Tenant A reflete tudo, Tenant B intacto
      const sysPromptA = promptFactory.buildSystemPrompt(freshA);
      const sysPromptB = promptFactory.buildSystemPrompt(freshB);

      assert.ok(sysPromptA.includes('Lucas Consultor Alpha'));
      assert.ok(sysPromptA.includes('objetivo, cordial e tecnico sem jargoes'));
      assert.ok(sysPromptA.includes('Oi! Aqui e o Lucas da Alpha, como posso te ajudar agora?'));
      assert.ok(sysPromptA.includes('NÃO use emojis nas respostas ao cliente'));
      assert.ok(sysPromptA.includes('Plantao emergencial 24h via equipe tecnica.'));
      assert.ok(sysPromptA.includes('Estamos fora do horario comercial agora, mas ja anotei seu contato para retorno as 08h.'));
      assert.ok(sysPromptA.includes('Sempre confirme o bairro do atendimento antes de encerrar a triagem.'));
      assert.ok(sysPromptA.includes('Encaminhar imediatamente quando o cliente citar contrato corporativo.'));
      assert.ok(sysPromptA.includes('contrato anual, urgencia maxima'));
      assert.ok(sysPromptA.includes('descontinho-proibido, termo-vetado-alpha'));

      assert.ok(!sysPromptB.includes('Lucas Consultor Alpha'));
      assert.ok(!sysPromptB.includes('termo-vetado-alpha'));
      assert.ok(sysPromptB.includes('Beatriz Beta'));
      assert.ok(sysPromptB.includes('palavra-beta-original'));

      // Verifica buildSessionPrompt em horário FECHADO (usando clone com todas as datas fechadas p/ determinismo independente da hora local)
      const closedTodayClone = {
        ...freshA,
        parsedSettings: {
          ...freshA.parsedSettings,
          businessHours: {
            timezone: 'America/Sao_Paulo',
            schedule: { '0': [], '1': [], '2': [], '3': [], '4': [], '5': [], '6': [] },
            exceptions: []
          }
        }
      };
      const sessionClosedPrompt = promptFactory.buildSessionPrompt(closedTodayClone, [], [], false, [], '');
      assert.ok(
        sessionClosedPrompt.includes('Estamos fora do horario comercial agora, mas ja anotei seu contato para retorno as 08h.'),
        'buildSessionPrompt deveria incluir afterHoursMessage quando FECHADA'
      );

      // Spy de envio WhatsApp e Email para comprovar 0 envios reais
      let outboundCalls = 0;
      evolutionClient.sendTextMessage = async () => {
        outboundCalls += 1;
        return { mocked: true };
      };
      evolutionClient.sendMediaMessage = async () => {
        outboundCalls += 1;
        return { mocked: true };
      };
      evolutionClient.sendAudioMessage = async () => {
        outboundCalls += 1;
        return { mocked: true };
      };
      emailService.sendEmail = async () => {
        outboundCalls += 1;
        return { mocked: true };
      };

      // Stub determinístico do modelo via aiService.setModelFactory
      let capturedRounds = [];
      aiService.setModelFactory(() => ({
        generateContent: async (req) => {
          const roundIdx = capturedRounds.length;
          capturedRounds.push({
            systemText: req?.systemInstruction?.parts?.[0]?.text || '',
            contents: req?.contents || [],
            toolNames: req?.tools?.[0]?.functionDeclarations?.map((d) => d.name) || []
          });
          if (roundIdx === 0) {
            // Rodada 0: dispara tool call criar_orcamento (em APPROVAL)
            return {
              response: {
                functionCalls: () => [
                  {
                    name: 'criar_orcamento',
                    args: {
                      customerName: 'Cliente Simulado Alpha',
                      address: 'Rua Teste 123, Centro',
                      serviceDescription: 'Manutencao Geral Alpha'
                    }
                  }
                ],
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          functionCall: {
                            name: 'criar_orcamento',
                            args: {
                              customerName: 'Cliente Simulado Alpha',
                              address: 'Rua Teste 123, Centro',
                              serviceDescription: 'Manutencao Geral Alpha'
                            }
                          }
                        }
                      ]
                    }
                  }
                ],
                text: () => ''
              }
            };
          }
          // Rodada 1: devolve resposta com tags [TRIAGE_DATA] e [HANDOFF] e [SENTIMENT:POSITIVE]
          return {
            response: {
              functionCalls: () => [],
              text: () =>
                'Perfeito! Anotei os dados do orçamento e passei para a equipe analisar. ' +
                '[TRIAGE_DATA:{"customerName":"Cliente Simulado Alpha","address":"Rua Teste 123, Centro","serviceRequested":"Manutencao Geral Alpha","summary":"Solicitou orcamento"}] ' +
                '[SENTIMENT:POSITIVE] [HANDOFF]'
            }
          };
        }
      }));

      // Snapshot de TODAS as tabelas que não podem sofrer escrita no test-chat efêmero
      const countsBefore = await snapshotEphemeralTables(tenantA.id);

      const simRes = await httpJson(baseUrl, 'POST', `/api/admin/tenants/${tenantA.slug}/test-chat`, adminToken, {
        message: 'Quero um orcamento para manutencao hoje no Centro.',
        customerPhone: '5551999887766',
        customerName: 'Cliente Simulado Alpha',
        history: [
          { role: 'user', content: 'Oi, tudo bem?' },
          { role: 'model', content: 'Oi! Tudo certo, como posso ajudar?' }
        ],
        draftBehavior: {
          attendantName: 'Lucas Rascunho Memoria',
          instructions: 'INSTRUCAO_RASCUNHO_MEMORIA_UNICA'
        }
      });

      assert.strictEqual(simRes.status, 200);
      assert.strictEqual(simRes.json.ephemeral, true);
      assert.ok(simRes.json.replyText.includes('Anotei os dados'));
      assert.strictEqual(simRes.json.appliedBehavior.attendantName, 'Lucas Rascunho Memoria');
      assert.ok(Array.isArray(simRes.json.toolsEvaluated.declared));
      assert.ok(simRes.json.toolsEvaluated.declared.includes('criar_orcamento'));
      assert.strictEqual(simRes.json.toolsEvaluated.executed.length, 1);
      assert.strictEqual(simRes.json.toolsEvaluated.executed[0].name, 'criar_orcamento');
      assert.strictEqual(simRes.json.toolsEvaluated.executed[0].result.pendingApproval, true);
      assert.strictEqual(simRes.json.toolsEvaluated.executed[0].result.simulated, true);
      assert.strictEqual(simRes.json.simulatedTags.isHandoff, true);
      assert.strictEqual(simRes.json.simulatedTags.sentiment, 'POSITIVE');
      assert.strictEqual(simRes.json.simulatedTags.triageData?.customerName, 'Cliente Simulado Alpha');
      assert.ok(
        Array.isArray(simRes.json.simulatedTags.simulatedActions) &&
          simRes.json.simulatedTags.simulatedActions.some((a) => a.simulated === true && a.tool === 'criar_orcamento')
      );

      // Confirma que o modelo recebeu o draftBehavior e o histórico em memória
      assert.ok(capturedRounds.length >= 2);
      assert.ok(capturedRounds[0].systemText.includes('Lucas Rascunho Memoria'));
      assert.ok(capturedRounds[0].systemText.includes('INSTRUCAO_RASCUNHO_MEMORIA_UNICA'));
      assert.ok(capturedRounds[0].contents.some((c) => c.parts?.some((p) => p.text?.includes('Oi, tudo bem?'))));

      // Confirma que draftBehavior NÃO vazou para o banco
      const afterSimTenant = await tenantService.getTenantBySlug(tenantA.slug);
      assert.strictEqual(afterSimTenant.parsedSettings.persona.attendantName, 'Lucas Consultor Alpha');

      // Confirma 0 gravações no banco e 0 envios externos
      const countsAfter = await snapshotEphemeralTables(tenantA.id);
      assert.deepStrictEqual(countsAfter, countsBefore, 'test-chat efêmero NÃO pode gravar nenhum registro no banco');
      assert.strictEqual(outboundCalls, 0, 'test-chat efêmero NÃO pode disparar WhatsApp nem e-mail');

      // 2º turno efêmero: valida blockedTools quando uma ferramenta/tag está bloqueada (sem gravar AI_TOOL_BLOCKED)
      await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/ai-tools`, adminToken, {
        policies: { create_sale: 'OFF' }
      });
      const countsBeforeBlocked = await snapshotEphemeralTables(tenantA.id);
      let blockedRound = 0;
      aiService.setModelFactory(() => ({
        generateContent: async () => {
          blockedRound += 1;
          if (blockedRound === 1) {
            return {
              response: {
                functionCalls: () => [
                  { name: 'criar_venda', args: { customerName: 'Cliente Teste', totalAmount: 100 } }
                ],
                candidates: [
                  {
                    content: {
                      parts: [{ functionCall: { name: 'criar_venda', args: { customerName: 'Cliente Teste', totalAmount: 100 } } }]
                    }
                  }
                ],
                text: () => ''
              }
            };
          }
          return {
            response: {
              functionCalls: () => [],
              text: () => 'Encaminhei para a equipe verificar o fechamento com voce.'
            }
          };
        }
      }));
      const blockedSimRes = await httpJson(baseUrl, 'POST', `/api/admin/tenants/${tenantA.slug}/test-chat`, adminToken, {
        message: 'Quero fechar a venda agora',
        customerPhone: '5551999887766',
        customerName: 'Cliente Simulado Alpha'
      });
      assert.strictEqual(blockedSimRes.status, 200);
      assert.strictEqual(blockedSimRes.json.ephemeral, true);
      assert.ok(blockedSimRes.json.blockedTools.includes('criar_venda'));
      const countsAfterBlocked = await snapshotEphemeralTables(tenantA.id);
      assert.deepStrictEqual(countsAfterBlocked, countsBeforeBlocked, 'test-chat com blockedTool não pode gravar AI_TOOL_BLOCKED no banco');

      // Restaura create_sale para APPROVAL para os blocos seguintes
      await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/ai-tools`, adminToken, {
        policies: { create_sale: 'APPROVAL' }
      });
      aiService.setModelFactory(null);

      // AuditLog ADMIN_UPDATE_AI_BEHAVIOR
      const auditRows = await prisma.auditLog.findMany({
        where: { tenantId: tenantA.id, action: 'ADMIN_UPDATE_AI_BEHAVIOR' },
        orderBy: { createdAt: 'desc' }
      });
      assert.ok(auditRows.length >= 1);
      const latestAfter = JSON.parse(auditRows[0].afterJson || '{}');
      assert.strictEqual(latestAfter.attendantName, 'Lucas Consultor Alpha');
      assert.ok(auditRows[0].beforeJson);
    });

    // =========================================================================
    // BLOCO 3: Etapa 3 — Módulos, Cascata de Ferramentas & WhatsApp Capabilities
    // =========================================================================
    await check('3. Etapa 3 desativa módulos com cascata real (políticas, declarações inclusive staff, execução), restaura ao reativar e isola WhatsApp Capabilities', async () => {
      // Desativa appointments e sales no Tenant A
      const modRes1 = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, adminToken, {
        enabledModules: ['services', 'stock', 'documents', 'web_links', 'crm', 'prospecting']
      });
      assert.strictEqual(modRes1.status, 200);
      assert.strictEqual(modRes1.json.effectivePolicies.manage_appointments, 'OFF');
      assert.strictEqual(modRes1.json.effectivePolicies.send_appointment_confirmation, 'OFF');
      assert.strictEqual(modRes1.json.effectivePolicies.query_availability, 'OFF');
      assert.strictEqual(modRes1.json.effectivePolicies.create_quote, 'OFF');
      assert.strictEqual(modRes1.json.effectivePolicies.create_sale, 'OFF');
      assert.strictEqual(modRes1.json.details.manage_appointments.blockedByModule, true);
      assert.strictEqual(modRes1.json.details.create_quote.blockedByModule, true);

      const freshA1 = await tenantService.getTenantBySlug(tenantA.slug);
      const freshB1 = await tenantService.getTenantBySlug(tenantB.slug);

      // Tenant A: declarações omitem agenda e vendas (mesmo com isAgendaStaff: true!)
      const declsCustomer = aiToolsService.getToolDeclarations(freshA1, { isAgendaStaff: false });
      const declsStaff = aiToolsService.getToolDeclarations(freshA1, { isAgendaStaff: true });
      for (const decls of [declsCustomer, declsStaff]) {
        assert.ok(!decls.some((d) => d.name === 'agendar_servico'));
        assert.ok(!decls.some((d) => d.name === 'verificar_disponibilidade_dia'));
        assert.ok(!decls.some((d) => d.name === 'criar_orcamento'));
        assert.ok(!decls.some((d) => d.name === 'enviar_orcamento_pdf'));
        assert.ok(decls.some((d) => d.name === 'transferir_para_humano'));
      }

      // Tenant A: executeToolCall bloqueia com { blocked: true }
      const execBlockedAppt = await aiToolsService.executeToolCall(
        'agendar_servico',
        { serviceName: 'Manutencao Geral Alpha', date: getFutureDateIso(5, 1), time: '10:00' },
        { tenant: freshA1, customerPhone: '5551988001122', customerName: 'Teste Cascata' }
      );
      assert.strictEqual(execBlockedAppt.blocked, true);

      const execBlockedQuote = await aiToolsService.executeToolCall(
        'criar_orcamento',
        { customerName: 'Teste Cascata', serviceDescription: 'Manutencao' },
        { tenant: freshA1, customerPhone: '5551988001122', customerName: 'Teste Cascata' }
      );
      assert.strictEqual(execBlockedQuote.blocked, true);

      // Tenant B permanece 100% ativo
      const effB = toolGovernanceService.resolveEffectiveToolPolicies(freshB1);
      assert.strictEqual(effB.effective.manage_appointments, 'DIRECT');
      assert.strictEqual(effB.effective.create_quote, 'DIRECT');
      const declsB = aiToolsService.getToolDeclarations(freshB1, { isAgendaStaff: false });
      assert.ok(declsB.some((d) => d.name === 'agendar_servico'));
      assert.ok(declsB.some((d) => d.name === 'criar_orcamento'));

      // Desativa prospecting, documents, services e stock
      const modRes2 = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, adminToken, {
        enabledModules: ['crm', 'web_links']
      });
      assert.strictEqual(modRes2.status, 200);
      assert.strictEqual(modRes2.json.effectivePolicies.send_billing, 'OFF');
      assert.strictEqual(modRes2.json.effectivePolicies.query_catalog_prices, 'OFF');

      const freshA2 = await tenantService.getTenantBySlug(tenantA.slug);
      const declsMinimal = aiToolsService.getToolDeclarations(freshA2, {
        isAgendaStaff: false,
        activeProspectLead: { id: 'lead-sim-1' }
      });
      assert.ok(!declsMinimal.some((d) => d.name === 'classificar_lead_prospeccao'));
      assert.ok(!declsMinimal.some((d) => d.name === 'consultar_catalogo_estoque'));
      assert.ok(!declsMinimal.some((d) => d.name === 'enviar_documentos_cobranca'));

      const blockedProspect = await aiToolsService.executeToolCall(
        'classificar_lead_prospeccao',
        { stage: 'INTERESTED', summary: 'Interessado' },
        { tenant: freshA2, customerPhone: '5551988001122', activeProspectLead: { id: 'lead-sim-1' } }
      );
      assert.strictEqual(blockedProspect.blocked, true);

      const blockedStock = await aiToolsService.executeToolCall(
        'consultar_catalogo_estoque',
        { query: 'cano' },
        { tenant: freshA2, customerPhone: '5551988001122' }
      );
      assert.strictEqual(blockedStock.blocked, true);

      const blockedBilling = await aiToolsService.executeToolCall(
        'enviar_documentos_cobranca',
        { query: 'boleto' },
        { tenant: freshA2, customerPhone: '5551988001122' }
      );
      assert.strictEqual(blockedBilling.blocked, true);

      // Reativa todos os módulos -> políticas armazenadas (DIRECT/APPROVAL/ON) restauram imediatamente
      const restoreRes = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/modules`, adminToken, {
        enabledModules: ['stock', 'services', 'sales', 'appointments', 'documents', 'web_links', 'crm', 'prospecting']
      });
      assert.strictEqual(restoreRes.status, 200);
      assert.strictEqual(restoreRes.json.effectivePolicies.manage_appointments, 'DIRECT');
      assert.strictEqual(restoreRes.json.effectivePolicies.create_quote, 'APPROVAL');
      assert.strictEqual(restoreRes.json.effectivePolicies.send_billing, 'APPROVAL');
      assert.strictEqual(restoreRes.json.effectivePolicies.query_catalog_prices, 'ON');

      const restoredA = await tenantService.getTenantBySlug(tenantA.slug);
      const declsRestored = aiToolsService.getToolDeclarations(restoredA, {
        isAgendaStaff: false,
        activeProspectLead: { id: 'lead-sim-1' }
      });
      assert.ok(declsRestored.some((d) => d.name === 'agendar_servico'));
      assert.ok(declsRestored.some((d) => d.name === 'criar_orcamento'));
      assert.ok(declsRestored.some((d) => d.name === 'classificar_lead_prospeccao'));
      assert.ok(declsRestored.some((d) => d.name === 'consultar_catalogo_estoque'));

      // WhatsApp capabilities por tenant
      const capRes = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/whatsapp-capabilities`,
        adminToken,
        {
          audioUnderstanding: false,
          polls: false,
          catalogMediaSend: false
        }
      );
      assert.strictEqual(capRes.status, 200);
      const capsA = tenantService.getTenantWhatsAppCapabilities(await tenantService.getTenantBySlug(tenantA.slug));
      const capsB = tenantService.getTenantWhatsAppCapabilities(await tenantService.getTenantBySlug(tenantB.slug));
      assert.strictEqual(capsA.audioUnderstanding, false);
      assert.strictEqual(capsA.polls, false);
      assert.strictEqual(capsA.catalogMediaSend, false);
      assert.strictEqual(capsB.audioUnderstanding, true);

      // AuditLogs Etapa 3
      const modAudits = await prisma.auditLog.findMany({
        where: { tenantId: tenantA.id, action: 'ADMIN_UPDATE_MODULES' }
      });
      const capAudits = await prisma.auditLog.findMany({
        where: { tenantId: tenantA.id, action: 'ADMIN_UPDATE_WHATSAPP_CAPABILITIES' }
      });
      assert.ok(modAudits.length >= 3);
      assert.ok(capAudits.length >= 1);
      assert.ok(modAudits[0].beforeJson && modAudits[0].afterJson);
      assert.ok(capAudits[0].beforeJson && capAudits[0].afterJson);
    });

    // =========================================================================
    // BLOCO 4: Etapa 4 — Campos de Orçamento/Vendas, Prompt & Retrocompatibilidade
    // =========================================================================
    await check('4. Etapa 4 persiste campos customizados/padrão (sem hidden), injeta aiQuestion condicionalmente, preserva SalesQuote e grava AuditLog', async () => {
      // Semente de SalesQuote pré-existente com customFieldsData
      const existingQuote = await prisma.salesQuote.create({
        data: {
          tenantId: tenantA.id,
          codeNumber: 1,
          code: '#0001',
          status: 'IN_PROGRESS',
          quoteDate: '2026-12-20',
          customerName: 'Empresa Antiga Preservada',
          customerPhone: '5551987654321',
          totalAmount: 950,
          paymentMethod: 'PIX',
          customFieldsData: JSON.stringify({
            campo_legado: 'valor-intacto-123',
            cf_turno: 'Manha'
          })
        }
      });

      const currentCfgRes = await httpJson(baseUrl, 'GET', `/api/admin/tenants/${tenantA.slug}/sales-config`, adminToken);
      assert.strictEqual(currentCfgRes.status, 200);
      const baseCfg = currentCfgRes.json.salesQuoteConfig;

      const updatedPayload = {
        ...baseCfg,
        includePhotoAttachmentsInPdf: true,
        fields: {
          ...baseCfg.fields,
          email: {
            ...baseCfg.fields.email,
            enabled: false
          },
          cpfCnpj: {
            ...baseCfg.fields.cpfCnpj,
            enabled: true,
            required: true,
            label: 'Documento Fiscal (CPF/CNPJ)',
            order: 15,
            width: 'half',
            aiQuestion: 'Pergunte o CPF ou CNPJ para emissao do orcamento formal.'
          },
          paymentMethod: {
            ...baseCfg.fields.paymentMethod,
            enabled: true,
            required: true,
            order: 25,
            width: 'half',
            options: ['A definir', 'PIX', 'Cartão de Crédito', 'Parcelado 3x Carne Alpha'],
            aiQuestion: 'Confirme como prefere realizar o pagamento.'
          },
          referralSource: {
            ...baseCfg.fields.referralSource,
            enabled: true,
            options: ['Google', 'Indicação VIP', 'Evento Local']
          }
        },
        customFields: [
          {
            id: 'cf_acesso',
            label: 'Tipo de Acesso no Local',
            tab: 'service',
            type: 'select',
            enabled: true,
            order: 5,
            width: 'third',
            required: true,
            options: ['Terreo', 'Subsolo', 'Condominio com Portaria'],
            showInPdf: true,
            aiQuestion: 'Qual o tipo de acesso no local (terreo, subsolo ou portaria)?'
          }
        ]
      };

      const patchSalesRes = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/sales-config`,
        adminToken,
        updatedPayload
      );
      assert.strictEqual(patchSalesRes.status, 200);

      const freshA = await tenantService.getTenantBySlug(tenantA.slug);
      const freshB = await tenantService.getTenantBySlug(tenantB.slug);
      const cfgA = salesService.getSalesQuoteConfig(freshA);
      const cfgB = salesService.getSalesQuoteConfig(freshB);

      // Padronização exclusiva em enabled (sem duplicação com hidden)
      assert.strictEqual(cfgA.fields.email.enabled, false);
      assert.strictEqual(Object.prototype.hasOwnProperty.call(cfgA.fields.email, 'hidden'), false);
      assert.strictEqual(cfgA.fields.cpfCnpj.label, 'Documento Fiscal (CPF/CNPJ)');
      assert.strictEqual(cfgA.fields.cpfCnpj.width, 'half');
      assert.strictEqual(cfgA.fields.cpfCnpj.order, 15);
      assert.strictEqual(cfgA.fields.cpfCnpj.required, true);
      assert.ok(cfgA.fields.paymentMethod.options.includes('Parcelado 3x Carne Alpha'));
      assert.deepStrictEqual(cfgA.fields.referralSource.options, ['Google', 'Indicação VIP', 'Evento Local']);
      assert.strictEqual(cfgA.customFields.length, 1);
      assert.strictEqual(cfgA.customFields[0].width, 'third');
      assert.strictEqual(cfgA.customFields[0].order, 5);
      assert.strictEqual(cfgA.customFields[0].required, true);

      // Tenant B inalterado
      assert.strictEqual(cfgB.fields.email.enabled, true);
      assert.strictEqual(cfgB.fields.cpfCnpj.label, 'CPF/CNPJ');
      assert.strictEqual(cfgB.customFields.length, 0);

      // Preservação integral do SalesQuote pré-existente e customFieldsData
      const preservedQuote = await salesService.getSalesQuoteById(tenantA.id, existingQuote.id);
      assert.ok(preservedQuote);
      assert.strictEqual(preservedQuote.customerName, 'Empresa Antiga Preservada');
      assert.strictEqual(preservedQuote.customFieldsData.campo_legado, 'valor-intacto-123');
      assert.strictEqual(preservedQuote.customFieldsData.cf_turno, 'Manha');

      // Injeção de aiQuestion no prompt quando create_quote = APPROVAL ou DIRECT
      const promptWithApproval = promptFactory.buildSystemPrompt(freshA);
      assert.ok(promptWithApproval.includes('PERGUNTAS PARA COLETA DE ORÇAMENTO'));
      assert.ok(promptWithApproval.includes('Qual o tipo de acesso no local (terreo, subsolo ou portaria)?'));
      assert.ok(promptWithApproval.includes('Pergunte o CPF ou CNPJ para emissao do orcamento formal.'));
      assert.ok(promptWithApproval.includes('Parcelado 3x Carne Alpha'));

      const directClone = {
        ...freshA,
        parsedSettings: {
          ...freshA.parsedSettings,
          aiToolPolicies: {
            ...freshA.parsedSettings.aiToolPolicies,
            create_quote: 'DIRECT'
          }
        }
      };
      const promptWithDirect = promptFactory.buildSystemPrompt(directClone);
      assert.ok(promptWithDirect.includes('PERGUNTAS PARA COLETA DE ORÇAMENTO'));
      assert.ok(promptWithDirect.includes('Qual o tipo de acesso no local (terreo, subsolo ou portaria)?'));

      // Custom paymentMethod option é aceita e preservada ao criar novo orçamento
      const customPayQuote = await salesService.createOrUpdateSalesQuote(tenantA.id, freshA, {
        customerName: 'Cliente Pagamento Custom',
        customerPhone: '5551988110099',
        totalAmount: 500,
        paymentMethod: 'Parcelado 3x Carne Alpha'
      });
      assert.strictEqual(customPayQuote.paymentMethod, 'Parcelado 3x Carne Alpha');

      // Quando create_quote === 'OFF', omite aiQuestion do prompt
      const offClone = {
        ...freshA,
        parsedSettings: {
          ...freshA.parsedSettings,
          aiToolPolicies: {
            ...freshA.parsedSettings.aiToolPolicies,
            create_quote: 'OFF'
          }
        }
      };
      const promptWithOff = promptFactory.buildSystemPrompt(offClone);
      assert.ok(!promptWithOff.includes('PERGUNTAS PARA COLETA DE ORÇAMENTO'));
      assert.ok(!promptWithOff.includes('Qual o tipo de acesso no local'));

      // Quando módulo 'sales' está desativado, omite aiQuestion mesmo se stored policy = DIRECT
      const noSalesClone = {
        ...freshA,
        parsedModules: freshA.parsedModules.filter((m) => m !== 'sales'),
        parsedSettings: {
          ...freshA.parsedSettings,
          aiToolPolicies: {
            ...freshA.parsedSettings.aiToolPolicies,
            create_quote: 'DIRECT'
          }
        }
      };
      const promptWithoutSales = promptFactory.buildSystemPrompt(noSalesClone);
      assert.ok(!promptWithoutSales.includes('PERGUNTAS PARA COLETA DE ORÇAMENTO'));

      // AuditLog ADMIN_UPDATE_SALES_FIELDS
      const salesAudits = await prisma.auditLog.findMany({
        where: { tenantId: tenantA.id, action: 'ADMIN_UPDATE_SALES_FIELDS' }
      });
      assert.ok(salesAudits.length >= 1);
      assert.ok(salesAudits[0].beforeJson && salesAudits[0].afterJson);
    });

    // =========================================================================
    // BLOCO 5: Etapa 5 — Agenda (Horários, Exceções, Serviço, Profissionais, Limiar)
    // =========================================================================
    await check('5. Etapa 5 atualiza horários/exceções/serviço/profissionais/limiar com efeito imediato em getDayScheduleMeta/getDayAvailability e isola Tenant B', async () => {
      const workDate = getFutureDateIso(14, 2); // Terça-feira futura (dia '2')
      const holidayClosedDate = getFutureDateIso(21, 3); // Quarta-feira futura
      const specialHoursDate = getFutureDateIso(28, 4); // Quinta-feira futura

      // 5.1 Atualiza horário comercial + exceções (feriado fechado + horário especial)
      const hoursRes = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/hours`, adminToken, {
        timezone: 'America/Sao_Paulo',
        autoNationalHolidays: false,
        schedule: {
          '0': [],
          '1': [{ start: '08:00', end: '12:00' }],
          '2': [{ start: '08:00', end: '12:00' }], // 240 min de expediente na terça
          '3': [{ start: '08:00', end: '18:00' }],
          '4': [{ start: '08:00', end: '18:00' }],
          '5': [{ start: '08:00', end: '18:00' }],
          '6': []
        },
        exceptions: [
          {
            date: holidayClosedDate,
            type: 'closed',
            reason: 'Feriado Municipal Alpha',
            returnDate: 'proximo dia util'
          },
          {
            date: specialHoursDate,
            type: 'horario_especial',
            reason: 'Plantao Especial Alpha',
            specialHours: { open: '10:00', close: '14:00' }
          }
        ]
      });
      assert.strictEqual(hoursRes.status, 200);

      // 5.2 Atualiza duração padrão do ServiceItem no Tenant A (30 -> 90 min)
      const svcRes = await httpJson(
        baseUrl,
        'PATCH',
        `/api/admin/tenants/${tenantA.slug}/agenda/services/${serviceA.id}`,
        adminToken,
        { durationMinutes: 90 }
      );
      assert.strictEqual(svcRes.status, 200);
      assert.strictEqual(svcRes.json.service.durationMinutes, 90);

      // 5.3 Atualiza threshold "Quase cheio" para 60%
      const thrRes = await httpJson(baseUrl, 'PATCH', `/api/admin/tenants/${tenantA.slug}/agenda/threshold`, adminToken, {
        almostFullThresholdPct: 60
      });
      assert.strictEqual(thrRes.status, 200);
      assert.strictEqual(thrRes.json.agendaFeatures.almostFullThresholdPct, 60);

      // 5.4 CRUD completo de profissional (cria 2º ativo -> edita -> exclui)
      const profCreateRes = await httpJson(
        baseUrl,
        'POST',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals`,
        adminToken,
        {
          name: 'Tecnico Alpha 2',
          role: 'Especialista',
          specialty: 'Hidraulica',
          phone: '5551991112233',
          commissionPct: 40,
          active: true
        }
      );
      assert.strictEqual(profCreateRes.status, 200);
      const prof2Id = profCreateRes.json.professional.id;

      // Com 2 profissionais ativos, capacidade na terça (08:00-12:00 = 240min * 2 = 480min)
      let freshA = await tenantService.getTenantBySlug(tenantA.slug);
      const metaClosed = agendaService.getDayScheduleMeta(freshA, holidayClosedDate);
      assert.strictEqual(metaClosed.isOpen, false);
      assert.strictEqual(metaClosed.source, 'exception_closed');
      assert.strictEqual(metaClosed.reason, 'Feriado Municipal Alpha');

      const metaSpecial = agendaService.getDayScheduleMeta(freshA, specialHoursDate);
      assert.strictEqual(metaSpecial.isOpen, true);
      assert.strictEqual(metaSpecial.source, 'exception_special');
      assert.deepStrictEqual(metaSpecial.periods, [{ open: '10:00', close: '14:00' }]);

      // Edita o 2º profissional antes de excluí-lo
      const profUpdateRes = await httpJson(
        baseUrl,
        'POST',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals`,
        adminToken,
        {
          id: prof2Id,
          name: 'Tecnico Alpha 2 Atualizado',
          commissionPct: 45,
          active: true
        }
      );
      assert.strictEqual(profUpdateRes.status, 200);
      assert.strictEqual(profUpdateRes.json.professional.name, 'Tecnico Alpha 2 Atualizado');

      const availWith2Profs = await agendaService.getDayAvailability(freshA, workDate, { serviceId: serviceA.id });
      assert.strictEqual(availWith2Profs.activeProfessionalsCount, 2);
      assert.strictEqual(availWith2Profs.totalCapacityMinutes, 480);
      assert.strictEqual(availWith2Profs.durationMinutes, 90);
      assert.strictEqual(availWith2Profs.almostFullThresholdPct, 60);

      // Exclui o 2º profissional -> capacidade volta para 1 profissional (240 min)
      const profDelRes = await httpJson(
        baseUrl,
        'DELETE',
        `/api/admin/tenants/${tenantA.slug}/agenda/professionals/${prof2Id}`,
        adminToken
      );
      assert.strictEqual(profDelRes.status, 200);

      // Cria 1 agendamento de 150 min (150/240 = 62.5% -> 63% >= 60% threshold!) na terça
      const [y, m, d] = workDate.split('-').map(Number);
      const apptTime = agendaService.buildDateInTimeZone(y, m, d, 8, 0, 'America/Sao_Paulo');
      await prisma.appointment.create({
        data: {
          tenantId: tenantA.id,
          serviceId: serviceA.id,
          professionalId: profA.id,
          title: 'Visita Longa Teste',
          customerName: 'Cliente Ocupacao',
          customerPhone: '5551988776655',
          scheduledAt: apptTime,
          agreedDuration: 150,
          status: 'CONFIRMED',
          confirmationStatus: 'CONFIRMED'
        }
      });

      freshA = await tenantService.getTenantBySlug(tenantA.slug);
      const availA = await agendaService.getDayAvailability(freshA, workDate, { serviceId: serviceA.id });
      assert.strictEqual(availA.activeProfessionalsCount, 1);
      assert.strictEqual(availA.totalCapacityMinutes, 240);
      assert.strictEqual(availA.bookedMinutes, 150);
      assert.strictEqual(availA.occupancyPct, 63);
      assert.strictEqual(availA.almostFullThresholdPct, 60);
      assert.strictEqual(availA.status, 'almost_full');
      assert.strictEqual(availA.durationMinutes, 90);
      // Como 08:00-10:30 está ocupado e fecha às 12:00 (90 min disponíveis: 10:30-12:00), só 10:30 cabe 90min!
      assert.ok(availA.availableTimes.includes('10:30'));
      assert.ok(!availA.availableTimes.includes('11:00'));

      // Tenant B completamente inalterado (horário 09:00-17:00, sem exceções, threshold 85%, duração 45min)
      const freshB = await tenantService.getTenantBySlug(tenantB.slug);
      const metaClosedB = agendaService.getDayScheduleMeta(freshB, holidayClosedDate);
      assert.strictEqual(metaClosedB.isOpen, true);
      assert.strictEqual(metaClosedB.source, 'weekly_schedule');

      const availB = await agendaService.getDayAvailability(freshB, workDate, { serviceId: serviceB.id });
      assert.strictEqual(availB.durationMinutes, 45);
      assert.strictEqual(availB.almostFullThresholdPct, 85);
      assert.strictEqual(availB.bookedMinutes, 0);
      assert.strictEqual(availB.status, 'available');

      // AuditLogs Etapa 5
      const expectedActions = [
        'ADMIN_UPDATE_AGENDA_HOURS',
        'ADMIN_UPDATE_SERVICE_DURATION',
        'ADMIN_UPDATE_AGENDA_THRESHOLD',
        'ADMIN_UPSERT_PROFESSIONAL',
        'ADMIN_DELETE_PROFESSIONAL'
      ];
      for (const action of expectedActions) {
        const logs = await prisma.auditLog.findMany({ where: { tenantId: tenantA.id, action } });
        assert.ok(logs.length >= 1, `Esperado AuditLog ${action} para Tenant A`);
      }

      // Verifica que desentupidora-guri não foi tocada
      if (guriBeforeSnapshot) {
        const guriAfter = await prisma.tenant.findUnique({ where: { slug: 'desentupidora-guri' } });
        assert.strictEqual(guriAfter.settings, guriBeforeSnapshot.settings);
        assert.strictEqual(guriAfter.enabledModules, guriBeforeSnapshot.enabledModules);
        assert.strictEqual(guriAfter.businessType, guriBeforeSnapshot.businessType);
        assert.strictEqual(guriAfter.active, guriBeforeSnapshot.active);
      }
    });

    console.log(`\n✅ Todos os ${passed} blocos da suíte Etapas 2–5 passaram com 100% de sucesso!\n`);
  } finally {
    aiService.setModelFactory(null);
    evolutionClient.sendTextMessage = originalSendText;
    evolutionClient.sendMediaMessage = originalSendMedia;
    evolutionClient.sendAudioMessage = originalSendAudio;
    emailService.sendEmail = originalSendEmail;

    if (server) {
      await new Promise((r) => server.close(r));
    }
    if (userOwner) {
      await prisma.user.delete({ where: { id: userOwner.id } }).catch(() => {});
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

run().catch((err) => {
  console.error('\n❌ Falha na suíte Etapas 2–5:', err);
  process.exit(1);
});
