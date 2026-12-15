/**
 * Suíte Automatizada de Regressão, Governança Super Admin, Concorrência & Persistência
 * Valida:
 *  1. Sanitização de settings e invalidação imediata do cache `instance:<instanceName>`
 *  2. Governança Super Admin (`whatsappCapabilities`) + anti-escalação via `PUT /settings`
 *  3. Webhook Evolution: resolução `@lid` via `remoteJidAlt`, dedup Redis/memória e rajada de 30 webhooks sem HTTP 429
 *  4. Persistência de mídia em `MediaAsset` (sobrevive mesmo após remoção do disco local) + headers OWASP
 *  5. Idempotência de `bootstrap.js` (`_pilotSeeded`) — não reativa módulo desabilitado nem ressuscita demo data
 *  6. Triagem de emergência da Desentupidora Guri (coleta endereço antes do [HANDOFF]) + presets `guri_services`
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');
const tenantService = require('../src/modules/tenants/tenantService');
const authService = require('../src/modules/auth/authService');
const promptFactory = require('../src/modules/ai/promptFactory');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const whatsappSyncService = require('../src/modules/whatsapp/whatsappSyncService');
const webhookController = require('../src/modules/whatsapp/webhookController');
const redis = require('../src/database/redis');

async function requestHttp(baseUrl, method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json, buffer: Buffer.from(text, 'latin1') };
}

function pass(label) {
  console.log(`  ✅ ${label}`);
}

async function main() {
  console.log('\n🛡️ Iniciando Suíte de Escala, Governança, Webhook & Persistência NEO...\n');

  await ensureDatabaseReady();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const guriSlug = 'desentupidora-guri';
  const initialGuri = await tenantService.getTenantBySlug(guriSlug);
  assert(initialGuri, 'Tenant desentupidora-guri deve existir');

  const initialGuriSettings = JSON.parse(JSON.stringify(initialGuri.parsedSettings || {}));
  const initialGuriModules = [...(initialGuri.parsedModules || [])];
  const createdUploadFilenames = [];
  const originalEnqueue = messageQueueService.enqueueMessage.bind(messageQueueService);

  try {
    const adminUser = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
    const guriOwner = await prisma.user.findFirst({
      where: { memberships: { some: { tenantId: initialGuri.id } }, role: 'USER' }
    });
    assert(adminUser, 'SUPER_ADMIN deve existir');
    assert(guriOwner, 'Usuário dono da Desentupidora Guri deve existir');

    const adminToken = authService.generateToken(adminUser);
    const ownerToken = authService.generateToken(guriOwner);

    // 1. Sanitização de settings + invalidação imediata do cache instance:
    const session = await whatsappSyncService.ensureSessionRecord(initialGuri);
    const cachedBefore = await tenantService.getTenantByWhatsAppInstance(session.instanceName);
    assert(cachedBefore, 'Tenant deve carregar por instanceName');

    await tenantService.updateTenantSettings(guriSlug, {
      '0': '{',
      '1': '"',
      botFeatures: { ...(initialGuriSettings.botFeatures || {}), aiMasterEnabled: false }
    });

    const cachedAfterOff = await tenantService.getTenantByWhatsAppInstance(session.instanceName);
    assert.strictEqual(cachedAfterOff.parsedSettings['0'], undefined, 'Chaves numéricas espúrias devem ser removidas');
    assert.strictEqual(
      cachedAfterOff.parsedSettings.botFeatures.aiMasterEnabled,
      false,
      'Cache instance:<name> deve refletir Kill Switch imediatamente após alteração'
    );

    await tenantService.updateTenantSettings(guriSlug, {
      botFeatures: { ...(initialGuriSettings.botFeatures || {}), aiMasterEnabled: true }
    });
    pass('1. Settings sanitizados contra string-spread e cache instance:<name> invalidado em tempo real');

    // 2. Governança Super Admin (whatsappCapabilities) + Anti-Escalação
    const capRes = await requestHttp(baseUrl, 'PATCH', `/api/admin/tenants/${guriSlug}/whatsapp-capabilities`, {
      token: adminToken,
      body: { preset: 'guri_services' }
    });
    assert.strictEqual(capRes.status, 200);
    assert.strictEqual(capRes.json.whatsappCapabilities.pdfReading, false, 'Preset guri_services desativa pdfReading');
    assert.strictEqual(capRes.json.whatsappCapabilities.audioUnderstanding, true);

    // Usuário comum NÃO pode escalar whatsappCapabilities via PUT /settings
    const escRes = await requestHttp(baseUrl, 'PUT', `/api/tenants/${guriSlug}/settings`, {
      token: ownerToken,
      body: {
        settings: {
          whatsappCapabilities: { pdfReading: true, whatsappEnabled: true },
          botFeatures: { pdfReadingEnabled: true }
        }
      }
    });
    assert.strictEqual(escRes.status, 200);
    assert.strictEqual(
      escRes.json.tenant.parsedSettings.whatsappCapabilities.pdfReading,
      false,
      'Usuário comum não pode sobrescrever whatsappCapabilities definidas pelo Admin'
    );

    // Valida interseção em getBotFeatures e promptFactory
    const refreshedGuri = await tenantService.getTenantBySlug(guriSlug);
    const effective = messageQueueService.getBotFeatures(refreshedGuri);
    assert.strictEqual(effective.pdfReadingEnabled, false, 'Runtime deve respeitar bloqueio do Admin mesmo se tenant ligar botFeatures.pdfReadingEnabled');
    const promptGuri = promptFactory.buildSystemPrompt(refreshedGuri);
    assert(!promptGuri.includes('[DOC_EXTRACT:'), 'Prompt não deve injetar DOC_EXTRACT quando pdfReading está OFF pelo Admin');
    assert(promptGuri.includes('Antes de acionar [HANDOFF]'), 'Prompt da Guri deve instruir coleta de endereço antes de [HANDOFF]');

    // Usuário comum NÃO pode acessar rota Admin
    const forbiddenAdmin = await requestHttp(baseUrl, 'PATCH', `/api/admin/tenants/${guriSlug}/whatsapp-capabilities`, {
      token: ownerToken,
      body: { pdfReading: true }
    });
    assert.strictEqual(forbiddenAdmin.status, 403);
    pass('2. Governança Super Admin (whatsappCapabilities) + Anti-Escalação e triagem Guri validados');

    // 3. Webhook @lid, dedupe Redis/memória e rajada de 30 mensagens concorrentes sem 429
    const resolvedLid = webhookController.resolveCustomerPhone({
      remoteJid: '99887766554433@lid',
      remoteJidAlt: '5551988776655@s.whatsapp.net'
    });
    assert.strictEqual(resolvedLid, '5551988776655', 'Deve resolver telefone real quando remoteJid for @lid');

    const enqueuedEvents = [];
    messageQueueService.enqueueMessage = async (payload) => {
      enqueuedEvents.push(payload);
    };

    const allTenants = await tenantService.listTenants();
    const tenantSessions = [];
    for (const t of allTenants.slice(0, 5)) {
      const s = await whatsappSyncService.ensureSessionRecord(t);
      tenantSessions.push({ tenant: t, instanceName: s.instanceName });
    }

    // Dispara 30 webhooks simultâneos + 1 duplicado intencional
    const dupId = `DUP-TEST-${Date.now()}`;
    const burstPromises = [];
    for (let i = 0; i < 30; i++) {
      const ts = tenantSessions[i % tenantSessions.length];
      const msgId = i === 0 || i === 15 ? dupId : `BURST-${Date.now()}-${i}`;
      const instanceToUse = i === 15 ? tenantSessions[0].instanceName : ts.instanceName;
      burstPromises.push(
        requestHttp(baseUrl, 'POST', '/api/webhooks/whatsapp', {
          body: {
            event: 'MESSAGES_UPSERT',
            instance: instanceToUse,
            data: {
              key: {
                id: msgId,
                fromMe: false,
                remoteJid: i % 3 === 0 ? `11223344${i}@lid` : `555199000${String(i).padStart(4, '0')}@s.whatsapp.net`,
                remoteJidAlt: i % 3 === 0 ? `555199111${String(i).padStart(4, '0')}@s.whatsapp.net` : undefined
              },
              pushName: `Cliente ${i}`,
              message: { conversation: `Teste carga ${i}` }
            }
          }
        })
      );
    }

    const burstResponses = await Promise.all(burstPromises);
    await new Promise((r) => setTimeout(r, 150));

    const status429Count = burstResponses.filter((r) => r.status === 429).length;
    assert.strictEqual(status429Count, 0, 'Webhook NUNCA deve retornar HTTP 429 em rajadas multi-tenant');
    assert.strictEqual(burstResponses.every((r) => r.status === 200), true, 'Todos os webhooks devem responder 200');
    assert.strictEqual(enqueuedEvents.length, 29, 'Mensagem com mesmo key.id deve ser deduplicada (30 -> 29)');
    pass('3. Webhook: resolução @lid, dedup por key.id e rajada de 30 webhooks sem HTTP 429');

    // 4. Persistência de imagem via MediaAsset mesmo sem arquivo no disco (simula redeploy Coolify)
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const upRes = await requestHttp(baseUrl, 'POST', `/api/tenants/${guriSlug}/media/upload`, {
      token: ownerToken,
      body: {
        mimeType: 'image/png',
        fileBase64: `data:image/png;base64,${png1x1.toString('base64')}`
      }
    });
    assert.strictEqual(upRes.status, 200, 'Upload PNG deve retornar 200');
    assert.strictEqual(upRes.json.persistedInDatabase, true, 'Imagem deve ser persistida em MediaAsset');
    const uploadedUrl = upRes.json.url;
    const filename = path.basename(uploadedUrl);
    createdUploadFilenames.push(filename);

    // Apaga o arquivo local em uploads/ para simular container novo pós-redeploy
    const diskPath = path.join(__dirname, '..', 'uploads', filename);
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);

    const fetchImgRes = await fetch(`${baseUrl}${uploadedUrl}`);
    assert.strictEqual(fetchImgRes.status, 200, 'Imagem removida do disco deve continuar sendo servida via MediaAsset do banco');
    assert.strictEqual(fetchImgRes.headers.get('x-content-type-options'), 'nosniff');
    assert(String(fetchImgRes.headers.get('content-security-policy') || '').includes('sandbox'));
    pass('4. Upload de imagem persiste em MediaAsset no banco e sobrevive à perda do disco efêmero no redeploy');

    // 5. Idempotência de bootstrap.js (_pilotSeeded)
    const beforeMods = [...refreshedGuri.parsedModules];
    const withoutAppointments = beforeMods.filter((m) => m !== 'appointments');
    await tenantService.updateTenantSettings(guriSlug, {}, { enabledModules: withoutAppointments });
    await ensureDatabaseReady();
    const afterBoot = await tenantService.getTenantBySlug(guriSlug);
    assert(
      !afterBoot.parsedModules.includes('appointments'),
      'ensureDatabaseReady() pós-_pilotSeeded NÃO pode reativar módulo desabilitado pelo Admin'
    );
    pass('5. Bootstrap pós-_pilotSeeded preserva 100% os módulos desabilitados entre redeploys');
  } finally {
    messageQueueService.enqueueMessage = originalEnqueue;

    // Restaura estado original da Desentupidora Guri
    await tenantService
      .updateTenantSettings(guriSlug, initialGuriSettings, { enabledModules: initialGuriModules })
      .catch(() => {});

    if (createdUploadFilenames.length > 0) {
      await prisma.mediaAsset
        .deleteMany({ where: { filename: { in: createdUploadFilenames } } })
        .catch(() => {});
      for (const fn of createdUploadFilenames) {
        const p = path.join(__dirname, '..', 'uploads', fn);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }

    await new Promise((resolve) => server.close(resolve));
    await redis.disconnect().catch(() => {});
    await prisma.$disconnect();
  }

  console.log('\n✅ [PASS] Todos os 5 blocos de Escala, Governança, Webhook & Persistência passaram!\n');
}

main().catch((err) => {
  console.error('\n❌ [FAIL] Erro na suíte backend/whatsapp/scale:', err);
  process.exit(1);
});
