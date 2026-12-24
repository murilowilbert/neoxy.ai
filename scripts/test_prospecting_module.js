/**
 * Suíte Automatizada de Testes — Módulo Vendas → Prospecção Regional (NEO)
 *
 * Cobre:
 *  1. Normalização, filtro Haversine e deduplicação entre buscas sobrepostas.
 *  2. Blindagem Anti-SSRF no websiteEnricher (localhost, 127.0.0.1, 169.254.169.254 e redirect 302 para IP interno) + extração segura de Instagram/Facebook/E-mail/WhatsApp.
 *  3. Isolamento Multi-Tenant estrito (Anti-IDOR cross-tenant).
 *  4. Opt-Out permanente (bloqueia reaprovação e marca automaticamente em futuras buscas).
 *  5. Caixa Limpa (`hideFromInbox`) + Promoção automática por IA (`classificar_lead_prospeccao`) + SystemNotification idempotente.
 *  6. Controle de limite diário, pausa e fila anti-ban.
 *  7. Conversão em 1 clique para Client sem duplicação.
 */
const assert = require('assert');
const http = require('http');
process.env.DISABLE_RATE_LIMIT = 'true';
const { app } = require('../src/server');
const authService = require('../src/modules/auth/authService');
const prisma = require('../src/database/prisma');
const gosomClient = require('../src/modules/prospecting/gosomClient');
const websiteEnricher = require('../src/modules/prospecting/websiteEnricher');
const prospectingService = require('../src/modules/prospecting/prospectingService');
const businessModuleService = require('../src/modules/business/businessModuleService');
const aiToolsService = require('../src/modules/ai/aiToolsService');

const RUN_TAG = `tpros-${Date.now()}`;

async function run() {
  let tenantA = null;
  let tenantB = null;
  let passed = 0;
  const check = (name, fn) =>
    Promise.resolve()
      .then(fn)
      .then(() => {
        passed += 1;
        console.log(`  ✔ ${name}`);
      });

  try {
    console.log('\n🧪 Iniciando testes do módulo Prospecção Regional...');

    tenantA = await prisma.tenant.create({
      data: {
        slug: `${RUN_TAG}-a`,
        name: 'Empresa Teste A',
        segment: 'servicos',
        businessType: 'SERVICES',
        enabledModules: JSON.stringify(['services', 'sales', 'prospecting']),
        settings: JSON.stringify({
          prospecting: {
            offerPitch: 'Manutenção preventiva hidráulica para condomínios.',
            dailyLimit: 2,
            minDelaySeconds: 120,
            maxDelaySeconds: 300,
            windowStartHour: 0,
            windowEndHour: 24,
            channels: { whatsapp: true, email: false }
          }
        })
      }
    });
    tenantA.parsedModules = ['services', 'sales', 'prospecting'];
    tenantA.parsedSettings = JSON.parse(tenantA.settings);

    tenantB = await prisma.tenant.create({
      data: {
        slug: `${RUN_TAG}-b`,
        name: 'Empresa Teste B',
        segment: 'varejo',
        businessType: 'RETAIL',
        enabledModules: JSON.stringify(['stock', 'prospecting']),
        settings: JSON.stringify({})
      }
    });
    tenantB.parsedModules = ['stock', 'prospecting'];
    tenantB.parsedSettings = {};

    // 1. Parser CSV / normalização / Haversine / deduplicação
    await check('1. Haversine, CSV parser, importação e deduplicação funcionam corretamente', async () => {
      const dist = gosomClient.haversineKm(-30.0346, -51.2177, -30.0346, -51.2177);
      assert.strictEqual(dist, 0);
      const distFar = gosomClient.haversineKm(-30.0346, -51.2177, -23.5505, -46.6333);
      assert.ok(distFar > 800, `Distância POA→SP esperada > 800km, veio ${distFar}`);

      const parsedCsv = gosomClient.parseCsvRows('title,phone,rating\n"Restaurante Sol, Ltda","51999998888",4.8');
      assert.strictEqual(parsedCsv.length, 1);
      assert.strictEqual(parsedCsv[0].title, 'Restaurante Sol, Ltda');

      const search = await prisma.prospectSearch.create({
        data: {
          tenantId: tenantA.id,
          title: 'Restaurantes Teste',
          niche: 'Restaurantes',
          city: 'Porto Alegre',
          latitude: -30.0346,
          longitude: -51.2177,
          radiusKm: 5,
          status: 'COMPLETED'
        }
      });

      const places = [
        {
          placeId: 'place-near-1',
          name: 'Restaurante Bom Sabor',
          category: 'Restaurante',
          address: 'Rua A, 100',
          city: 'Porto Alegre',
          latitude: -30.036,
          longitude: -51.22,
          phone: '(51) 99111-2233',
          rating: 4.7,
          reviewCount: 120
        },
        {
          placeId: 'place-near-1', // duplicado!
          name: 'Restaurante Bom Sabor',
          category: 'Restaurante',
          address: 'Rua A, 100',
          city: 'Porto Alegre',
          latitude: -30.036,
          longitude: -51.22,
          phone: '(51) 99111-2233',
          rating: 4.7,
          reviewCount: 120
        },
        {
          placeId: 'place-far-999',
          name: 'Restaurante Muito Longe',
          city: 'São Paulo',
          latitude: -23.5505,
          longitude: -46.6333,
          phone: '(11) 99999-0000'
        },
        {
          placeId: 'place-near-2',
          name: 'Condomínio Solar',
          category: 'Condomínio',
          address: 'Av. B, 500',
          city: 'Porto Alegre',
          latitude: -30.038,
          longitude: -51.215,
          phone: '(51) 99222-3344',
          rating: 4.5,
          reviewCount: 34
        }
      ];

      const summary = await prospectingService.importNormalizedPlaces(tenantA.id, search.id, places, {
        enrichWebsites: false,
        centerLat: -30.0346,
        centerLng: -51.2177,
        radiusKm: 5
      });

      assert.strictEqual(summary.importedCount, 2, 'Esperava importar exatamente 2 (1 duplicado + 1 fora do raio)');
      assert.strictEqual(summary.skippedDuplicate, 1);
    });

    // 2. Anti-SSRF no enricher + extração HTML segura
    await check('2. websiteEnricher bloqueia SSRF (localhost, 127.0.0.1, 169.254.169.254, redirect) e extrai redes', async () => {
      const r1 = await websiteEnricher.enrichWebsite('http://127.0.0.1:3000/api/health');
      assert.strictEqual(r1.ok, false);
      assert.ok(/SSRF|interno|privado/i.test(r1.error || ''), `Erro inesperado: ${r1.error}`);

      const r2 = await websiteEnricher.enrichWebsite('http://localhost/admin');
      assert.strictEqual(r2.ok, false);

      const r3 = await websiteEnricher.enrichWebsite('http://169.254.169.254/latest/meta-data/');
      assert.strictEqual(r3.ok, false);

      // Mock de redirect malicioso para localhost (hop 1 -> hop 2 interno)
      const redirectMock = {
        get: async () => ({
          status: 302,
          headers: { location: 'http://127.0.0.1:8080/internal' }
        })
      };
      const r4 = await websiteEnricher.enrichWebsite('https://example.com', { httpClient: redirectMock });
      assert.strictEqual(r4.ok, false);
      assert.ok(/SSRF|interno|privado/i.test(r4.error || ''), `Redirect deveria ser bloqueado: ${r4.error}`);

      const extracted = websiteEnricher.extractContactsFromHtml(`
        <a href="https://www.instagram.com/restaurante_sol/">IG</a>
        <a href="https://www.instagram.com/p/POST123/">Post ignorado</a>
        <a href="https://facebook.com/sharer/sharer.php?u=x">Sharer ignorado</a>
        <a href="https://www.facebook.com/restaurantesoloficial">FB</a>
        <a href="https://wa.me/5551988887777?text=oi">WA</a>
        <a href="mailto:contato@restaurantesol.com.br">Email</a>
        <img src="logo@2x.png" />
      `);
      assert.strictEqual(extracted.instagramUrl, 'https://www.instagram.com/restaurante_sol');
      assert.strictEqual(extracted.facebookUrl, 'https://www.facebook.com/restaurantesoloficial');
      assert.strictEqual(extracted.whatsappPhone, '5551988887777');
      assert.strictEqual(extracted.email, 'contato@restaurantesol.com.br');
    });

    // 3. Anti-IDOR cross-tenant
    await check('3. Isolamento Anti-IDOR impede Tenant B acessar/alterar leads do Tenant A', async () => {
      const { leads } = await prospectingService.listLeads(tenantA);
      assert.ok(leads.length >= 2);
      const targetId = leads[0].id;

      await assert.rejects(() => prospectingService.getLeadDetail(tenantB.id, targetId));
      await assert.rejects(() => prospectingService.updateLead(tenantB.id, targetId, { notes: 'hack' }));
      await assert.rejects(() => prospectingService.promoteLeadToInbox(tenantB.id, targetId));
      await assert.rejects(() => prospectingService.convertLeadToClient(tenantB.id, targetId));

      const bList = await prospectingService.listLeads(tenantB);
      assert.strictEqual(bList.leads.length, 0);
    });

    // 4. Caixa Limpa + Tool classificar_lead_prospeccao (REJECTED/OPT_OUT vs HOT)
    await check('4. Caixa Limpa oculta prospecção inicial e promove apenas leads Interessados/Quentes com sino', async () => {
      const { leads } = await prospectingService.listLeads(tenantA);
      const leadHot = leads.find((l) => l.name === 'Restaurante Bom Sabor');
      const leadReject = leads.find((l) => l.name === 'Condomínio Solar');

      // Simula sessões criadas pelo disparo inicial com hideFromInbox = true
      await prisma.chatSession.create({
        data: {
          tenantId: tenantA.id,
          customerPhone: '5551991112233',
          customerName: leadHot.name,
          prospectLeadId: leadHot.id,
          hideFromInbox: true
        }
      });
      await prisma.chatSession.create({
        data: {
          tenantId: tenantA.id,
          customerPhone: '5551992223344',
          customerName: leadReject.name,
          prospectLeadId: leadReject.id,
          hideFromInbox: true
        }
      });

      // Conversas principais devem estar COMPLETAMENTE LIMPAS
      const inboxBefore = await businessModuleService.listChatSessionsWithLastMessage(tenantA.id);
      assert.strictEqual(inboxBefore.length, 0, 'Chats de prospecção ocultos não podem aparecer em Conversas');

      // Declaração da tool só aparece quando há lead ativo
      const toolsWithoutLead = aiToolsService.getToolDeclarations(tenantA, {});
      assert.ok(!toolsWithoutLead.some((t) => t.name === 'classificar_lead_prospeccao'));
      const toolsWithLead = aiToolsService.getToolDeclarations(tenantA, { activeProspectLead: leadHot });
      assert.ok(toolsWithLead.some((t) => t.name === 'classificar_lead_prospeccao'));

      // Lead recusado: continua oculto e vai para ProspectOptOut
      const rejectRes = await aiToolsService.executeToolCall(
        'classificar_lead_prospeccao',
        { stage: 'OPT_OUT', summary: 'Pediu para não receber contato.', reason: 'Sem interesse' },
        { tenant: tenantA, activeProspectLead: leadReject }
      );
      assert.strictEqual(rejectRes.ok, true);
      assert.strictEqual(rejectRes.promotedToInbox, false);

      const inboxAfterReject = await businessModuleService.listChatSessionsWithLastMessage(tenantA.id);
      assert.strictEqual(inboxAfterReject.length, 0);

      // Lead recusado não pode ser re-aprovado diretamente
      await assert.rejects(() =>
        prospectingService.bulkUpdateStatus(tenantA.id, [leadReject.id], 'APPROVED')
      );

      // Re-importar o mesmo contato em uma nova busca marca automaticamente como OPT_OUT
      const reimport = await prospectingService.importNormalizedPlaces(
        tenantA.id,
        null,
        [{ placeId: 'place-condo-new', name: 'Condomínio Solar Filial', phone: '51992223344', city: 'Porto Alegre' }],
        { enrichWebsites: false }
      );
      assert.strictEqual(reimport.importedCount, 1);
      const filial = await prisma.prospectLead.findFirst({
        where: { tenantId: tenantA.id, placeId: 'place-condo-new' }
      });
      assert.strictEqual(filial.status, 'OPT_OUT', 'Novo lead com telefone em Opt-Out deve nascer bloqueado');

      // Lead quente: promove p/ Conversas + cria 1 notificação idempotente
      const hotRes = await aiToolsService.executeToolCall(
        'classificar_lead_prospeccao',
        { stage: 'HOT', summary: 'Quer orçamento para limpeza preventiva.', reason: 'Pediu proposta' },
        { tenant: tenantA, activeProspectLead: leadHot }
      );
      assert.strictEqual(hotRes.ok, true);
      assert.strictEqual(hotRes.promotedToInbox, true);

      // Segunda chamada não duplica notificação
      await prospectingService.classifyLeadFromAi(tenantA, leadHot.id, {
        stage: 'HOT',
        summary: 'Confirmou endereço para orçamento.'
      });

      const inboxAfterHot = await businessModuleService.listChatSessionsWithLastMessage(tenantA.id);
      assert.strictEqual(inboxAfterHot.length, 1);
      assert.strictEqual(inboxAfterHot[0].prospectLead?.id, leadHot.id);
      assert.strictEqual(inboxAfterHot[0].prospectLead?.status, 'HOT');

      const notifs = await prisma.systemNotification.findMany({
        where: { targetTenantId: tenantA.id, linkTab: 'inbox' }
      });
      assert.strictEqual(notifs.length, 1, 'Alerta no sino deve ser idempotente (1 por promoção)');
    });

    // 5. Conversão em 1 clique sem duplicar Client
    await check('5. Conversão em 1 clique cria Client e evita duplicidade', async () => {
      const lead = await prisma.prospectLead.findFirst({
        where: { tenantId: tenantA.id, name: 'Restaurante Bom Sabor' }
      });
      const conv1 = await prospectingService.convertLeadToClient(tenantA.id, lead.id);
      assert.strictEqual(conv1.alreadyExisted, false);
      assert.strictEqual(conv1.lead.status, 'CONVERTED');

      const conv2 = await prospectingService.convertLeadToClient(tenantA.id, lead.id);
      assert.strictEqual(conv2.alreadyExisted, true);
      assert.strictEqual(conv2.client.id, conv1.client.id);

      const clientCount = await prisma.client.count({ where: { tenantId: tenantA.id } });
      assert.strictEqual(clientCount, 1);
    });

    // 6. Limite diário e pausa
    await check('6. Controle de pausa e cota diária respeitados no health/usage', async () => {
      await prospectingService.updateProspectingConfig(tenantA.slug, { paused: true, dailyLimit: 5 });
      const freshA = await prisma.tenant.findUnique({ where: { id: tenantA.id } });
      freshA.parsedSettings = JSON.parse(freshA.settings);
      await assert.rejects(
        () => prospectingService.launchOutreach(freshA, [{ leadId: 'x', message: 'Olá teste!' }]),
        /pausada/i
      );
      const usage = await prospectingService.getHealthAndUsage(freshA);
      assert.strictEqual(usage.paused, true);
      assert.strictEqual(usage.dailyLimit, 5);
    });

    // 7. Testes HTTP End-to-End (RBAC, Módulo desabilitado 403, Anti-IDOR 403, Anti-XSS 400, Ciclo completo)
    let tenantNoMod = null;
    let userA = null;
    let userNoMod = null;
    let server = null;
    try {
      await check('7. HTTP E2E: requireModule(403), Anti-IDOR(403), Anti-XSS(400) e ciclo completo REST', async () => {
        server = await new Promise((resolve) => {
          const s = app.listen(0, '127.0.0.1', () => resolve(s));
        });
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const httpJson = (method, urlPath, token, body = null) =>
          new Promise((resolve, reject) => {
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

        userA = await prisma.user.create({
          data: {
            name: 'Owner A',
            email: `${RUN_TAG}-a@test.local`,
            passwordHash: 'not-used-for-jwt',
            role: 'USER'
          }
        });
        await prisma.tenantMember.create({ data: { userId: userA.id, tenantId: tenantA.id, role: 'OWNER' } });
        const tokenA = authService.generateToken(userA);

        tenantNoMod = await prisma.tenant.create({
          data: {
            slug: `${RUN_TAG}-nomod`,
            name: 'Sem Prospecção',
            segment: 'varejo',
            enabledModules: JSON.stringify(['stock']),
            settings: JSON.stringify({})
          }
        });
        userNoMod = await prisma.user.create({
          data: {
            name: 'Owner NoMod',
            email: `${RUN_TAG}-nomod@test.local`,
            passwordHash: 'not-used-for-jwt',
            role: 'USER'
          }
        });
        await prisma.tenantMember.create({ data: { userId: userNoMod.id, tenantId: tenantNoMod.id, role: 'OWNER' } });
        const tokenNoMod = authService.generateToken(userNoMod);

        // Sem auth -> 401
        const unauth = await httpJson('GET', `/api/tenants/${tenantA.slug}/prospecting/leads`, null);
        assert.strictEqual(unauth.status, 401);

        // Módulo desabilitado -> 403
        const modBlocked = await httpJson('GET', `/api/tenants/${tenantNoMod.slug}/prospecting/leads`, tokenNoMod);
        assert.strictEqual(modBlocked.status, 403);

        // Anti-IDOR cross-tenant -> 403
        const idor = await httpJson('GET', `/api/tenants/${tenantB.slug}/prospecting/leads`, tokenA);
        assert.strictEqual(idor.status, 403);

        // Anti-XSS payload -> 400
        const xss = await httpJson('POST', `/api/tenants/${tenantA.slug}/prospecting/searches`, tokenA, {
          niche: '<script>alert(1)</script>',
          city: 'Porto Alegre'
        });
        assert.strictEqual(xss.status, 400);

        // GET health, PUT config, GET leads
        const health = await httpJson('GET', `/api/tenants/${tenantA.slug}/prospecting/health`, tokenA);
        assert.strictEqual(health.status, 200);
        assert.strictEqual(health.json?.success, true);

        const putCfg = await httpJson('PUT', `/api/tenants/${tenantA.slug}/prospecting/config`, tokenA, {
          paused: false,
          dailyLimit: 15,
          messageMode: 'FIXED_TEMPLATE'
        });
        assert.strictEqual(putCfg.status, 200);
        assert.strictEqual(putCfg.json?.config?.dailyLimit, 15);

        const listRes = await httpJson('GET', `/api/tenants/${tenantA.slug}/prospecting/leads`, tokenA);
        assert.strictEqual(listRes.status, 200);
        assert.ok(listRes.json?.leads?.length >= 2);
        const targetLead = listRes.json.leads.find((l) => l.name === 'Restaurante Bom Sabor');

        // PATCH bulk-status + POST outreach/preview + promote + convert
        const patchRes = await httpJson('PATCH', `/api/tenants/${tenantA.slug}/prospecting/leads/bulk-status`, tokenA, {
          leadIds: [targetLead.id],
          status: 'APPROVED'
        });
        assert.strictEqual(patchRes.status, 200);

        const previewRes = await httpJson('POST', `/api/tenants/${tenantA.slug}/prospecting/outreach/preview`, tokenA, {
          leadIds: [targetLead.id]
        });
        assert.strictEqual(previewRes.status, 200);
        assert.strictEqual(previewRes.json?.items?.length, 1);
        assert.ok(previewRes.json.items[0].draft.includes('Restaurante Bom Sabor'));

        const promoteRes = await httpJson('POST', `/api/tenants/${tenantA.slug}/prospecting/leads/${targetLead.id}/promote`, tokenA);
        assert.strictEqual(promoteRes.status, 200);

        const convertRes = await httpJson('POST', `/api/tenants/${tenantA.slug}/prospecting/leads/${targetLead.id}/convert`, tokenA);
        assert.strictEqual(convertRes.status, 200);
        assert.ok(convertRes.json?.client?.id);
      });
    } finally {
      if (server) await new Promise((r) => server.close(r));
      if (userA) await prisma.user.delete({ where: { id: userA.id } }).catch(() => {});
      if (userNoMod) await prisma.user.delete({ where: { id: userNoMod.id } }).catch(() => {});
      if (tenantNoMod) await prisma.tenant.delete({ where: { id: tenantNoMod.id } }).catch(() => {});
    }

    console.log(`\n✅ Todos os ${passed} testes do módulo Prospecção Regional passaram!\n`);
  } finally {
    if (tenantA) await prisma.tenant.delete({ where: { id: tenantA.id } }).catch(() => {});
    if (tenantB) await prisma.tenant.delete({ where: { id: tenantB.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('\n❌ Falha nos testes de prospecção:', err);
  process.exit(1);
});
