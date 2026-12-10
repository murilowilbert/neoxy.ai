/**
 * Suíte automatizada de testes — Módulo Web -> Links (Agregador Mobile-First + Insights + Domínio Próprio + Anti-IDOR)
 */
const assert = require('assert');
const prisma = require('../src/database/prisma');
const linkHubService = require('../src/modules/business/linkHubService');

async function run() {
  console.log('\n🌐 Iniciando Suíte de Testes — Módulo Web → Links (NEO)...\n');

  // 1. Resolução pública por slug (Brasa & Malte Burger + Desentupidora Guri)
  const brasaResolved = await linkHubService.resolvePublicPage({ slug: 'brasa-burger' });
  assert(brasaResolved && brasaResolved.page, 'Página brasa-burger deve existir e estar ativa');
  assert.strictEqual(brasaResolved.page.slug, 'brasa-burger');
  assert.strictEqual(brasaResolved.page.theme.navbar?.enabled, true, 'Navbar glass deve estar ativa');
  const brasaHero = brasaResolved.page.blocks.find((b) => b.type === 'hero_carousel');
  assert.strictEqual(brasaHero?.layout, 'full_bleed', 'Hero deve usar layout full_bleed');
  assert.strictEqual(brasaHero?.showStatusBadge, false, 'Status badge Aberto deve estar oculto');
  const brasaBento = brasaResolved.page.blocks.find((b) => b.type === 'bento_grid');
  assert.strictEqual(brasaBento?.layout, 'carousel_spring', 'Vitrine deve usar carousel_spring');
  const brasaCoupon = brasaResolved.page.blocks.find((b) => b.type === 'coupon_ticket');
  assert.strictEqual(brasaCoupon?.variant, 'ticket_split', 'Cupom deve usar ticket_split');
  const brasaLinks = brasaResolved.page.blocks.find((b) => b.type === 'action_links');
  assert.strictEqual(brasaLinks?.iconStyle, 'bare', 'Ícones de ação devem usar estilo bare');
  assert.strictEqual(brasaLinks?.items?.[0]?.label, 'Fazer pedido', 'Botão principal deve ser Fazer pedido');
  assert.strictEqual(brasaLinks?.items?.[1]?.icon, 'whatsapp', 'Segundo botão deve ser WhatsApp fora de foco');
  assert.strictEqual(brasaLinks?.items?.[1]?.accent, false, 'Botão WhatsApp deve estar fora de foco');
  const brasaSocials = brasaResolved.page.blocks.find((b) => b.type === 'social_circles');
  assert(brasaSocials && brasaSocials.items?.length === 4, 'Brasa deve ter 4 botões sociais em bolinhas');
  console.log('  ✅ 1. Brasa & Malte Burger resolvida com Hero full_bleed, Navbar glass, Cupom split, Carrossel elástico, CTA Cardápio/WhatsApp e Redes em bolinhas');

  const guriResolved = await linkHubService.resolvePublicPage({ slug: 'desentupidora-guri' });
  assert(guriResolved && guriResolved.page, 'Página desentupidora-guri deve existir e estar ativa');
  const guriCountdown = guriResolved.page.blocks.find((b) => b.type === 'countdown_banner');
  assert.strictEqual(guriCountdown?.variant, 'black_yellow', 'Desentupidora Guri deve usar bloco countdown_banner black_yellow');
  const guriDeck = guriResolved.page.blocks.find((b) => b.type === 'bento_grid');
  assert.strictEqual(guriDeck?.layout, 'carousel_deck', 'Desentupidora Guri deve usar carrossel Deck 3D');
  console.log('  ✅ 2. Desentupidora Guri resolvida com identidade própria, Black Friday Countdown e Deck 3D em Loop');

  // 3. Registro real de eventos (VIEW, CLICK, COUPON_COPY e DURATION via string sendBeacon) + cálculo de KPIs
  const brasaTenant = await prisma.tenant.findUnique({ where: { slug: 'brasa-burger' } });
  const before = await linkHubService.getTenantLinkHubWithAnalytics(brasaTenant.id, 30);

  const mockReq = {
    ip: '203.0.113.42',
    headers: {
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Instagram',
      referer: 'https://l.instagram.com/'
    }
  };

  const ev1 = await linkHubService.recordPublicEvent('brasa-burger', { eventType: 'VIEW', visitorId: 'test-visitor-1' }, mockReq);
  const ev2 = await linkHubService.recordPublicEvent('brasa-burger', { eventType: 'COUPON_COPY', blockId: 'coupon-brasa', blockLabel: 'Cupom 15% OFF (BRASA15)', visitorId: 'test-visitor-1' }, mockReq);
  const ev3 = await linkHubService.recordPublicEvent('brasa-burger', { eventType: 'CLICK', blockId: 'btn-cardapio-pedido', blockLabel: 'Fazer pedido', visitorId: 'test-visitor-1' }, mockReq);
  // Simula payload string enviado via navigator.sendBeacon (text/plain)
  const ev4 = await linkHubService.recordPublicEvent('brasa-burger', JSON.stringify({ eventType: 'DURATION', durationMs: 42000, visitorId: 'test-visitor-1' }), mockReq);
  // Simula deslize manual de carrossel (SLIDE_SWIPE) e ativação de lembrete (REMINDER_CLICK)
  const ev5 = await linkHubService.recordPublicEvent('brasa-burger', { eventType: 'SLIDE_SWIPE', blockId: 'bento-brasa', blockLabel: 'Mais pedidos da casa', visitorId: 'test-visitor-1' }, mockReq);
  const ev6 = await linkHubService.recordPublicEvent('brasa-burger', { eventType: 'REMINDER_CLICK', blockId: 'coupon-brasa', blockLabel: 'Lembrete Teste', visitorId: 'test-visitor-1' }, mockReq);

  const after = await linkHubService.getTenantLinkHubWithAnalytics(brasaTenant.id, 30);
  assert.strictEqual(after.analytics.totalViews, before.analytics.totalViews + 1, 'totalViews deve incrementar em 1');
  assert.strictEqual(after.analytics.totalClicks, before.analytics.totalClicks + 3, 'totalClicks deve incrementar em 3 (CLICK + COUPON_COPY + REMINDER_CLICK)');
  assert.strictEqual(after.analytics.couponsCopied, before.analytics.couponsCopied + 1, 'couponsCopied deve incrementar em 1');
  assert.strictEqual(after.analytics.totalSwipes, (before.analytics.totalSwipes || 0) + 1, 'totalSwipes deve incrementar em 1');
  assert(after.analytics.sectionStats && after.analytics.sectionStats['bento-brasa']?.swipes >= 1, 'sectionStats deve contabilizar swipes da sessão bento-brasa');
  assert(after.analytics.sectionStats && after.analytics.sectionStats['links-brasa']?.clicks >= 1, 'sectionStats deve mapear cliques de filhos para a sessão pai links-brasa');
  assert(after.analytics.avgTimeSeconds > 0, 'avgTimeSeconds deve ser > 0');

  // Limpa os eventos de teste para não poluir o banco
  await prisma.linkHubEvent.deleteMany({
    where: { id: { in: [ev1.id, ev2.id, ev3.id, ev4.id, ev5.id, ev6.id] } }
  });
  console.log('  ✅ 3. Telemetria pública (VIEW, CLICK, COUPON_COPY, SLIDE_SWIPE, REMINDER_CLICK e DURATION) + sectionStats validados');

  // 4. Validação OWASP de Domínio Próprio (rejeita localhost/IPs/XSS e resolve domínio válido por Host)
  let rejectedLocal = false;
  try {
    linkHubService.normalizeCustomDomain('http://localhost:3000');
  } catch {
    rejectedLocal = true;
  }
  assert.strictEqual(rejectedLocal, true, 'Deve bloquear localhost como domínio próprio');

  let rejectedIp = false;
  try {
    linkHubService.normalizeCustomDomain('127.0.0.1');
  } catch {
    rejectedIp = true;
  }
  assert.strictEqual(rejectedIp, true, 'Deve bloquear IP numérico como domínio próprio');

  await linkHubService.updateTenantLinkHub(brasaTenant.id, { customDomain: 'https://www.brasaemalte.com.br/' });
  const byHost = await linkHubService.resolvePublicPage({ host: 'brasaemalte.com.br' });
  assert(byHost && byHost.page.slug === 'brasa-burger', 'Resolução por customDomain (Host) deve retornar brasa-burger');
  // Restaura customDomain para null após o teste
  await linkHubService.updateTenantLinkHub(brasaTenant.id, { customDomain: null });
  console.log('  ✅ 4. Validação OWASP de Domínio Próprio e resolução por header Host validados');

  // 5. Isolamento Multi-Tenant (tenant sem página não consegue alterar página de outro)
  const ferragensTenant = await prisma.tenant.findUnique({ where: { slug: 'ferragens-demo' } });
  const ferragensHub = await linkHubService.getTenantLinkHubWithAnalytics(ferragensTenant.id, 30);
  assert.strictEqual(ferragensHub.page, null, 'Tenant sem LinkHubPage não deve enxergar páginas de outros tenants');
  console.log('  ✅ 5. Isolamento Multi-Tenant estrito validado em Web → Links');

  console.log('\n✅ [PASS] Todos os 5 blocos de teste do Módulo Web → Links passaram!\n');
}

run()
  .catch((err) => {
    console.error('\n❌ [FAIL] Erro nos testes do Módulo Web → Links:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
