/**
 * Suíte completa de verificação de Inteligência da IA e Integrações Automáticas com o Sistema NEO.
 * Valida:
 *   Bloco 1 (Determinístico):
 *     - Chave PIX oficial injetada no prompt
 *     - Variantes / faixas de preço por porte (ServiceItem.variants)
 *     - Busca ampla de serviços/catálogo vs item inexistente (Zero-Invenção)
 *     - Reconhecimento automático de perfil do cliente cadastrado (CRM Client)
 *     - Contexto de Orçamentos/Vendas (SalesQuote) + envio de PDF com proteção Anti-IDOR
 *     - Conciliação automática de comprovante PIX -> Cobrança (PAYMENT_REPORTED + Sino)
 *     - Pausa humana válida somente até o fim do dia + retomada automática no dia seguinte
 *   Bloco 2 (IA Real com Gemini — quando GEMINI_API_KEY estiver configurada):
 *     - Saudação simples em 1 bolha natural
 *     - Consulta real de chave PIX configurada sem handoff
 *     - Consulta ampla de serviços reais da empresa sem inventar
 *     - Consulta de preços por porte (variants) em serviço
 *     - Consulta de orçamento real do cliente + emissão automática de [SEND_QUOTE_PDF]
 *     - Zero-invenção + [MISSED_DEMAND] + [HANDOFF] para item inexistente
 *     - Cancelamento automático de agendamento via [CANCEL_APPOINTMENT]
 *     - Silêncio inteligente [NO_RESPONSE] ao encerrar
 */

const assert = require('assert');
const prisma = require('../src/database/prisma');
const tenantService = require('../src/modules/tenants/tenantService');
const stockService = require('../src/modules/stock/stockService');
const promptFactory = require('../src/modules/ai/promptFactory');
const aiService = require('../src/modules/ai/aiService');
const crmExtensions = require('../src/modules/business/crmExtensionsService');
const salesService = require('../src/modules/business/salesService');
const billingService = require('../src/modules/business/billingService');
const agendaService = require('../src/modules/business/agendaService');
const chatSessionService = require('../src/modules/chat/chatSessionService');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const { geminiApiKey } = require('../src/config');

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
  console.log(' 🧠 NEO — AUDITORIA DE INTELIGÊNCIA DA IA & INTEGRAÇÕES DO SISTEMA');
  console.log('======================================================================\n');

  const guri = await tenantService.getTenantBySlug('desentupidora-guri');
  const petshop = await tenantService.getTenantBySlug('petshop-demo');
  assert.ok(guri, 'Tenant desentupidora-guri deve existir');
  assert.ok(petshop, 'Tenant petshop-demo deve existir');

  // =========================================================================
  // BLOCO 1: INTEGRAÇÕES DETERMINÍSTICAS COM O SISTEMA
  // =========================================================================
  console.log('⚙️  Bloco 1: Conferência Automática de Dados & Ações do Sistema');

  await runTest('Prompt injeta Chave PIX oficial configurada no estabelecimento', async () => {
    const sysPrompt = promptFactory.buildSystemPrompt(guri);
    assert.ok(sysPrompt.includes('20.070.556/0001-61'), 'System prompt deve conter a chave PIX real da empresa');
    assert.ok(/Chave PIX Oficial/i.test(sysPrompt), 'Deve identificar explicitamente a Chave PIX Oficial');
  });

  await runTest('databaseAdapter expõe ServiceItem.variants (preços por porte) corretamente', async () => {
    await stockService.refreshCache(petshop);
    const results = await stockService.searchProduct(petshop, 'banho tosa');
    const banho = results.find((r) => String(r['modelo/produto'] || '').toLowerCase().includes('banho'));
    assert.ok(banho, 'Deve encontrar Banho & Tosa');
    assert.ok(Array.isArray(banho.preços_por_porte) && banho.preços_por_porte.length === 3, 'Deve trazer os 3 portes de variants');
    assert.ok(banho.preços_por_porte.some((p) => p.preço === 'R$55,00'), 'Deve incluir Porte P (R$55,00)');
    assert.ok(banho.preços_por_porte.some((p) => p.preço === 'R$110,00'), 'Deve incluir Porte G (R$110,00)');
  });

  await runTest('stockService: pergunta ampla retorna serviços reais e item inexistente retorna vazio', async () => {
    await stockService.refreshCache(guri);
    const broad = await stockService.searchProduct(guri, 'quais serviços vocês fazem?');
    assert.ok(broad.length >= 5, `Esperado >= 5 serviços em busca ampla, veio ${broad.length}`);
    assert.ok(
      broad.some((i) => i.preço === 'Sob orçamento' || String(i.preço).startsWith('R$')),
      'Serviços com preço 0 devem aparecer como "Sob orçamento"'
    );

    const nonexistent = await stockService.searchProduct(guri, 'vocês vendem cimento votoran 50kg?');
    assert.strictEqual(nonexistent.length, 0, 'Item realmente inexistente não pode inventar match falso');
  });

  await runTest('CRM Profile: reconhece cliente cadastrado pelo telefone (12/13 dígitos) e injeta endereço', async () => {
    const ctx13 = await crmExtensions.buildCustomerProfileContext(guri.id, '5551988556677');
    const ctx12 = await crmExtensions.buildCustomerProfileContext(guri.id, '555188556677');
    assert.ok(ctx13.includes('Restaurante Sabor do Sul'), 'Deve reconhecer cliente com 13 dígitos');
    assert.ok(ctx13.includes('Av. Borges de Medeiros, 840'), 'Deve incluir endereço salvo no cadastro');
    assert.ok(ctx12.includes('Restaurante Sabor do Sul'), 'Deve reconhecer variante de 12 dígitos');
  });

  await runTest('Vendas/Orçamentos: injeta orçamentos reais do cliente e gera PDF com Anti-IDOR', async () => {
    const ownerPhone = '555135452377';
    const otherPhone = '5551999000111';

    const ctxOwner = await salesService.buildCustomerQuotesContext(guri, ownerPhone);
    const ctxOther = await salesService.buildCustomerQuotesContext(guri, otherPhone);
    assert.ok(ctxOwner.includes('#39KJ') && ctxOwner.includes('1.200,00'), 'Deve listar orçamento real #39KJ do cliente');
    assert.strictEqual(ctxOther, '', 'Outro telefone não pode ver orçamentos de terceiros');

    // Envio autorizado (sem instanceName apenas valida preparação + geração do PDF real)
    const okPdf = await salesService.sendOwnedSalesQuotePdfForCustomer(guri, ownerPhone, {
      code: '39KJ',
      instanceName: null
    });
    assert.strictEqual(okPdf.prepared, true);
    assert.strictEqual(okPdf.quoteCode, '39KJ');
    assert.ok(okPdf.pdfBytes > 5000, 'PDF real do orçamento deve ser gerado');

    // Tentativa IDOR de outro telefone pedindo o mesmo orçamento pelo ID exato
    const idorAttempt = await salesService.sendOwnedSalesQuotePdfForCustomer(guri, otherPhone, {
      quoteId: okPdf.quoteId,
      instanceName: null
    });
    assert.strictEqual(idorAttempt.sent, false);
    assert.strictEqual(idorAttempt.prepared, undefined, 'Anti-IDOR: outro cliente não pode acessar orçamento alheio');
  });

  await runTest('Cobranças: comprovante PIX [DOC_EXTRACT] concilia cobrança aberta -> PAYMENT_REPORTED', async () => {
    const receiptPhone = '5551997766554';
    const todayIso = billingService.getBrtNowParts().todayIso;
    const openDoc = await prisma.documentSubmission.create({
      data: {
        tenantId: guri.id,
        customerName: 'Cliente Teste Recibo IA',
        customerPhone: receiptPhone,
        docType: 'BOLETO',
        title: 'Serviço Hidrojateamento Teste IA',
        amount: 280.0,
        dueDate: todayIso,
        status: 'OPEN'
      }
    });

    try {
      const reconciled = await billingService.reconcileCustomerPaymentReceipt(guri.id, receiptPhone, {
        customerName: 'Cliente Teste Recibo IA',
        mediaUrl: '/uploads/comprovante-teste.jpg',
        docExtract: {
          docType: 'PIX',
          title: 'Comprovante PIX',
          amount: 280.0,
          dueDate: todayIso,
          summary: 'PIX pago R$ 280,00'
        }
      });

      assert.strictEqual(reconciled.id, openDoc.id, 'Deve conciliar na cobrança aberta existente');
      assert.strictEqual(reconciled.reconciledExistingBilling, true);
      assert.strictEqual(reconciled.status, 'PAYMENT_REPORTED', 'Status deve virar PAYMENT_REPORTED');
      assert.strictEqual(reconciled.fileUrl, '/uploads/comprovante-teste.jpg', 'Deve anexar o comprovante salvo');
    } finally {
      await prisma.documentSubmission.delete({ where: { id: openDoc.id } }).catch(() => {});
      await prisma.systemNotification
        .deleteMany({ where: { targetTenantId: guri.id, title: { contains: 'Cliente Teste Recibo IA' } } })
        .catch(() => {});
    }
  });

  await runTest('Pausa Humana no dia + Retomada Automática no dia seguinte', async () => {
    const testPhone = '5551996655443';
    try {
      const paused = await chatSessionService.pauseSessionUntilEndOfDay(guri.id, testPhone, {
        reason: 'human_inbox_reply',
        timezone: 'America/Sao_Paulo'
      });
      assert.strictEqual(await chatSessionService.isSessionPaused(paused), true, 'Deve estar pausado hoje');

      // Simula virada do dia (ontem 23:59:59)
      const yesterday = new Date(Date.now() - 2 * 60 * 60 * 1000);
      await prisma.chatSession.update({
        where: { id: paused.id },
        data: { pausedUntil: yesterday }
      });
      const expired = await prisma.chatSession.findUnique({ where: { id: paused.id } });
      assert.strictEqual(await chatSessionService.isSessionPaused(expired), false, 'Pausa de ontem deve expirar automaticamente');

      const afterReset = await prisma.chatSession.findUnique({ where: { id: paused.id } });
      assert.strictEqual(afterReset.state, 'IDLE', 'Sessão deve voltar automaticamente para IDLE');
      assert.strictEqual(afterReset.pausedUntil, null, 'pausedUntil deve ser limpo automaticamente');
    } finally {
      await prisma.chatSession.deleteMany({ where: { tenantId: guri.id, customerPhone: testPhone } }).catch(() => {});
    }
  });

  // =========================================================================
  // BLOCO 2: TESTES AO VIVO COM GEMINI (INTELIGÊNCIA REAL DO BOT)
  // =========================================================================
  const hasRealGeminiKey = Boolean(
    (process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey) &&
      (process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey) !== 'sua_chave_gemini_aqui'
  );

  if (!hasRealGeminiKey) {
    console.log('\n⚠️  Bloco 2 (Gemini ao vivo) pulado: GEMINI_API_KEY não configurada.');
  } else {
    console.log('\n✨ Bloco 2: Testes Reais com Gemini (Inteligência, Ações Automáticas & Humanizer)');

    const aiTestPhone = '5551990011223';
    const cleanupAiTestPhone = async (tenantId, phone) => {
      await prisma.chatMessage.deleteMany({ where: { tenantId, customerPhone: phone } }).catch(() => {});
      await prisma.chatSession.deleteMany({ where: { tenantId, customerPhone: phone } }).catch(() => {});
      await prisma.whatsAppContact.deleteMany({ where: { tenantId, phone } }).catch(() => {});
    };

    await runTest('Gemini ao vivo: saudação simples ("oi") -> resposta curta em 1 bolha, sem clichê nem handoff', async () => {
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: 'oi',
        chatHistory: [],
        stockContext: []
      });
      assert.strictEqual(res.isNoResponse, false, 'Nunca silenciar saudação');
      assert.strictEqual(res.isHandoff, false, 'Saudação não deve acionar handoff');
      assert.ok(res.text.length >= 8 && res.text.length <= 220, `Saudação deve ser concisa (veio ${res.text.length} chars): "${res.text}"`);
      const bubbles = res.text.split('\n\n').filter(Boolean);
      assert.ok(bubbles.length <= 2, `Saudação deve ser curta (1-2 bolhas), veio ${bubbles.length}`);
      assert.ok(!/^\*[^*]+:\*/.test(res.text), 'IA nunca deve assinar com prefixo humano');
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}"`);
    });

    await runTest('Gemini ao vivo: responde chave PIX real da empresa automaticamente sem handoff', async () => {
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: 'qual a chave pix de vocês pra eu pagar?',
        chatHistory: [],
        stockContext: []
      });
      assert.ok(res.text.includes('20.070.556/0001-61'), `Deve informar a chave PIX real. Resposta: "${res.text}"`);
      assert.strictEqual(res.isHandoff, false, 'Informar chave PIX não precisa pausar em handoff');
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}"`);
    });

    await runTest('Gemini ao vivo: pergunta ampla de serviços responde com serviços reais sem inventar', async () => {
      const stockCtx = await stockService.searchProduct(guri, 'quais serviços vocês fazem?');
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: 'quais serviços vocês fazem?',
        chatHistory: [],
        stockContext: stockCtx
      });
      assert.strictEqual(res.missedDemands.length, 0, 'Não deve gerar demanda perdida para serviços existentes');
      assert.ok(
        /desentup|limpeza|fossa|gordura|hidro|calha|sumidouro/i.test(res.text),
        `Deve mencionar serviços reais cadastrados. Resposta: "${res.text}"`
      );
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}"`);
    });

    await runTest('Gemini ao vivo: informa preços por porte (variants) do Pet Shop automaticamente', async () => {
      const stockCtx = await stockService.searchProduct(petshop, 'quanto custa banho e tosa?');
      const res = await aiService.generateResponse({
        tenant: petshop,
        customerText: 'quanto custa o banho e tosa higiênica?',
        chatHistory: [],
        stockContext: stockCtx
      });
      assert.ok(
        /55|75|110/.test(res.text),
        `Deve informar valores reais das variantes (55/75/110). Resposta: "${res.text}"`
      );
      assert.strictEqual(res.isHandoff, false, 'Consulta de preço cadastrado não precisa de handoff');
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}"`);
    });

    await runTest('Gemini ao vivo: consulta orçamento real do cliente e aciona [SEND_QUOTE_PDF] automaticamente', async () => {
      const ownerPhone = '555135452377';
      const quotesCtx = await salesService.buildCustomerQuotesContext(guri, ownerPhone);
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: 'pode me mandar o PDF do meu orçamento 39KJ? qual era o valor total mesmo?',
        chatHistory: [],
        stockContext: [],
        customerQuotesContext: quotesCtx
      });
      assert.ok(/1\.?200/.test(res.text), `Deve citar o valor real R$ 1.200,00. Resposta: "${res.text}"`);
      assert.ok(res.sendQuotePdf && (res.sendQuotePdf.quoteId || res.sendQuotePdf.code), `Deve emitir [SEND_QUOTE_PDF]. Raw: ${res.rawText}`);
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}" | Tag: ${JSON.stringify(res.sendQuotePdf)}`);
    });

    await runTest('Gemini ao vivo: zero-invenção -> item inexistente aciona [MISSED_DEMAND] + [HANDOFF]', async () => {
      const stockCtx = await stockService.searchProduct(guri, 'vocês vendem cimento votoran 50kg?');
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: 'vocês vendem cimento votoran 50kg?',
        chatHistory: [],
        stockContext: stockCtx
      });
      assert.strictEqual(res.isHandoff, true, `Deve acionar [HANDOFF] para item inexistente. Raw: ${res.rawText}`);
      assert.ok(res.missedDemands.length >= 1, `Deve emitir [MISSED_DEMAND]. Raw: ${res.rawText}`);
      assert.ok(!/R\$\s*\d/.test(res.text), `Não pode inventar preço para item inexistente. Resposta: "${res.text}"`);
      console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}" | Missed: ${JSON.stringify(res.missedDemands)}`);
    });

    await runTest('Gemini ao vivo (ponta a ponta): cliente cancela agendamento real e banco atualiza automaticamente', async () => {
      await cleanupAiTestPhone(guri.id, aiTestPhone);
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const appt = await prisma.appointment.create({
        data: {
          tenantId: guri.id,
          title: 'Limpeza de caixa de gordura',
          customerName: 'João Teste IA',
          customerPhone: aiTestPhone,
          scheduledAt: tomorrow,
          status: 'CONFIRMED',
          confirmationStatus: 'CONFIRMED',
          source: 'PANEL'
        }
      });

      try {
        const res = await messageQueueService.processQueueItemDirect({
          tenant: guri,
          customerPhone: aiTestPhone,
          text: 'Oi, surgiu um imprevisto aqui, preciso cancelar meu agendamento de amanhã da caixa de gordura por favor'
        });

        const afterAppt = await prisma.appointment.findUnique({ where: { id: appt.id } });
        assert.strictEqual(afterAppt.status, 'CANCELLED', `Agendamento deve ser cancelado automaticamente no banco! Resposta: "${res.text}" | Raw: ${res.rawText}`);
        assert.strictEqual(afterAppt.confirmationStatus, 'DECLINED');
        console.log(`     ↳ Resposta IA: "${res.text.replace(/\n/g, ' \\n ')}" | Banco: status=${afterAppt.status}`);
      } finally {
        await prisma.appointment.delete({ where: { id: appt.id } }).catch(() => {});
        await prisma.systemNotification
          .deleteMany({ where: { targetTenantId: guri.id, title: { contains: 'João Teste IA' } } })
          .catch(() => {});
        await cleanupAiTestPhone(guri.id, aiTestPhone);
      }
    });

    await runTest('Gemini ao vivo: silêncio inteligente [NO_RESPONSE] quando cliente só manda "👍" no final', async () => {
      const now = new Date();
      const res = await aiService.generateResponse({
        tenant: guri,
        customerText: '👍',
        chatHistory: [
          { role: 'user', content: 'qual o horário de atendimento de vocês?', createdAt: new Date(now.getTime() - 120000) },
          { role: 'model', content: 'Atendemos de segunda a sexta das 08h às 18h. Precisa de mais alguma coisa?', createdAt: new Date(now.getTime() - 90000) },
          { role: 'user', content: 'era só isso mesmo, obrigado!', createdAt: new Date(now.getTime() - 60000) },
          { role: 'model', content: 'Por nada! Qualquer coisa é só chamar por aqui.', createdAt: new Date(now.getTime() - 30000) }
        ],
        stockContext: []
      });
      assert.strictEqual(res.isNoResponse, true, `Deve ativar [NO_RESPONSE] no encerramento. Raw: "${res.rawText}"`);
    });
  }

  console.log('\n======================================================================');
  console.log(` RESULTADO FINAL: ${passed} passaram | ${failed} falharam`);
  console.log('======================================================================\n');

  await prisma.$disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Erro fatal na auditoria de IA:', err);
  await prisma.$disconnect();
  process.exit(1);
});
