/**
 * Suíte Automatizada de Auditoria SEO & AEO — NEO (useneo.tech)
 * Valida todas as 9 rotas públicas pré-renderizadas, metadados, imagens OG 1200x630,
 * JSON-LD (Organization, WebSite, Service, BreadcrumbList, FAQPage visível),
 * robots.txt (bots de busca e IA liberados), sitemap.xml, llms.txt e copy oficial.
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { app } = require('../src/server');
const catalog = require('../web/src/lib/seoCatalog.json');

const rootDir = path.join(__dirname, '..');

function fetchRaw(baseUrl, urlPath) {
  return new Promise((resolve, reject) => {
    http
      .get(`${baseUrl}${urlPath}`, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') });
        });
      })
      .on('error', reject);
  });
}

function unescapeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
}

async function run() {
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const routes = [
    { path: '/', expectService: true, expectFaq: true },
    { path: '/sobre', expectService: false, expectFaq: true },
    { path: '/servicos', expectService: true, expectFaq: false },
    ...catalog.services.map((s) => ({ path: s.path, expectService: true, expectFaq: true }))
  ];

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
    console.log(`\n🔎 Iniciando Auditoria SEO & AEO em ${baseUrl}\n`);

    const ogVerified = new Set();

    for (const r of routes) {
      await check(`Rota pré-renderizada ${r.path}: HTML real, meta tags, H1 único, JSON-LD e OG 1200x630`, async () => {
        const res = await fetchRaw(baseUrl, r.path);
        assert.strictEqual(res.status, 200, `Esperado 200, recebido ${res.status}`);
        const html = res.text;

        assert(/<html[^>]*lang="pt-BR"/i.test(html), 'lang="pt-BR" ausente');
        assert(!/maximum-scale=1\.0/i.test(html), 'maximum-scale=1.0 não deve existir em páginas públicas');
        assert(/rel="icon"/i.test(html), 'favicon ausente');

        const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
        assert(titleMatch, '<title> ausente');
        const title = unescapeEntities(titleMatch[1]).trim();
        assert(title.length >= 30 && title.length <= 70, `title fora do intervalo ideal (${title.length}): ${title}`);

        const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
        assert(descMatch, 'meta description ausente');
        const desc = unescapeEntities(descMatch[1]).trim();
        assert(desc.length >= 100 && desc.length <= 170, `description fora do intervalo ideal (${desc.length}): ${desc}`);

        const canonMatch = html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i);
        assert(canonMatch, 'canonical ausente');
        assert(canonMatch[1].endsWith(r.path === '/' ? '/' : r.path), `canonical incorreto: ${canonMatch[1]}`);

        // Open Graph & Twitter
        for (const tag of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height']) {
          assert(html.includes(`property="${tag}"`), `Meta ${tag} ausente`);
        }
        assert(html.includes('name="twitter:card"'), 'twitter:card ausente');

        const ogImgMatch = html.match(/property="og:image"\s+content="([^"]+)"/i);
        assert(ogImgMatch, 'og:image URL ausente');
        const ogPath = new URL(ogImgMatch[1]).pathname;
        if (!ogVerified.has(ogPath)) {
          const imgRes = await fetchRaw(baseUrl, ogPath);
          assert.strictEqual(imgRes.status, 200, `OG image ${ogPath} inacessível`);
          const w = imgRes.buf.readUInt32BE(16);
          const h = imgRes.buf.readUInt32BE(20);
          assert.strictEqual(w, 1200, `OG image width esperado 1200, recebido ${w}`);
          assert.strictEqual(h, 630, `OG image height esperado 630, recebido ${h}`);
          ogVerified.add(ogPath);
        }

        // HTML semântico & H1 único dentro de #root
        const h1Matches = html.match(/<h1\b[^>]*>/gi) || [];
        assert.strictEqual(h1Matches.length, 1, `Esperado exatamente 1 <h1>, encontrado ${h1Matches.length}`);
        for (const landmark of ['<header', '<nav', '<main', '<footer']) {
          assert(html.includes(landmark), `Tag semântica ${landmark}> ausente`);
        }

        // JSON-LD válido e consistente com FAQ visível
        const ldMatches = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
        assert(ldMatches.length >= 3, 'Esperado ao menos 3 blocos JSON-LD');
        const types = new Set();
        for (const m of ldMatches) {
          const obj = JSON.parse(m[1]);
          types.add(obj['@type']);
          if (obj['@type'] === 'FAQPage') {
            for (const q of obj.mainEntity) {
              assert(
                unescapeEntities(html).includes(q.name),
                `Pergunta do FAQPage JSON-LD não está visível no HTML: ${q.name}`
              );
            }
          }
        }
        assert(types.has('Organization'), 'JSON-LD Organization ausente');
        assert(types.has('WebSite'), 'JSON-LD WebSite ausente');
        assert(types.has('BreadcrumbList'), 'JSON-LD BreadcrumbList ausente');
        if (r.expectService) assert(types.has('Service'), 'JSON-LD Service ausente');
        if (r.expectFaq) assert(types.has('FAQPage'), 'JSON-LD FAQPage ausente');
      });
    }

    await check('robots.txt: contém Sitemap e libera Googlebot, Bingbot, OAI-SearchBot, PerplexityBot e Claude-SearchBot', async () => {
      const res = await fetchRaw(baseUrl, '/robots.txt');
      assert.strictEqual(res.status, 200);
      assert(/Sitemap:\s*https?:\/\/\S+\/sitemap\.xml/i.test(res.text), 'Sitemap ausente no robots.txt');
      for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot']) {
        const re = new RegExp(`User-agent:\\s*${bot}[\\s\\S]*?Allow:\\s*/`, 'i');
        assert(re.test(res.text), `Bot ${bot} deve estar explicitamente liberado`);
        const blockRe = new RegExp(`User-agent:\\s*${bot}\\r?\\nDisallow:\\s*/\\s*$`, 'im');
        assert(!blockRe.test(res.text), `Bot ${bot} NÃO pode estar bloqueado`);
      }
    });

    await check('sitemap.xml: XML válido listando todas as 9 rotas canônicas', async () => {
      const res = await fetchRaw(baseUrl, '/sitemap.xml');
      assert.strictEqual(res.status, 200);
      assert(res.text.includes('<urlset'), 'urlset ausente');
      for (const r of routes) {
        const expected = r.path === '/' ? `${catalog.brand.siteUrl}/` : `${catalog.brand.siteUrl}${r.path}`;
        assert(res.text.includes(`<loc>${expected}</loc>`), `URL ausente no sitemap: ${expected}`);
      }
    });

    await check('llms.txt: resumo, serviços, preços, LGPD e contatos consistentes', async () => {
      const res = await fetchRaw(baseUrl, '/llms.txt');
      assert.strictEqual(res.status, 200);
      assert(res.text.includes(catalog.brand.email), 'E-mail oficial ausente no llms.txt');
      assert(res.text.includes(catalog.brand.phoneDisplay), 'Telefone oficial ausente no llms.txt');
      assert(/LGPD/i.test(res.text), 'Menção LGPD ausente no llms.txt');
      for (const svc of catalog.services) {
        assert(res.text.includes(svc.path), `Serviço ${svc.path} ausente no llms.txt`);
      }
    });

    await check('Copy e telas do produto: termos atualizados e screenshots reais presentes em disco', async () => {
      const copySrc = fs.readFileSync(path.join(rootDir, 'web/src/lib/landingCopy.ts'), 'utf8');
      const catalogSrc = fs.readFileSync(path.join(rootDir, 'web/src/lib/seoCatalog.json'), 'utf8');
      const cardNavSrc = fs.readFileSync(path.join(rootDir, 'web/src/components/reactbits/CardNav.tsx'), 'utf8');
      const communitySrc = fs.readFileSync(
        path.join(rootDir, 'web/src/components/landing/CommunityContactSection.tsx'),
        'utf8'
      );

      // Verifica que todas as capturas locais referenciadas realmente existem e não estão vazias
      const localScreenRefs = [...new Set((copySrc.match(/\/assets\/screens\/[a-z0-9_-]+\.png/gi) || []))];
      assert(localScreenRefs.length >= 6, `Esperado ao menos 6 telas reais locais referenciadas, encontrado ${localScreenRefs.length}`);
      for (const ref of localScreenRefs) {
        const diskPath = path.join(rootDir, 'web/public', ref.replace(/^\//, ''));
        assert(fs.existsSync(diskPath), `Tela real ausente em disco: ${ref}`);
        const stat = fs.statSync(diskPath);
        assert(stat.size > 20 * 1024, `Tela real suspeitamente pequena (${stat.size} bytes): ${ref}`);
      }
      assert(!copySrc.includes('WhatsApp e a bancada') && !catalogSrc.includes('WhatsApp e a bancada'), 'Termo legado "WhatsApp e a bancada" ainda existe');
      assert(!cardNavSrc.includes('na mesma bancada'), 'Termo legado "na mesma bancada" ainda existe em CardNav');
      assert(!copySrc.includes('IA ao vivo no celular'), 'Menu antigo "IA ao vivo no celular" ainda existe');
      assert(!copySrc.includes('Solicitar outros serviços'), 'Menu antigo "Solicitar outros serviços" ainda existe');
      assert(!communitySrc.includes("joinCta: 'Entrar agora'"), 'CTA genérico "Entrar agora" ainda existe');

      assert(catalogSrc.includes('WhatsApp e o balcão'), 'Novo texto "WhatsApp e o balcão" ausente');
      assert(copySrc.includes('Veja a IA conversando'), 'Novo menu "Veja a IA conversando" ausente');
      assert(copySrc.includes('Projetos sob medida'), 'Novo menu "Projetos sob medida" ausente');
      assert(
        communitySrc.includes('Entrar na comunidade no WhatsApp'),
        'CTA explícito "Entrar na comunidade no WhatsApp" ausente'
      );
    });

    console.log(`\n🎉 AUDITORIA SEO & AEO CONCLUÍDA: ${passed} verificações aprovadas com 100% de sucesso!\n`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
