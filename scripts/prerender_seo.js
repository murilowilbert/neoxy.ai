/**
 * Pré-renderização estática (SSG) pós-build Vite para NEO (SEO + AEO).
 * Gera HTML semântico completo dentro de <div id="root">, metadados únicos,
 * JSON-LD (Organization, WebSite, Service, BreadcrumbList, FAQPage) para 9 rotas públicas,
 * além de robots.txt, sitemap.xml e llms.txt.
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const catalog = require(path.join(rootDir, 'web/src/lib/seoCatalog.json'));
const distDir = path.join(rootDir, 'web/dist');
const publicDir = path.join(rootDir, 'web/public');

const SITE_URL = (
  process.env.SITE_URL ||
  process.env.PUBLIC_BASE_URL ||
  catalog.brand.siteUrl
).replace(/\/+$/, '');

const TODAY = new Date().toISOString().slice(0, 10);

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absUrl(p) {
  if (!p) return SITE_URL;
  if (p.startsWith('http')) return p;
  return `${SITE_URL}${p.startsWith('/') ? p : `/${p}`}`;
}

function buildOrgJsonLd() {
  const b = catalog.brand;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: b.name,
    alternateName: b.alternateName,
    url: SITE_URL,
    logo: absUrl(b.logoPath),
    email: b.email,
    telephone: b.phoneE164,
    sameAs: [b.instagramUrl, b.facebookUrl],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'sales',
        telephone: b.phoneE164,
        email: b.email,
        availableLanguage: ['Portuguese', 'English', 'Spanish'],
        areaServed: b.areaServed
      }
    ]
  };
}

function buildWebSiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: catalog.brand.legalName,
    alternateName: catalog.brand.alternateName,
    url: SITE_URL,
    inLanguage: catalog.brand.inLanguage
  };
}

function buildBreadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${SITE_URL}${item.path === '/' ? '/' : item.path}`
    }))
  };
}

function buildFaqJsonLd(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a
      }
    }))
  };
}

function buildOfferCatalogJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'NEO | Soluções Digitais, IA Multicanal e Software',
    serviceType: 'Software e Inteligência Artificial',
    url: SITE_URL,
    areaServed: { '@type': 'Country', name: 'Brasil' },
    provider: { '@type': 'Organization', name: catalog.brand.name, url: SITE_URL },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Serviços NEO',
      itemListElement: catalog.services.map((s) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: s.name,
          description: s.directAnswer,
          url: `${SITE_URL}${s.path}`
        }
      }))
    }
  };
}

function buildServiceJsonLd(svc) {
  const isWhatsapp = svc.slug === 'ia-whatsapp';
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: svc.name,
    serviceType: svc.category,
    description: svc.directAnswer,
    url: `${SITE_URL}${svc.path}`,
    image: absUrl(svc.ogImage),
    areaServed: { '@type': 'Country', name: 'Brasil' },
    provider: {
      '@type': 'Organization',
      name: catalog.brand.name,
      url: SITE_URL,
      telephone: catalog.brand.phoneE164,
      email: catalog.brand.email
    },
    ...(isWhatsapp
      ? {
          offers: catalog.plans.map((p) => ({
            '@type': 'Offer',
            name: `Plano ${p.name} — IA para WhatsApp NEO`,
            priceCurrency: 'BRL',
            price: String(p.priceNumber),
            url: `${SITE_URL}/#planos`,
            availability: 'https://schema.org/InStock'
          }))
        }
      : {})
  };
}

function renderHeader() {
  return `
  <header style="border-bottom:1px solid #e4e4e7;background:#ffffff;padding:16px 24px">
    <nav aria-label="Navegação principal" style="max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
      <a href="/" style="font-weight:700;color:#0a0a0b;text-decoration:none">NEO · Soluções Digitais &amp; IA</a>
      <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:14px">
        <a href="/#recursos" style="color:#52525b;text-decoration:none">Frentes de atuação</a>
        <a href="/#como-funciona" style="color:#52525b;text-decoration:none">Veja a IA conversando</a>
        <a href="/servicos" style="color:#52525b;text-decoration:none">Todos os serviços</a>
        <a href="/sobre" style="color:#52525b;text-decoration:none">Sobre a NEO</a>
        <a href="/#planos" style="color:#52525b;text-decoration:none">Planos</a>
        <a href="/#duvidas" style="color:#52525b;text-decoration:none">Dúvidas frequentes</a>
      </div>
    </nav>
  </header>`;
}

function renderFooter() {
  const b = catalog.brand;
  return `
  <footer style="border-top:1px solid #e4e4e7;background:#ffffff;padding:32px 24px;margin-top:48px">
    <div style="max-width:1120px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:24px;font-size:13px;color:#52525b">
      <div>
        <strong style="color:#0a0a0b">NEO (${esc(b.alternateName)})</strong>
        <p>Soluções Digitais &amp; IA. Landing pages, agregadores de links, IA multicanal e software sob medida.</p>
        <p><a href="mailto:${esc(b.email)}">${esc(b.email)}</a> · <a href="${esc(b.whatsappUrl)}">WhatsApp ${esc(b.phoneDisplay)}</a></p>
      </div>
      <div>
        <strong style="color:#0a0a0b">Serviços</strong>
        <ul style="list-style:none;padding:0;margin:8px 0 0;line-height:1.9">
          ${catalog.services.map((s) => `<li><a href="${esc(s.path)}" style="color:#52525b">${esc(s.shortName)}</a></li>`).join('\n          ')}
        </ul>
      </div>
      <div>
        <strong style="color:#0a0a0b">Empresa</strong>
        <ul style="list-style:none;padding:0;margin:8px 0 0;line-height:1.9">
          <li><a href="/sobre" style="color:#52525b">Sobre a NEO</a></li>
          <li><a href="/servicos" style="color:#52525b">Todos os serviços</a></li>
          <li><a href="/#planos" style="color:#52525b">Planos IA WhatsApp</a></li>
          <li><a href="/#duvidas" style="color:#52525b">Dúvidas frequentes</a></li>
        </ul>
      </div>
    </div>
  </footer>`;
}

function renderFaqList(faqs, heading) {
  return `
  <section id="duvidas" style="max-width:860px;margin:0 auto;padding:32px 24px">
    <h2>${esc(heading)}</h2>
    ${faqs
      .map(
        (f) => `
    <article style="border-top:1px solid #e4e4e7;padding:16px 0">
      <h3>${esc(f.q)}</h3>
      <p>${esc(f.a)}</p>
    </article>`
      )
      .join('')}
  </section>`;
}

function renderHomeBody() {
  const b = catalog.brand;
  const bp = catalog.billingPolicy;
  return `
  <div class="neo-ssr-fallback" style="font-family:'IBM Plex Sans',system-ui,sans-serif;color:#0a0a0b;background:#f6f6f4">
    ${renderHeader()}
    <main style="max-width:1120px;margin:0 auto;padding:40px 24px">
      <section>
        <h1>Tecnologia e software para escalar sua empresa com IA no WhatsApp, landing pages e software sob medida.</h1>
        <p>Desenvolvemos landing pages de alta conversão, agregadores de links personalizados, agentes de IA para WhatsApp, Instagram e e-mail e softwares feitos para a rotina do seu negócio.</p>
        <p><a href="/servicos">Ver todos os serviços</a> · <a href="/#planos">Ver planos desde R$ 197/mês</a> · <a href="/sobre">Sobre a NEO</a></p>
      </section>
      <section id="recursos">
        <h2>Presença digital, IA multicanal e software no mesmo ecossistema.</h2>
        <p>A NEO atua em 3 frentes independentes ou integradas: páginas web e agregador de links, agentes de IA para WhatsApp, Instagram e e-mail, e software operacional sob medida.</p>
        <ul>
          ${catalog.services
            .map(
              (s) =>
                `<li><h3><a href="${esc(s.path)}">${esc(s.name)}</a></h3><p>${esc(s.directAnswer)}</p></li>`
            )
            .join('\n          ')}
        </ul>
      </section>
      <section id="como-funciona">
        <h2>Design, automação e IA trabalhando juntos para escalar suas vendas.</h2>
        <p>A NEO reúne atendimento automatizado por IA no WhatsApp, agenda inteligente, vendas com orçamento em PDF e PIX, cobranças e páginas web no mesmo painel.</p>
      </section>
      <section id="planos">
        <h2>Planos diretos para automatizar seu WhatsApp.</h2>
        <p>A IA para WhatsApp da NEO custa R$ 297/mês no plano Mensal, R$ 247/mês no Semestral e R$ 197/mês no Anual — com pagamento via PIX, cartão ou boleto e cancelamento livre no Mensal.</p>
        <ul>
          ${catalog.plans
            .map(
              (p) =>
                `<li><h3>${esc(p.name)} — R$ ${esc(p.price)}${esc(p.period)}</h3><p>${esc(p.description)}</p></li>`
            )
            .join('\n          ')}
        </ul>
        <h3>${esc(bp.title)}</h3>
        <p>${esc(bp.paymentSummary)} ${esc(bp.cancellationSummary)}</p>
        <p>Projetos sob medida: Landing Pages, Agregador de Links, IA no Instagram/E-mail e Software Sob Medida.</p>
      </section>
      <section id="comunidade">
        <h2>Junte-se à nossa comunidade</h2>
        <p><a href="${esc(b.communityWhatsappUrl)}">Entrar na comunidade no WhatsApp (${esc(b.phoneDisplay)})</a> · <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></p>
      </section>
      ${renderFaqList(catalog.homeFaqs, 'Dúvidas frequentes')}
    </main>
    ${renderFooter()}
  </div>`;
}

function renderAboutBody() {
  const a = catalog.about;
  const b = catalog.brand;
  return `
  <div class="neo-ssr-fallback" style="font-family:'IBM Plex Sans',system-ui,sans-serif;color:#0a0a0b;background:#f6f6f4">
    ${renderHeader()}
    <main style="max-width:1120px;margin:0 auto;padding:40px 24px">
      <nav aria-label="Breadcrumb"><a href="/">Início</a> / <span>Sobre</span></nav>
      <h1>Tecnologia, software e IA humanizada para negócios reais.</h1>
      <p>${esc(a.directAnswer)}</p>
      <p>${esc(a.mission)}</p>
      <section>
        <h2>Nossos pilares técnicos</h2>
        ${a.pillars.map((p) => `<article><h3>${esc(p.title)}</h3><p>${esc(p.body)}</p></article>`).join('')}
      </section>
      <section>
        <h2>Como trabalhamos</h2>
        <ol>${a.howWeWork.map((w) => `<li><h3>${esc(w.title)}</h3><p>${esc(w.detail)}</p></li>`).join('')}</ol>
      </section>
      <section>
        <h2>Canais oficiais de contato</h2>
        <p>WhatsApp: <a href="${esc(b.whatsappUrl)}">${esc(b.phoneDisplay)}</a> · E-mail: <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></p>
      </section>
      ${renderFaqList(a.faqs, 'Perguntas frequentes sobre a NEO')}
    </main>
    ${renderFooter()}
  </div>`;
}

function renderServicesIndexBody() {
  return `
  <div class="neo-ssr-fallback" style="font-family:'IBM Plex Sans',system-ui,sans-serif;color:#0a0a0b;background:#f6f6f4">
    ${renderHeader()}
    <main style="max-width:1120px;margin:0 auto;padding:40px 24px">
      <nav aria-label="Breadcrumb"><a href="/">Início</a> / <span>Serviços</span></nav>
      <h1>Serviços de IA, Web e Software Sob Medida</h1>
      <p>A NEO oferece seis soluções independentes ou integradas: IA para WhatsApp, Instagram e E-mail, landing pages rápidas, agregador de links personalizado e software web sob medida.</p>
      <section>
        ${catalog.services
          .map(
            (s) => `
        <article>
          <img src="${esc(s.screenImage)}" alt="${esc(s.screenAlt)}" width="900" height="600" />
          <h2><a href="${esc(s.path)}">${esc(s.name)}</a></h2>
          <p>${esc(s.directAnswer)}</p>
          <p><strong>Prazo:</strong> ${esc(s.timeline.summary)}</p>
        </article>`
          )
          .join('')}
      </section>
    </main>
    ${renderFooter()}
  </div>`;
}

function renderServiceDetailBody(svc) {
  const related = catalog.services.filter((s) => svc.relatedSlugs.includes(s.slug));
  return `
  <div class="neo-ssr-fallback" style="font-family:'IBM Plex Sans',system-ui,sans-serif;color:#0a0a0b;background:#f6f6f4">
    ${renderHeader()}
    <main style="max-width:1120px;margin:0 auto;padding:40px 24px">
      <nav aria-label="Breadcrumb"><a href="/">Início</a> / <a href="/servicos">Serviços</a> / <span>${esc(svc.shortName)}</span></nav>
      <h1>${esc(svc.name)}</h1>
      <p>${esc(svc.directAnswer)}</p>
      <img src="${esc(svc.screenImage)}" alt="${esc(svc.screenAlt)}" width="900" height="600" />
      <section>
        <h2>O que é ${esc(svc.shortName)}?</h2>
        ${svc.whatIs.map((p) => `<p>${esc(p)}</p>`).join('')}
      </section>
      <section>
        <h2>Para quem é</h2>
        <ul>${svc.forWho.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
      </section>
      <section>
        <h2>Como funciona</h2>
        <ol>${svc.howItWorks.map((st) => `<li><h3>${esc(st.title)}</h3><p>${esc(st.detail)}</p></li>`).join('')}</ol>
      </section>
      <section>
        <h2>Prazo de entrega e implantação</h2>
        <p><strong>${esc(svc.timeline.summary)}</strong></p>
        <p>${esc(svc.timeline.details)}</p>
      </section>
      <section>
        <h2>Como contratar</h2>
        <p><strong>${esc(svc.howToHire.priceSummary)}</strong></p>
        <p>${esc(svc.howToHire.summary)}</p>
        <ol>${svc.howToHire.steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol>
      </section>
      ${renderFaqList(svc.faqs, `Perguntas frequentes sobre ${svc.shortName}`)}
      <section>
        <h2>Serviços relacionados</h2>
        <ul>${related.map((r) => `<li><a href="${esc(r.path)}">${esc(r.name)}</a></li>`).join('')}</ul>
      </section>
    </main>
    ${renderFooter()}
  </div>`;
}

function injectPageHtml(templateHtml, page) {
  const canonicalUrl = `${SITE_URL}${page.path === '/' ? '/' : page.path}`;
  const ogImageUrl = absUrl(page.ogImage);
  const jsonLdScripts = page.jsonLd
    .map((block) => `<script type="application/ld+json" data-neo-seo="1">${JSON.stringify(block)}</script>`)
    .join('\n    ');

  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(page.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="description" content="${esc(page.description)}" />`
  );
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[\s\S]*?"\s*\/>/i,
    `<link rel="canonical" href="${esc(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:title" content="${esc(page.title)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:description" content="${esc(page.description)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:url" content="${esc(canonicalUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:image" content="${esc(ogImageUrl)}" />`
  );
  html = html.replace(
    /<meta\s+property="og:image:alt"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:image:alt" content="${esc(page.ogImageAlt)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:title" content="${esc(page.title)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:description" content="${esc(page.description)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:image" content="${esc(ogImageUrl)}" />`
  );
  html = html.replace(
    /<meta\s+name="twitter:image:alt"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:image:alt" content="${esc(page.ogImageAlt)}" />`
  );
  html = html.replace(
    /<!--NEO_JSONLD_START-->[\s\S]*?<!--NEO_JSONLD_END-->/,
    `<!--NEO_JSONLD_START-->\n    ${jsonLdScripts}\n    <!--NEO_JSONLD_END-->`
  );
  html = html.replace(
    /<div id="root">[\s\S]*?<\/div>/,
    `<div id="root">${page.bodyHtml}</div>`
  );

  // Garantia absoluta: páginas públicas pré-renderizadas NUNCA possuem maximum-scale=1.0
  html = html.replace(/,\s*maximum-scale=1\.0/gi, '');
  return html;
}

function buildRobotsTxt() {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /uploads/',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: Claude-SearchBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    '',
    'User-agent: Applebot',
    'Allow: /',
    '',
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    ''
  ].join('\n');
}

function buildSitemapXml(routes) {
  const entries = routes
    .map(
      (r) => `  <url>
    <loc>${esc(`${SITE_URL}${r.path === '/' ? '/' : r.path}`)}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${esc(r.changefreq || 'weekly')}</changefreq>
    <priority>${esc(r.priority || '0.8')}</priority>
  </url>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

function buildLlmsTxt() {
  const b = catalog.brand;
  const serviceLines = catalog.services
    .map((s) => `- [${s.name}](${SITE_URL}${s.path}): ${s.directAnswer} Prazo: ${s.timeline.summary}.`)
    .join('\n');
  const planLines = catalog.plans
    .map((p) => `- **${p.name}**: R$ ${p.price}${p.period} — ${p.description}`)
    .join('\n');
  const faqLines = catalog.homeFaqs.map((f) => `- **${f.q}** ${f.a}`).join('\n');

  return `# ${b.name} (${b.alternateName})

> ${catalog.about.directAnswer}

## Páginas principais
- [Início](${SITE_URL}/): Visão geral, planos de IA para WhatsApp e links para todas as soluções.
- [Sobre a NEO](${SITE_URL}/sobre): Missão, pilares técnicos (Zero-Robô, Zero Invenção de Dados, OWASP e LGPD) e canais oficiais.
- [Todos os serviços](${SITE_URL}/servicos): Catálogo completo com detalhes, prazos e contratação.

## Serviços
${serviceLines}

## Planos de IA para WhatsApp
${planLines}

- **Pagamento e cancelamento:** ${catalog.billingPolicy.paymentSummary} ${catalog.billingPolicy.cancellationSummary}

## Segurança e LGPD
- Isolamento estrito por empresa (multi-tenant), criptografia em trânsito (HTTPS/TLS) e controles OWASP (anti-IDOR, anti-XSS, anti-SSRF).
- Conformidade com a LGPD. Solicitações de dados podem ser feitas via ${b.email}.

## Perguntas frequentes
${faqLines}

## Contatos oficiais
- Site: ${SITE_URL}
- E-mail: ${b.email}
- WhatsApp: ${b.phoneDisplay} (${b.whatsappUrl})
- Instagram: ${b.instagramUrl}
- Facebook: ${b.facebookUrl}
- Horário: ${b.hoursDisplay}
`;
}

function main() {
  const templatePath = path.join(distDir, 'index.html');
  if (!fs.existsSync(templatePath)) {
    throw new Error(`web/dist/index.html não encontrado. Rode vite build primeiro.`);
  }
  const templateHtml = fs.readFileSync(templatePath, 'utf8');

  const routes = [
    {
      ...catalog.pages.home,
      bodyHtml: renderHomeBody(),
      jsonLd: [
        buildOrgJsonLd(),
        buildWebSiteJsonLd(),
        buildOfferCatalogJsonLd(),
        buildBreadcrumbJsonLd([{ name: 'Início', path: '/' }]),
        buildFaqJsonLd(catalog.homeFaqs)
      ]
    },
    {
      ...catalog.pages.about,
      bodyHtml: renderAboutBody(),
      jsonLd: [
        buildOrgJsonLd(),
        buildWebSiteJsonLd(),
        buildBreadcrumbJsonLd([
          { name: 'Início', path: '/' },
          { name: 'Sobre', path: '/sobre' }
        ]),
        buildFaqJsonLd(catalog.about.faqs)
      ]
    },
    {
      ...catalog.pages.services,
      bodyHtml: renderServicesIndexBody(),
      jsonLd: [
        buildOrgJsonLd(),
        buildWebSiteJsonLd(),
        buildOfferCatalogJsonLd(),
        buildBreadcrumbJsonLd([
          { name: 'Início', path: '/' },
          { name: 'Serviços', path: '/servicos' }
        ])
      ]
    },
    ...catalog.services.map((svc) => ({
      path: svc.path,
      title: svc.title,
      description: svc.description,
      ogImage: svc.ogImage,
      ogImageAlt: svc.screenAlt,
      priority: '0.9',
      changefreq: 'monthly',
      bodyHtml: renderServiceDetailBody(svc),
      jsonLd: [
        buildOrgJsonLd(),
        buildWebSiteJsonLd(),
        buildServiceJsonLd(svc),
        buildBreadcrumbJsonLd([
          { name: 'Início', path: '/' },
          { name: 'Serviços', path: '/servicos' },
          { name: svc.shortName, path: svc.path }
        ]),
        buildFaqJsonLd(svc.faqs)
      ]
    }))
  ];

  for (const page of routes) {
    const outHtml = injectPageHtml(templateHtml, page);
    const targetFile =
      page.path === '/'
        ? path.join(distDir, 'index.html')
        : path.join(distDir, page.path.replace(/^\/+/, ''), 'index.html');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, outHtml, 'utf8');
  }

  const robotsTxt = buildRobotsTxt();
  const sitemapXml = buildSitemapXml(routes);
  const llmsTxt = buildLlmsTxt();

  for (const dir of [distDir, publicDir]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'robots.txt'), robotsTxt, 'utf8');
    fs.writeFileSync(path.join(dir, 'sitemap.xml'), sitemapXml, 'utf8');
    fs.writeFileSync(path.join(dir, 'llms.txt'), llmsTxt, 'utf8');
  }

  console.log(
    `[prerender_seo] OK: ${routes.length} rotas pré-renderizadas + robots.txt + sitemap.xml + llms.txt (${SITE_URL}).`
  );
}

main();
