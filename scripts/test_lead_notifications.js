const assert = require('assert');
const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const leadNotif = require('../src/modules/notifications/leadNotificationService');

async function run() {
  console.log('🧪 Testando Fluxo Solicitar Projeto + 4 Notificações Automáticas (Rodada 2)...');

  // 1. Sanitização de WhatsApp BR (garantindo DDI 55)
  assert.strictEqual(leadNotif.sanitizeWhatsAppBr('(51) 99999-9999'), '5551999999999');
  assert.strictEqual(leadNotif.sanitizeWhatsAppBr('+55 (51) 98888-7777'), '5551988887777');
  assert.strictEqual(leadNotif.sanitizeWhatsAppBr('051 99123-4567'), '5551991234567');
  assert.strictEqual(leadNotif.sanitizeWhatsAppBr('5551999999999'), '5551999999999');
  assert.strictEqual(leadNotif.sanitizeWhatsAppBr('(51) 3545-1234'), '555135451234');
  console.log('✅ 1. Sanitização de telefone BR + DDI 55 validada.');

  // 2. Modelos das 4 mensagens + anti-XSS no HTML de e-mail
  const sampleLead = {
    id: 'test-lead-1',
    name: 'João Silva',
    company: '@barbeariadojoao',
    niche: 'Outro: Barbearia Premium',
    interests: ['Site Institucional', 'IA para WhatsApp', 'Automação de Processos'],
    otherInterest: null,
    urgency: 'O quanto antes',
    phone: '(51) 99876-5432',
    email: 'joao@gmail.com',
    message: 'Quero captar clientes pelo Google & <automatizar> agendamentos.'
  };

  const waClient = leadNotif.buildClientWhatsAppText(sampleLead);
  assert(waClient.includes('Olá, João! Tudo bem?'));
  assert(waClient.includes('Site Institucional, IA para WhatsApp, Automação de Processos'));
  assert(waClient.includes('aqui na NEO.'));

  const waAdmin = leadNotif.buildAdminWhatsAppText(sampleLead);
  assert(waAdmin.includes('🚀 Novo Lead no Site!'));
  assert(waAdmin.includes('Empresa / Instagram: @barbeariadojoao'));
  assert(waAdmin.includes('Prazo: O quanto antes'));
  assert(waAdmin.includes('https://wa.me/5551998765432'));

  const emailClient = leadNotif.buildClientEmailPayload(sampleLead);
  assert.strictEqual(emailClient.subject, 'Recebemos sua solicitação de projeto — NEO');
  assert(emailClient.html.includes('24h úteis'));
  assert(emailClient.html.includes('&lt;automatizar&gt;'), 'HTML do e-mail deve escapar caracteres especiais');

  const emailAdmin = leadNotif.buildAdminEmailPayload(sampleLead);
  assert.strictEqual(emailAdmin.subject, '[Novo Projeto] João Silva — Site Institucional');
  assert(emailAdmin.html.includes('https://wa.me/5551998765432'));
  assert(emailAdmin.html.includes('O quanto antes'));
  console.log('✅ 2. Modelos das 4 notificações (WhatsApp & E-mail, Cliente & Admin) + escape HTML validados.');

  // 3. Resiliência Promise.allSettled (nunca quebra mesmo sem API keys configuradas)
  const settled = await leadNotif.dispatchLeadNotifications(sampleLead, { delayMinMs: 0, delayMaxMs: 0 });
  assert(settled && typeof settled === 'object');
  assert(['skipped', 'sent', 'failed'].includes(settled.whatsappClient.status));
  assert(['skipped', 'sent', 'failed'].includes(settled.emailClient.status));
  console.log('✅ 3. Disparo paralelo via Promise.allSettled resiliente a falhas/chaves ausentes.');

  // 4. Integração HTTP: POST /api/public/leads salva primeiro com urgency e retorna 201 rápido
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://localhost:${port}`;
  let createdId = null;

  try {
    // 4a. Deve rejeitar e-mail inválido
    const badEmailRes = await fetch(`${baseUrl}/api/public/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Teste Inválido',
        niche: 'Saúde & Clínicas',
        interests: ['Site Institucional'],
        urgency: 'Próximos 30 dias',
        phone: '(51) 99999-9999',
        email: 'email-invalido'
      })
    });
    assert.strictEqual(badEmailRes.status, 400);

    // 4b. Deve salvar lead completo com urgency e retornar 201 imediatamente (< 1.5s)
    const t0 = Date.now();
    const okRes = await fetch(`${baseUrl}/api/public/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Maria QA Rodada 2',
        company: '@clinica.maria',
        niche: 'Saúde & Clínicas',
        interests: ['Site Institucional', 'Automação de Processos'],
        urgency: 'Próximos 30 dias',
        phone: '(51) 99111-2233',
        email: 'maria.qa@gmail.com',
        message: 'Preciso de um site institucional e automação no WhatsApp.'
      })
    });
    const elapsedMs = Date.now() - t0;
    const okData = await okRes.json();
    assert.strictEqual(okRes.status, 201, `Esperado 201, recebeu ${okRes.status}: ${JSON.stringify(okData)}`);
    assert.strictEqual(okData.success, true);
    assert.strictEqual(okData.lead.urgency, 'Próximos 30 dias');
    assert(elapsedMs < 2000, `Resposta HTTP não deve travar aguardando notificações (${elapsedMs}ms)`);
    createdId = okData.lead.id;

    // 4c. Confirmar persistência real no banco
    const saved = await prisma.serviceLead.findUnique({ where: { id: createdId } });
    assert(saved, 'Lead deve estar salvo no banco de dados');
    assert.strictEqual(saved.urgency, 'Próximos 30 dias');
    assert.strictEqual(saved.company, '@clinica.maria');
    console.log(`✅ 4. POST /api/public/leads salvou primeiro no banco (urgency persistida) em ${elapsedMs}ms.`);
  } finally {
    if (createdId) {
      await prisma.serviceLead.delete({ where: { id: createdId } }).catch(() => {});
      await prisma.systemNotification
        .deleteMany({ where: { title: { contains: 'Maria QA Rodada 2' } } })
        .catch(() => {});
    }
    server.close();
    await prisma.$disconnect();
  }

  console.log('\n🎉 TODOS OS TESTES DA RODADA 2 (LEADS + NOTIFICAÇÕES) PASSARAM COM SUCESSO!');
}

run().catch((err) => {
  console.error('❌ Erro no teste de leads/notificações:', err);
  process.exit(1);
});
