/**
 * Suíte de testes automatizados para:
 *  1. Idempotência de appendMessage (zero duplicatas de cliente ou bot por waMessageKey.id / waMessageIds / texto).
 *  2. Deduplicação multi-balão em listChatSessionsWithLastMessage (balão 1 isolado + balão 1+2).
 *  3. Fila Anti-Spam (OutboundQueueService): serialização 1-por-vez, deduplicação por jobKey,
 *     espaçamento aleatório mínimo entre contatos, pausa de lote e isolamento de erros.
 *  4. Integração com messageQueueService.isInboundMessagePending.
 */

const assert = require('assert');
const prisma = require('../src/database/prisma');
const tenantService = require('../src/modules/tenants/tenantService');
const chatSessionService = require('../src/modules/chat/chatSessionService');
const businessModuleService = require('../src/modules/business/businessModuleService');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const { OutboundQueueService } = require('../src/modules/whatsapp/outboundQueueService');

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✅ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ❌ ${name}`);
    console.error(`     ↳ ${err.stack || err.message}`);
  }
}

async function main() {
  console.log('\n======================================================================');
  console.log(' 🛡️ NEO — TESTES DE DEDUPLICAÇÃO DO INBOX & FILA ANTI-SPAM');
  console.log('======================================================================\n');

  const guri = await tenantService.getTenantBySlug('desentupidora-guri');
  assert.ok(guri, 'Tenant desentupidora-guri deve existir');

  const testPhone = '5551990098877';
  const cleanup = async () => {
    await prisma.chatMessage.deleteMany({ where: { tenantId: guri.id, customerPhone: testPhone } }).catch(() => {});
    await prisma.chatSession.deleteMany({ where: { tenantId: guri.id, customerPhone: testPhone } }).catch(() => {});
  };

  await cleanup();

  try {
    await runTest('appendMessage: bloqueia duplicata exata por waMessageKey.id', async () => {
      const m1 = await chatSessionService.appendMessage({
        tenantId: guri.id,
        customerPhone: testPhone,
        role: 'user',
        content: 'me diz oq vc consegue fazer',
        silent: true,
        metadata: { waMessageKey: { id: 'WA-DEDUP-001', fromMe: false } }
      });
      const m2 = await chatSessionService.appendMessage({
        tenantId: guri.id,
        customerPhone: testPhone,
        role: 'user',
        content: 'me diz oq vc consegue fazer',
        silent: true,
        metadata: { waMessageKey: { id: 'WA-DEDUP-001', fromMe: false } }
      });

      assert.strictEqual(m1.id, m2.id, 'Segunda inserção com mesmo waMessageKey.id deve reutilizar o registro');
      const count = await prisma.chatMessage.count({
        where: { tenantId: guri.id, customerPhone: testPhone }
      });
      assert.strictEqual(count, 1, 'Deve existir apenas 1 mensagem no banco');
    });

    await runTest('appendMessage: bloqueia corrida entre sync Evolution (sem waId) e debounce (com waId)', async () => {
      await cleanup();
      const now = new Date();
      const m1 = await chatSessionService.appendMessage({
        tenantId: guri.id,
        customerPhone: testPhone,
        role: 'user',
        content: 'qual o valor da limpeza de fossa?',
        createdAt: now,
        silent: true
      });
      const m2 = await chatSessionService.appendMessage({
        tenantId: guri.id,
        customerPhone: testPhone,
        role: 'user',
        content: 'qual o valor da limpeza de fossa?',
        createdAt: new Date(now.getTime() + 4500),
        silent: true,
        metadata: { waMessageKey: { id: 'WA-RACE-002', fromMe: false } }
      });

      assert.strictEqual(m1.id, m2.id, 'Corrida de 4.5s deve mesclar no mesmo registro');
      const meta = JSON.parse(m2.metadata || '{}');
      assert.ok(meta.waMessageIds?.includes('WA-RACE-002'), 'waMessageId deve ter sido mesclado no registro existente');
    });

    await runTest('listChatSessionsWithLastMessage: oculta balão 1 duplicado junto do balão 1+2 da IA', async () => {
      await cleanup();
      const base = Date.now();
      await prisma.chatSession.create({
        data: {
          tenantId: guri.id,
          customerPhone: testPhone,
          customerName: 'Cliente Dedup Teste',
          state: 'IDLE',
          lastInteraction: new Date(base)
        }
      });

      // Simula estado histórico corrompido: 2 cópias do cliente + balão 1 isolado + balão 1+2 completo
      await prisma.chatMessage.create({
        data: {
          tenantId: guri.id,
          customerPhone: testPhone,
          role: 'user',
          content: 'me diz oq vc consegue fazer',
          createdAt: new Date(base)
        }
      });
      await prisma.chatMessage.create({
        data: {
          tenantId: guri.id,
          customerPhone: testPhone,
          role: 'user',
          content: 'me diz oq vc consegue fazer',
          createdAt: new Date(base + 3000)
        }
      });
      await prisma.chatMessage.create({
        data: {
          tenantId: guri.id,
          customerPhone: testPhone,
          role: 'model',
          content: 'Por aqui a gente resolve limpeza de caixa de gordura, fossa e hidrojateamento.',
          createdAt: new Date(base + 8000)
        }
      });
      await prisma.chatMessage.create({
        data: {
          tenantId: guri.id,
          customerPhone: testPhone,
          role: 'model',
          content:
            'Por aqui a gente resolve limpeza de caixa de gordura, fossa e hidrojateamento.\n\nQual seria o problema que você está precisando agora?',
          createdAt: new Date(base + 11000)
        }
      });

      const sessions = await businessModuleService.listChatSessionsWithLastMessage(guri.id, {
        focusPhone: testPhone,
        forceSync: false
      });
      const target = sessions.find((s) => s.customerPhone === testPhone);
      assert.ok(target, 'Sessão de teste deve aparecer');
      assert.strictEqual(
        target.messages.length,
        2,
        `Esperado exatamente 2 balões (1 cliente + 1 IA completa), mas vieram ${target.messages.length}`
      );
      assert.ok(target.messages[1].content.includes('Qual seria o problema'), 'Deve manter a versão mais completa do balão da IA');
    });

    await runTest('messageQueueService: rastreia inFlightInboundWaIds durante debounce', async () => {
      const waId = 'WA-INFLIGHT-999';
      messageQueueService.inFlightInboundWaIds.add(waId);
      try {
        assert.strictEqual(messageQueueService.isInboundMessagePending(waId), true);
        assert.strictEqual(messageQueueService.isInboundMessagePending('OTHER-ID'), false);
      } finally {
        messageQueueService.inFlightInboundWaIds.delete(waId);
      }
      assert.strictEqual(messageQueueService.isInboundMessagePending(waId), false);
    });

    await runTest('OutboundQueueService: serializa, deduplica jobKey, espaça envios e isola falhas', async () => {
      const q = new OutboundQueueService({
        minDelayMs: 60,
        maxDelayMs: 90,
        batchSize: 3,
        batchPauseMinMs: 120,
        batchPauseMaxMs: 140,
        maxPerHour: 20,
        quietStartHour: 0,
        quietEndHour: 24
      });

      const mockTenant = { id: 'tenant-queue-test', parsedSettings: {} };
      const timestamps = [];
      let concurrent = 0;
      let maxConcurrent = 0;

      const makeJob = (id, shouldFail = false) => async () => {
        concurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        timestamps.push({ id, at: Date.now() });
        await new Promise((r) => setTimeout(r, 15));
        concurrent -= 1;
        if (shouldFail) throw new Error('Falha simulada');
        return { ok: true, id };
      };

      const r1 = await q.enqueue(mockTenant, { jobKey: 'billing:1', category: 'billing', run: makeJob('b1') });
      const rDup = await q.enqueue(mockTenant, { jobKey: 'billing:1', category: 'billing', run: makeJob('b1-dup') });
      const r2 = await q.enqueue(mockTenant, { jobKey: 'agenda:2', category: 'agenda', run: makeJob('a2', true) });
      const r3 = await q.enqueue(mockTenant, { jobKey: 'billing:3', category: 'billing', run: makeJob('b3') });

      assert.strictEqual(r1.queued, true);
      assert.strictEqual(rDup.deduplicated, true, 'jobKey duplicado deve ser bloqueado');
      assert.strictEqual(r2.queued, true);
      assert.strictEqual(r3.queued, true);

      // Aguarda drenagem completa
      const deadline = Date.now() + 2000;
      while (q.getQueueStats(mockTenant.id).running && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      // Espera extra para último finally
      await new Promise((r) => setTimeout(r, 30));

      const stats = q.getQueueStats(mockTenant.id);
      assert.strictEqual(maxConcurrent, 1, 'Execução deve ser estritamente serializada (1 por vez)');
      assert.strictEqual(stats.completedCount, 2, 'Jobs b1 e b3 devem completar');
      assert.strictEqual(stats.failedCount, 1, 'Falha em a2 deve ser contabilizada sem travar b3');
      assert.strictEqual(timestamps.length, 3, 'Todos os 3 jobs únicos devem ter rodado');

      const gap1to2 = timestamps[1].at - timestamps[0].at;
      assert.ok(gap1to2 >= 50, `Espaçamento entre jobs deve respeitar minDelayMs (foi ${gap1to2}ms)`);
    });
  } finally {
    await cleanup();
  }

  console.log('\n======================================================================');
  console.log(` RESULTADO FINAL: ${passed} passaram | ${failed} falharam`);
  console.log('======================================================================\n');

  await prisma.$disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Erro fatal na suíte:', err);
  await prisma.$disconnect();
  process.exit(1);
});
