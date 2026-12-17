const assert = require('assert');
const webhookController = require('../src/modules/whatsapp/webhookController');
const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const tenantService = require('../src/modules/tenants/tenantService');
const redis = require('../src/database/redis');

async function run() {
  const secret = (process.env.NEOXY_WEBHOOK_SECRET || '').trim();
  const headers = secret ? { 'x-webhook-secret': secret } : {};
  const fakeRes = { status: () => ({ json: () => {} }) };

  const origGetTenant = tenantService.getTenantByWhatsAppInstance;
  const origEnqueue = messageQueueService.enqueueMessage;
  const origResolveLid = evolutionClient.resolveLidToPhone;
  const origGetHttpClient = evolutionClient.getHttpClient;

  const enqueued = [];
  const fakeTenant = {
    id: 'tenant-test-lid',
    slug: 'tenant-test-lid',
    name: 'Tenant Teste LID',
    active: true,
    parsedSettings: { whatsappSync: { preferences: { ignoreGroups: true } } }
  };

  tenantService.getTenantByWhatsAppInstance = async () => fakeTenant;
  messageQueueService.enqueueMessage = async (payload) => {
    enqueued.push(payload);
  };

  // Speed up grace delay for unit test
  const prevGrace = webhookController.lidGraceDelayMs;
  webhookController.lidGraceDelayMs = 80;

  try {
    // -----------------------------------------------------------------------
    // 1. Race condition: @lid-only event arrives FIRST, paired remoteJidAlt arrives 25ms later
    // -----------------------------------------------------------------------
    const inst = 'inst-test-race-' + Date.now();
    const lid = '189524122574884';
    const keyId1 = 'MSG_RACE_1_' + Date.now();
    evolutionClient.resolveLidToPhone = async () => null;

    const evLidOnly = {
      event: 'messages.upsert',
      instance: inst,
      data: {
        key: { id: keyId1, fromMe: false, remoteJid: `${lid}@lid` },
        pushName: lid,
        message: { conversation: 'Boa tarde, tudo bem?' }
      }
    };
    const evWithAlt = {
      event: 'messages.upsert',
      instance: inst,
      data: {
        key: {
          id: keyId1,
          fromMe: false,
          remoteJid: `${lid}@lid`,
          remoteJidAlt: '555199106294@s.whatsapp.net'
        },
        pushName: 'murilo',
        message: { conversation: 'Boa tarde, tudo bem?' }
      }
    };

    const p1 = webhookController.handleEvolutionWebhook({ body: evLidOnly, headers, query: {}, ip: '127.0.0.1' }, fakeRes);
    await new Promise((r) => setTimeout(r, 25));
    const p2 = webhookController.handleEvolutionWebhook({ body: evWithAlt, headers, query: {}, ip: '127.0.0.1' }, fakeRes);
    await Promise.all([p1, p2]);

    assert.strictEqual(enqueued.length, 1, 'Deve enfileirar exatamente 1 mensagem sem duplicar');
    assert.strictEqual(enqueued[0].customerPhone, '555199106294', 'Deve resolver telefone real e não o @lid');
    assert.strictEqual(enqueued[0].pushName, 'murilo', 'Deve preservar pushName real');
    console.log('✅ Teste 1 OK: @lid-only primeiro + remoteJidAlt segundo -> resolveu telefone real sem duplicar');

    // -----------------------------------------------------------------------
    // 2. Warm Redis cache: @lid-only event without paired event resolves from cache & strips numeric pushName
    // -----------------------------------------------------------------------
    const keyId2 = 'MSG_WARM_2_' + Date.now();
    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst,
          data: {
            key: { id: keyId2, fromMe: false, remoteJid: `${lid}@lid` },
            pushName: lid,
            message: { conversation: 'Segunda mensagem' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );

    assert.strictEqual(enqueued.length, 2, 'Deve enfileirar segunda mensagem via cache LID');
    assert.strictEqual(enqueued[1].customerPhone, '555199106294', 'Cache LID deve retornar telefone canônico');
    assert.strictEqual(enqueued[1].pushName, null, 'PushName numérico igual ao LID deve ser descartado');
    assert.strictEqual(
      enqueued[1].messageKey.remoteJidAlt,
      '555199106294@s.whatsapp.net',
      'messageKey deve ser enriquecida com remoteJidAlt canônico'
    );
    console.log('✅ Teste 2 OK: Cache Redis @lid quente resolve telefone real e higieniza pushName');

    // -----------------------------------------------------------------------
    // 3. Cold unresolvable @lid event must NOT poison dedup lock for delayed remoteJidAlt event
    // -----------------------------------------------------------------------
    const inst3 = 'inst-test-unres-' + Date.now();
    const keyId3 = 'MSG_UNRES_3_' + Date.now();
    evolutionClient.resolveLidToPhone = async () => null;

    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst3,
          data: {
            key: { id: keyId3, fromMe: false, remoteJid: '999888777666555@lid' },
            pushName: '999888777666555',
            message: { conversation: 'Oi' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );
    assert.strictEqual(enqueued.length, 2, 'Evento @lid sem telefone resolvível não deve enfileirar');

    // Now delayed paired event arrives with remoteJidAlt
    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst3,
          data: {
            key: {
              id: keyId3,
              fromMe: false,
              remoteJid: '999888777666555@lid',
              remoteJidAlt: '5551988887777@s.whatsapp.net'
            },
            pushName: 'Cliente Real',
            message: { conversation: 'Oi' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );
    assert.strictEqual(enqueued.length, 3, 'Evento tardio com remoteJidAlt deve ser processado (dedup não envenenado)');
    assert.strictEqual(enqueued[2].customerPhone, '5551988887777');
    console.log('✅ Teste 3 OK: Evento @lid não resolvível não envenena trava de dedup');

    // -----------------------------------------------------------------------
    // 4. sendTextMessage fallback when Evolution API rejects `quoted` with HTTP 400
    //    + parallel @lid composing presence for iOS Multi-Device
    // -----------------------------------------------------------------------
    const postPayloads = [];
    const presencePayloads = [];
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        if (String(url).includes('/chat/sendPresence/')) {
          presencePayloads.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
          return { data: { ok: true } };
        }
        postPayloads.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
        if (payload.quoted) {
          const err = new Error('Request failed with status code 400');
          err.response = { status: 400, data: { message: 'quoted key invalid for lid' } };
          throw err;
        }
        return { data: { key: { id: 'SENT_OK_1' } } };
      }
    });

    const sent1 = await evolutionClient.sendTextMessage(
      'neo-desentupidora-guri',
      '555199106294',
      'Oi, tudo bem?',
      {
        id: 'INCOMING_1',
        fromMe: false,
        remoteJid: '189524122574884@lid',
        remoteJidAlt: '555199106294@s.whatsapp.net',
        participant: ''
      },
      null,
      { delay: 1600, presence: 'composing' }
    );

    assert.ok(sent1?.key?.id === 'SENT_OK_1', 'sendTextMessage deve ter sucesso via fallback sem quoted');
    assert.strictEqual(postPayloads.length, 2, 'Deve tentar com quoted sanitizado e fazer fallback sem quoted');
    assert.strictEqual(
      postPayloads[0].payload.quoted.key.remoteJid,
      '555199106294@s.whatsapp.net',
      'quoted.key.remoteJid deve usar @s.whatsapp.net canônico'
    );
    assert.strictEqual(postPayloads[0].payload.quoted.key.participant, undefined, 'participant vazio deve ser omitido');
    assert.strictEqual(postPayloads[1].payload.quoted, undefined, 'Fallback deve remover quoted');
    assert.strictEqual(postPayloads[1].payload.number, '555199106294@s.whatsapp.net');
    assert.strictEqual(presencePayloads.length, 1, 'Deve disparar presença composing em paralelo para @lid');
    assert.strictEqual(presencePayloads[0].payload.number, '189524122574884@lid');
    assert.strictEqual(presencePayloads[0].payload.presence, 'composing');
    console.log('✅ Teste 4 OK: sendTextMessage sanitiza quoted, faz fallback e dispara composing dual @lid');

    // -----------------------------------------------------------------------
    // 5. sendTextMessage fallback 2: minimal payload when presence/delay also fails
    // -----------------------------------------------------------------------
    const postPayloads2 = [];
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        postPayloads2.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
        if (payload.quoted || payload.presence || payload.delay) {
          const err = new Error('Request failed with status code 400');
          err.response = { status: 400, data: { message: 'invalid presence' } };
          throw err;
        }
        return { data: { key: { id: 'SENT_MINIMAL_OK' } } };
      }
    });

    const sent2 = await evolutionClient.sendTextMessage(
      'neo-desentupidora-guri',
      '555199106294',
      'Resposta garantida',
      { id: 'INCOMING_2', fromMe: false, remoteJid: '555199106294@s.whatsapp.net' },
      null,
      { delay: 2000, presence: 'composing' }
    );
    assert.ok(sent2?.key?.id === 'SENT_MINIMAL_OK', 'Deve cair no fallback mínimo { number, text }');
    assert.strictEqual(postPayloads2.length, 3);
    assert.deepStrictEqual(postPayloads2[2].payload, {
      number: '555199106294@s.whatsapp.net',
      text: 'Resposta garantida'
    });
    console.log('✅ Teste 5 OK: sendTextMessage faz fallback mínimo se presence/delay falhar');

    // -----------------------------------------------------------------------
    // 6. setInstanceSettings always keeps Evolution native readMessages=false
    // -----------------------------------------------------------------------
    let sentSettings = null;
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        sentSettings = { url, payload };
        return { data: { ok: true } };
      }
    });
    await evolutionClient.setInstanceSettings('neo-desentupidora-guri', {
      ignoreGroups: true,
      rejectCalls: true,
      alwaysOnline: false,
      readReceipts: true,
      syncContactsOnConnect: true
    });
    assert.strictEqual(sentSettings.payload.readMessages, false, 'readMessages nativo na Evolution deve ficar false');
    assert.strictEqual(sentSettings.payload.alwaysOnline, false);
    console.log('✅ Teste 6 OK: setInstanceSettings mantém readMessages=false na Evolution');

    await redis.del(`wa:lid:${inst}:${lid}`);
    await redis.del(`wa:lid:${inst3}:999888777666555`);
    console.log('\n🎉 Todos os 6 testes do pipeline WhatsApp @lid e fallback passaram!');
  } finally {
    webhookController.lidGraceDelayMs = prevGrace;
    tenantService.getTenantByWhatsAppInstance = origGetTenant;
    messageQueueService.enqueueMessage = origEnqueue;
    evolutionClient.resolveLidToPhone = origResolveLid;
    evolutionClient.getHttpClient = origGetHttpClient;
  }
}

run().catch((err) => {
  console.error('❌ Falha nos testes:', err);
  process.exit(1);
});
