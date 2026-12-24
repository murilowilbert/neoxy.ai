/**
 * Suíte Automatizada de Testes — Serviço de E-mail SMTP (Hostinger 465->587) & Template Multi-Tenant NEO
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const emailService = require('../src/modules/notifications/emailService');
const { renderTenantEmailTemplate, escapeHtml } = require('../src/modules/notifications/emailTemplate');

let passed = 0;

function pass(label) {
  passed += 1;
  console.log(`  ✅ ${label}`);
}

async function main() {
  console.log('\n📧 Iniciando Suíte de Testes — E-mail SMTP Multi-Tenant NEO...\n');

  // 1. Escape XSS no template
  const maliciousName = '<script>alert("xss")</script> Empresa Teste';
  const rendered = renderTenantEmailTemplate({
    tenant: { name: maliciousName },
    customerName: 'Murilo <img src=x onerror=alert(1)>',
    badgeText: 'ORÇAMENTO #Q2PH',
    title: 'Seu orçamento está pronto',
    introText: 'Segue em anexo o PDF completo do seu orçamento.',
    summaryRows: [
      { label: 'Código', value: '#Q2PH' },
      { label: 'Data', value: '23/12/2026' },
      { label: 'Serviços', value: 'Desentupimento de pia, Limpeza de caixa de gordura' },
      { label: 'Valor total', value: 'R$ 1.230,00', highlight: true }
    ],
    attachmentLabel: 'Orcamento_Q2PH_Murilo.pdf',
    companyEmail: 'contato@desentupidoraguri.com.br',
    companyPhones: ['(51) 99132-5265'],
    companyAddress: 'Taquara - RS',
    logoUrl: 'https://useneo.tech/api/public/tenants/desentupidora-guri/logo.png',
    senderEmail: 'noreply@useneo.tech'
  });

  assert.ok(!rendered.html.includes('<script>'), 'Template HTML não deve conter <script> sem escape');
  assert.ok(!rendered.html.includes('<img src=x onerror='), 'Template HTML deve escapar tags injetadas no nome do cliente');
  assert.ok(rendered.html.includes('https://useneo.tech/api/public/tenants/desentupidora-guri/logo.png'), 'Template HTML deve usar URL HTTPS pública da logo');
  assert.ok(!rendered.html.includes('cid:company-logo'), 'Não deve usar cid:company-logo quando logoUrl HTTPS for informada');
  assert.ok(rendered.html.includes('email-dot-bg.png'), 'Template HTML deve aplicar textura de bolinhas NEO no fundo');
  assert.ok(!/radial-gradient/i.test(rendered.html), 'Template HTML não deve usar radial-gradient inline (Gmail descarta)');
  assert.ok(!/#D4FF00/i.test(rendered.html), 'Template HTML neutro não deve usar destaque neon #D4FF00');
  assert.ok(!/#0A0A0B/i.test(rendered.html), 'Template HTML neutro não deve usar blocos pretos #0A0A0B');
  assert.ok(rendered.html.includes('neo_cubo_logo.png'), 'Rodapé deve conter cubo hexagonal oficial da NEO');
  assert.ok(rendered.html.includes('neo_logo.png'), 'Rodapé deve conter wordmark oficial NEO');
  assert.ok(rendered.html.includes('Feito com'), 'Rodapé deve exibir selo Feito com NEO');
  assert.ok(rendered.html.includes('Mensagem automática'), 'Deve avisar explicitamente que é mensagem automática');
  assert.ok(rendered.html.includes('mailto:contato@desentupidoraguri.com.br'), 'Deve direcionar dúvidas ao e-mail da empresa responsável');
  assert.ok(rendered.html.includes('noreply@useneo.tech'), 'Deve mencionar o remetente automático');
  assert.ok(rendered.text.includes('contato@desentupidoraguri.com.br'), 'Versão texto simples deve incluir e-mail da empresa');
  pass('1. Template HTML multi-tenant: logo HTTPS (sem anexo), selo Feito com NEO, aviso automático, e-mail responsável e escape XSS validados');

  // 2. Versão sem logo (monograma fallback)
  const noLogo = renderTenantEmailTemplate({
    tenant: { name: 'Pet Shop Amigo' },
    customerName: 'Ana',
    badgeText: 'COBRANÇA',
    title: 'Lembrete de pagamento',
    introText: 'Sua cobrança vence amanhã.',
    summaryRows: [{ label: 'Valor', value: 'R$ 110,00', highlight: true }],
    companyEmail: 'financeiro@petshopamigo.com.br',
    hasInlineLogo: false,
    senderEmail: 'noreply@useneo.tech'
  });
  assert.ok(!noLogo.html.includes('cid:company-logo'), 'Sem logo, não deve renderizar img cid');
  assert.ok(noLogo.html.includes('PA'), 'Sem logo, deve exibir monograma da empresa');
  pass('2. Template HTML sem logo exibe monograma elegante da empresa');

  // 3. Anti-Header-Injection
  assert.strictEqual(emailService.stripHeaderNewlines('NEO\r\nBcc:evil@x.com'), 'NEO Bcc:evil@x.com');
  let badToRejected = false;
  try {
    await emailService.sendEmail(
      { to: 'a@b.com\r\nBcc:evil@c.com', subject: 'Teste', html: '<p>ok</p>' },
      { cfg: { smtpHost: 'smtp.hostinger.com', smtpPort: 465, smtpUser: 'u', smtpPass: 'p', senderAddress: 'noreply@useneo.tech', rawFrom: 'NEO <noreply@useneo.tech>' } }
    );
  } catch {
    badToRejected = true;
  }
  assert.strictEqual(badToRejected, true, 'Deve rejeitar destinatário com quebra de linha / Header Injection');
  pass('3. Proteção Anti-Header-Injection (\\r\\n) validada');

  // 4. Fallback automático 465 (SSL) -> 587 (STARTTLS)
  const attemptsLog = [];
  const resFallback = await emailService.sendEmail(
    {
      to: 'cliente@exemplo.com.br',
      fromName: 'Desentupidora Guri',
      replyTo: 'contato@desentupidoraguri.com.br',
      subject: 'Orçamento #Q2PH — Desentupidora Guri',
      html: rendered.html,
      text: rendered.text,
      attachments: [
        { filename: 'Orcamento.pdf', content: Buffer.from('%PDF-1.4 test'), contentType: 'application/pdf' }
      ]
    },
    {
      cfg: {
        smtpHost: 'smtp.hostinger.com',
        smtpPort: 465,
        smtpSecure: true,
        smtpUser: 'noreply@useneo.tech',
        smtpPass: 'senha-fake-teste',
        senderAddress: 'noreply@useneo.tech',
        rawFrom: 'NEO <noreply@useneo.tech>'
      },
      createTransport: (opts) => {
        attemptsLog.push({ port: opts.port, secure: opts.secure, requireTLS: Boolean(opts.requireTLS) });
        return {
          sendMail: async (mailOpts) => {
            if (opts.port === 465) {
              const err = new Error('Connection timeout on 465');
              err.code = 'ETIMEDOUT';
              throw err;
            }
            assert.strictEqual(mailOpts.replyTo, 'contato@desentupidoraguri.com.br');
            assert.ok(mailOpts.from.includes('<noreply@useneo.tech>'));
            return { messageId: '<mock-587@useneo.tech>' };
          },
          close: () => {}
        };
      }
    }
  );
  assert.strictEqual(attemptsLog.length, 2, 'Deve tentar porta 465 e cair automaticamente para 587');
  assert.deepStrictEqual(attemptsLog[0], { port: 465, secure: true, requireTLS: false });
  assert.deepStrictEqual(attemptsLog[1], { port: 587, secure: false, requireTLS: true });
  assert.strictEqual(resFallback.status, 'sent');
  assert.strictEqual(resFallback.port, 587);
  assert.strictEqual(resFallback.mode, 'STARTTLS');
  pass('4. Fallback automático SMTP porta 465 (SSL) → 587 (STARTTLS) validado com Reply-To preservado');

  // 5. EAUTH não deve tentar fallback desnecessário
  let authAttempts = 0;
  let authThrown = false;
  try {
    await emailService.sendEmail(
      { to: 'cliente@exemplo.com.br', subject: 'Teste Auth', html: '<p>ok</p>' },
      {
        cfg: {
          smtpHost: 'smtp.hostinger.com',
          smtpPort: 465,
          smtpSecure: true,
          smtpUser: 'noreply@useneo.tech',
          smtpPass: 'errada',
          senderAddress: 'noreply@useneo.tech',
          rawFrom: 'NEO <noreply@useneo.tech>'
        },
        createTransport: () => {
          authAttempts += 1;
          return {
            sendMail: async () => {
              const err = new Error('Invalid login');
              err.code = 'EAUTH';
              throw err;
            },
            close: () => {}
          };
        }
      }
    );
  } catch (err) {
    authThrown = err.code === 'EAUTH';
  }
  assert.strictEqual(authThrown, true);
  assert.strictEqual(authAttempts, 1, 'Erro EAUTH não deve repetir tentativa na porta 587');
  pass('5. Erro de autenticação (EAUTH) interrompe imediatamente sem tentar fallback');

  // 6. Salva prévia HTML em scratch para inspeção visual
  const previewDir = path.join(
    'C:',
    'Users',
    'Murilo Wilbert',
    '.gemini',
    'antigravity',
    'brain',
    '96cf6ada-3681-4c79-a36a-049b8f5ad7b5',
    'scratch'
  );
  if (fs.existsSync(previewDir) || (() => { try { fs.mkdirSync(previewDir, { recursive: true }); return true; } catch { return false; } })()) {
    const cleanPreview = renderTenantEmailTemplate({
      tenant: { name: 'Desentupidora Guri' },
      customerName: 'Murilo Henrique Wilbert',
      badgeText: 'ORÇAMENTO #Q2PH',
      title: 'Seu orçamento está pronto',
      introText: 'Segue em anexo o PDF completo do seu orçamento #Q2PH, preparado pela equipe da Desentupidora Guri.',
      summaryRows: [
        { label: 'Código', value: '#Q2PH' },
        { label: 'Data', value: '23/12/2026' },
        { label: 'Serviços', value: 'Desentupimento de pia, Limpeza de caixa de gordura' },
        { label: 'Valor total', value: 'R$ 1.230,00', highlight: true }
      ],
      attachmentLabel: 'Orcamento_Q2PH_Murilo.pdf',
      companyEmail: 'contato@desentupidoraguri.com.br',
      companyPhones: ['(51) 99132-5265'],
      companyAddress: 'Taquara - RS',
      logoUrl: 'https://useneo.tech/api/public/tenants/desentupidora-guri/logo.png',
      senderEmail: 'noreply@useneo.tech'
    });
    fs.writeFileSync(path.join(previewDir, 'email-preview-orcamento.html'), cleanPreview.html, 'utf8');
  }

  console.log(`\n🎉 Suíte de E-mail aprovada: ${passed}/5 testes passaram!\n`);
}

main().catch((err) => {
  console.error('\n❌ [FAIL] Erro na suíte de E-mail:', err);
  process.exit(1);
});
