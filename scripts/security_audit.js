/**
 * Suíte Automatizada de Auditoria de Segurança OWASP — Neoxy.ai
 * Valida Anti-IDOR (URL slug + ID no body), Anti-XSS, Anti-Prototype Pollution,
 * Anti-SSRF, Uploads Seguros (Magic Bytes), Controle de Privilégio, Headers HTTP e Notificações.
 */
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('assert');
const http = require('http');
const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');

function requestJson(baseUrl, method, path, { token = null, body = null, rawBody = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = rawBody !== null ? rawBody : body !== null ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (payload !== null && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) {
      reqHeaders['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method,
        headers: reqHeaders
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, json, text: data });
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function runAudit() {
  await ensureDatabaseReady();

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const runId = Date.now().toString(36);
  const cleanup = { userEmails: [], tenantSlugs: [], notificationIds: [], leadIds: [] };

  let passed = 0;
  async function check(name, fn) {
    try {
      await fn();
      passed += 1;
      console.log(`✅ [PASS] ${name}`);
    } catch (err) {
      console.error(`❌ [FAIL] ${name}`);
      console.error(`   -> ${err.message}`);
      throw err;
    }
  }

  try {
    console.log(`\n🔐 Iniciando Auditoria de Segurança OWASP em ${baseUrl}\n`);

    // 1. Security Headers
    await check('Headers HTTP de segurança (CSP, X-Frame-Options, nosniff, sem X-Powered-By)', async () => {
      const res = await requestJson(baseUrl, 'GET', '/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-powered-by'], undefined, 'X-Powered-By não deve existir');
      assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
      assert.strictEqual(res.headers['x-frame-options'], 'DENY');
      assert(res.headers['content-security-policy'], 'CSP deve estar presente');
      assert(res.headers['referrer-policy'], 'Referrer-Policy deve estar presente');
    });

    // 2. Rotas protegidas contra acesso anônimo
    await check('Bloqueia acesso não autenticado em rotas críticas de tenants e sistema', async () => {
      const endpoints = [
        ['GET', '/api/tenants'],
        ['GET', '/api/tenants/ferragens-demo'],
        ['POST', '/api/tenants'],
        ['POST', '/api/tenants/ferragens-demo/test-chat'],
        ['POST', '/api/system/ai-key'],
        ['GET', '/api/notifications'],
        ['POST', '/api/admin/notifications']
      ];
      for (const [m, p] of endpoints) {
        const res = await requestJson(baseUrl, m, p, { body: {} });
        assert.strictEqual(res.status, 401, `${m} ${p} deveria retornar 401, retornou ${res.status}`);
      }
    });

    // Cria dois tenants isolados (Tenant A e Tenant B) para testar IDOR
    const emailA = `sec_a_${runId}@neoxy.test`;
    const slugA = `sec-tenant-a-${runId}`;
    const emailB = `sec_b_${runId}@neoxy.test`;
    const slugB = `sec-tenant-b-${runId}`;
    cleanup.userEmails.push(emailA, emailB);
    cleanup.tenantSlugs.push(slugA, slugB);

    const regA = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      body: {
        userName: 'Usuario A',
        email: emailA,
        password: 'Password123!',
        companyName: 'Empresa Sec A',
        slug: slugA,
        businessType: 'HYBRID'
      }
    });
    assert.strictEqual(regA.status, 200, `Falha ao registrar A: ${regA.text}`);
    const tokenA = regA.json.token;

    const regB = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      body: {
        userName: 'Usuario B',
        email: emailB,
        password: 'Password123!',
        companyName: 'Empresa Sec B',
        slug: slugB,
        businessType: 'HYBRID'
      }
    });
    assert.strictEqual(regB.status, 200, `Falha ao registrar B: ${regB.text}`);
    const tokenB = regB.json.token;

    // Cria item de catálogo e promoção no Tenant B
    const itemBRes = await requestJson(baseUrl, 'POST', `/api/tenants/${slugB}/catalog`, {
      token: tokenB,
      body: { code: 'SECB-01', name: 'Produto Secreto B', price: 199.9, stockQty: 10 }
    });
    assert.strictEqual(itemBRes.status, 200);
    const itemBId = itemBRes.json.item.id;

    const promoBRes = await requestJson(baseUrl, 'POST', `/api/tenants/${slugB}/promotions`, {
      token: tokenB,
      body: { name: 'Promo B', discountType: 'PERCENT', discountValue: 10, scope: 'ALL' }
    });
    assert.strictEqual(promoBRes.status, 200);
    const promoBId = promoBRes.json.promotion.id;

    // 3. Anti-IDOR via troca de :slug na URL
    await check('Bloqueia IDOR via troca de :slug na URL (Tenant A tentando acessar Tenant B)', async () => {
      const r1 = await requestJson(baseUrl, 'GET', `/api/tenants/${slugB}`, { token: tokenA });
      assert.strictEqual(r1.status, 403);
      const r2 = await requestJson(baseUrl, 'GET', `/api/tenants/${slugB}/catalog`, { token: tokenA });
      assert.strictEqual(r2.status, 403);
      const r3 = await requestJson(baseUrl, 'POST', `/api/tenants/${slugB}/test-chat`, {
        token: tokenA,
        body: { message: 'oi' }
      });
      assert.strictEqual(r3.status, 403);
      const rList = await requestJson(baseUrl, 'GET', '/api/tenants', { token: tokenA });
      assert.strictEqual(rList.status, 200);
      assert(
        rList.json.tenants.every((t) => t.slug === slugA),
        'GET /api/tenants vazou tenants de outros clientes'
      );
    });

    // 4. Anti-IDOR via troca de ID no corpo da requisição
    await check('Bloqueia IDOR via troca de ID no body (Tenant A tentando sobrescrever item/promo de Tenant B)', async () => {
      const attackItem = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog`, {
        token: tokenA,
        body: { id: itemBId, code: 'HACK', name: 'HACKED', price: 1 }
      });
      assert.strictEqual(attackItem.status, 400, `Esperado 400, obtido ${attackItem.status}`);

      const attackPromo = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/promotions`, {
        token: tokenA,
        body: { id: promoBId, name: 'HACKED PROMO', discountType: 'PERCENT', discountValue: 90, scope: 'ALL' }
      });
      assert.strictEqual(attackPromo.status, 400, `Esperado 400, obtido ${attackPromo.status}`);

      // Garante que os registros do Tenant B continuam intactos no banco
      const checkB = await prisma.catalogItem.findUnique({ where: { id: itemBId } });
      assert.strictEqual(checkB.name, 'Produto Secreto B', 'Produto do Tenant B foi alterado!');
    });

    // 5. Anti-Escalação de Privilégio
    await check('Bloqueia escalação de privilégio (ai-key, admin/notifications e enabledModules)', async () => {
      const aiKeyRes = await requestJson(baseUrl, 'POST', '/api/system/ai-key', {
        token: tokenA,
        body: { apiKey: 'AIzaSyFakeKeyAttempt1234567890' }
      });
      assert.strictEqual(aiKeyRes.status, 403);

      const notifRes = await requestJson(baseUrl, 'POST', '/api/admin/notifications', {
        token: tokenA,
        body: { title: 'Falso aviso', message: 'Tentativa não admin' }
      });
      assert.strictEqual(notifRes.status, 403);

      // Tenta desativar tenant ou injetar módulo proibido via PUT /settings
      const settingsRes = await requestJson(baseUrl, 'PUT', `/api/tenants/${slugA}/settings`, {
        token: tokenA,
        body: { active: false, enabledModules: ['stock', 'services', 'appointments', 'documents', 'fake_super'] }
      });
      assert.strictEqual(settingsRes.status, 200);
      assert.strictEqual(settingsRes.json.tenant.active, true, 'Usuário comum não pode alterar active');
      assert(
        !settingsRes.json.tenant.parsedModules.includes('fake_super'),
        'Usuário comum não pode escalar enabledModules'
      );
    });

    // 6. Anti-XSS & Prototype Pollution
    await check('Bloqueia injeção de <script>, event handlers, javascript: e __proto__', async () => {
      const xss1 = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog`, {
        token: tokenA,
        body: { code: 'XSS1', name: '<script>alert(1)</script>', price: 10 }
      });
      assert.strictEqual(xss1.status, 400);

      const xss2 = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog`, {
        token: tokenA,
        body: { code: 'XSS2', name: 'Teste', description: '<img src=x onerror=alert(1)>', price: 10 }
      });
      assert.strictEqual(xss2.status, 400);

      const xss3 = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog`, {
        token: tokenA,
        body: { code: 'XSS3', name: 'Link', imageUrl: 'javascript:alert(1)', price: 10 }
      });
      assert.strictEqual(xss3.status, 400);

      const protoRes = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog`, {
        token: tokenA,
        rawBody: '{"code":"P1","name":"Teste","__proto__":{"polluted":true}}'
      });
      assert.strictEqual(protoRes.status, 400);
      assert.strictEqual(({}).polluted, undefined);
    });

    // 7. Upload Stored XSS (SVG / HTML disfarçado)
    await check('Bloqueia upload de SVG com script e HTML disfarçado de PNG (Magic Bytes)', async () => {
      const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
      const rSvg = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/media/upload`, {
        token: tokenA,
        body: { fileName: 'evil.svg', mimeType: 'image/svg+xml', fileBase64: `data:image/svg+xml;base64,${svgB64}` }
      });
      assert.strictEqual(rSvg.status, 400);

      const htmlB64 = Buffer.from('<html><body><script>alert(1)</script></body></html>').toString('base64');
      const rHtml = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/media/upload`, {
        token: tokenA,
        body: { fileName: 'evil.html', mimeType: 'image/png', fileBase64: `data:image/png;base64,${htmlB64}` }
      });
      assert.strictEqual(rHtml.status, 400);
    });

    // 8. Anti-SSRF em sync-prices
    await check('Bloqueia SSRF para localhost e metadados AWS/GCP em sync-prices', async () => {
      const rMeta = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog/sync-prices`, {
        token: tokenA,
        body: { providerUrl: 'http://169.254.169.254/latest/meta-data/' }
      });
      assert.strictEqual(rMeta.status, 400);

      const rLocal = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/catalog/sync-prices`, {
        token: tokenA,
        body: { providerUrl: 'http://127.0.0.1:3000/health' }
      });
      assert.strictEqual(rLocal.status, 400);
    });

    // 9. Fluxo Admin -> Cliente de Notificações (com isolamento de alvo)
    await check('Fluxo seguro de Notificações (Super Admin publica -> Cliente lê e marca como lida)', async () => {
      // Gera token de SUPER_ADMIN existente no seed (admin@neoxy.ai)
      const adminUser = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
      assert(adminUser, 'Super Admin não encontrado no banco');
      const authService = require('../src/modules/auth/authService');
      const superAdminService = require('../src/modules/auth/superAdminService');
      // Token comum de login (/api/auth/login) NÃO pode acessar rotas /api/admin/*
      const plainToken = authService.generateToken(adminUser);
      const deniedRes = await requestJson(baseUrl, 'POST', '/api/admin/notifications', {
        token: plainToken,
        body: { title: 'Tentativa', message: 'Bloqueada', category: 'NEWS' }
      });
      assert.strictEqual(deniedRes.status, 403, 'Token sem escopo super_admin deve receber 403 em /api/admin/*');

      const adminToken = superAdminService.generateSuperAdminToken(adminUser);

      // Admin cria notificação direcionada apenas ao Tenant A
      const createRes = await requestJson(baseUrl, 'POST', '/api/admin/notifications', {
        token: adminToken,
        body: {
          title: 'Novidade exclusiva A',
          message: 'Mensagem segura apenas para o tenant A.',
          category: 'NEWS',
          targetTenantSlug: slugA,
          linkTab: 'overview'
        }
      });
      assert.strictEqual(createRes.status, 201);
      const notifId = createRes.json.notification.id;
      cleanup.notificationIds.push(notifId);

      // Tenant A visualiza
      const listA = await requestJson(baseUrl, 'GET', `/api/notifications?tenantSlug=${slugA}`, { token: tokenA });
      assert(listA.json.notifications.some((n) => n.id === notifId && !n.read), 'Tenant A deveria ver a notificação não lida');

      // Tenant B NÃO pode visualizar nem marcar como lida (Anti-IDOR)
      const listB = await requestJson(baseUrl, 'GET', `/api/notifications?tenantSlug=${slugB}`, { token: tokenB });
      assert(!listB.json.notifications.some((n) => n.id === notifId), 'Tenant B não deveria ver notificação exclusiva do Tenant A');

      const readAttackB = await requestJson(baseUrl, 'POST', `/api/notifications/${notifId}/read`, { token: tokenB });
      assert.strictEqual(readAttackB.status, 404, 'Tenant B não deveria poder marcar notificação de A como lida');

      // Tenant A marca como lida
      const readA = await requestJson(baseUrl, 'POST', `/api/notifications/${notifId}/read`, { token: tokenA });
      assert.strictEqual(readA.status, 200);

      // Admin exclui notificação de teste
      const delRes = await requestJson(baseUrl, 'DELETE', `/api/admin/notifications/${notifId}`, { token: adminToken });
      assert.strictEqual(delRes.status, 200);
      cleanup.notificationIds = cleanup.notificationIds.filter((id) => id !== notifId);
    });

    // 10. Endpoint público de Leads (Anti-XSS, RBAC /api/admin/leads e isolamento adminOnly no Sino)
    await check('Leads da Landing Page: bloqueia XSS, exige SUPER_ADMIN na listagem e mantém alerta adminOnly isolado', async () => {
      const xssLead = await requestJson(baseUrl, 'POST', '/api/public/leads', {
        body: {
          name: '<script>alert(1)</script>',
          niche: 'Comércio & Varejo',
          interests: ['Criação de Landing Page'],
          phone: '(51) 99999-9999',
          email: 'lead@teste.com'
        }
      });
      assert.strictEqual(xssLead.status, 400);

      const nonAdminLeads = await requestJson(baseUrl, 'GET', '/api/admin/leads', { token: tokenA });
      assert.strictEqual(nonAdminLeads.status, 403);

      const validLead = await requestJson(baseUrl, 'POST', '/api/public/leads', {
        body: {
          name: `Lead Sec ${runId}`,
          company: 'Empresa Teste',
          niche: 'Comércio & Varejo',
          interests: ['Criação de Landing Page', 'Agregador de Links Personalizado'],
          phone: '(51) 98888-7777',
          email: `lead_${runId}@teste.com`,
          message: 'Quero orçamento de site.'
        }
      });
      assert.strictEqual(validLead.status, 201);
      cleanup.leadIds.push(validLead.json.lead.id);

      // Cliente comum (Tenant A) NÃO pode ver a notificação adminOnly gerada pelo lead
      const clientNotifs = await requestJson(baseUrl, 'GET', `/api/notifications?tenantSlug=${slugA}`, { token: tokenA });
      assert(
        !clientNotifs.json.notifications.some((n) => n.title.includes(`Lead Sec ${runId}`)),
        'Notificação adminOnly de lead vazou para cliente comum!'
      );

      // Limpa a notificação adminOnly criada pelo lead sintético
      await prisma.systemNotification.deleteMany({
        where: { title: { contains: `Lead Sec ${runId}` } }
      });
    });

    // 11. Rate Limit Anti-Força Bruta no Login (5 tentativas incorretas -> 429)
    await check('Rate Limit no Login bloqueia força bruta após 5 tentativas incorretas (429)', async () => {
      const prevDisable = process.env.DISABLE_RATE_LIMIT;
      process.env.DISABLE_RATE_LIMIT = 'false';
      try {
        const victimEmail = `bruteforce_${runId}@teste.com`;
        for (let i = 0; i < 5; i += 1) {
          const failRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
            body: { email: victimEmail, password: `wrong-pass-${i}` }
          });
          assert.strictEqual(failRes.status, 401, `Tentativa ${i + 1} deveria retornar 401`);
        }
        const blockedRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
          body: { email: victimEmail, password: 'wrong-pass-6' }
        });
        assert.strictEqual(blockedRes.status, 429, '6ª tentativa incorreta deve retornar 429 Too Many Requests');
        assert(blockedRes.headers['retry-after'], 'Header Retry-After deve estar presente no 429');
      } finally {
        process.env.DISABLE_RATE_LIMIT = prevDisable;
      }
    });

    // 12. Validação de Schema, Zero Vazamento de passwordHash e Ocultação de Erros Técnicos
    await check('Login/Me nunca vazam passwordHash, rejeitam type confusion e ocultam stack traces', async () => {
      // Type confusion / NoSQL-like object injection no login
      const typeConfRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
        body: { email: { $ne: null }, password: { $ne: null } }
      });
      assert.strictEqual(typeConfRes.status, 400);

      // JSON malformado nunca deve retornar stack trace HTML
      const badJsonRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
        rawBody: '{"email": "quebrado'
      });
      assert.strictEqual(badJsonRes.status, 400);
      assert.strictEqual(badJsonRes.json?.success, false);
      assert(!String(badJsonRes.text || '').includes('at JSON.parse'), 'Não deve expor stack trace em JSON inválido');

      // /api/auth/me nunca pode retornar passwordHash
      const meRes = await requestJson(baseUrl, 'GET', '/api/auth/me', { token: tokenA });
      assert.strictEqual(meRes.status, 200);
      assert.strictEqual(meRes.json?.user?.passwordHash, undefined, 'passwordHash jamais pode vazar na API');
      assert(!meRes.text.includes('passwordHash'), 'Campo passwordHash não pode aparecer no JSON de sessão');
    });

    // 13. Controles Operacionais da IA no WhatsApp (Kill Switch + Modo de Teste por Contato)
    await check('Kill Switch pausa IA imediatamente e Modo de Teste restringe respostas ao contato selecionado', async () => {
      const testPhoneAllowed = '5551999110001';
      const testPhoneOther = '5551999110002';

      // A) Desliga a IA na Chave Mestre (Kill Switch)
      const offRes = await requestJson(baseUrl, 'PUT', `/api/tenants/${slugA}/settings`, {
        token: tokenA,
        body: { settings: { botFeatures: { aiMasterEnabled: false, testModeEnabled: false } } }
      });
      assert.strictEqual(offRes.status, 200);

      const chatPaused = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/test-chat`, {
        token: tokenA,
        body: { message: 'Oi, tem produto?', customerPhone: testPhoneAllowed }
      });
      assert.strictEqual(chatPaused.status, 200);
      assert.strictEqual(chatPaused.json?.response?.pausedByKillSwitch, true, 'Kill Switch deve pausar a IA');

      // B) Liga a IA + Ativa Modo de Teste exclusivamente para testPhoneAllowed
      const testModeRes = await requestJson(baseUrl, 'PUT', `/api/tenants/${slugA}/settings`, {
        token: tokenA,
        body: {
          settings: {
            botFeatures: {
              aiMasterEnabled: true,
              testModeEnabled: true,
              testModePhone: testPhoneAllowed,
              testModeContactName: 'Contato Teste'
            }
          }
        }
      });
      assert.strictEqual(testModeRes.status, 200);

      const chatIgnored = await requestJson(baseUrl, 'POST', `/api/tenants/${slugA}/test-chat`, {
        token: tokenA,
        body: { message: 'Oi, quero orçamento', customerPhone: testPhoneOther }
      });
      assert.strictEqual(chatIgnored.status, 200);
      assert.strictEqual(
        chatIgnored.json?.response?.ignoredByTestMode,
        true,
        'Modo de Teste deve ignorar outros contatos'
      );
    });

    console.log(`\n🛡️  AUDITORIA CONCLUÍDA: ${passed}/13 verificações OWASP & Controles IA aprovadas com 100% de sucesso!\n`);
  } finally {
    // Limpeza dos dados sintéticos de teste
    for (const id of cleanup.leadIds) {
      await prisma.serviceLead.deleteMany({ where: { id } }).catch(() => {});
    }
    for (const id of cleanup.notificationIds) {
      await prisma.systemNotification.deleteMany({ where: { id } }).catch(() => {});
    }
    for (const slug of cleanup.tenantSlugs) {
      await prisma.tenant.deleteMany({ where: { slug } }).catch(() => {});
    }
    for (const email of cleanup.userEmails) {
      await prisma.user.deleteMany({ where: { email } }).catch(() => {});
    }
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
}

runAudit().catch(() => {
  process.exit(1);
});
