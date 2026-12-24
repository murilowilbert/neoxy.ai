/**
 * Captura screenshots REAIS da interface NEO rodando em http://localhost:3000
 * usando Chrome ou Edge headless local via CDP (Chrome DevTools Protocol) + WebSocket nativo do Node 22.
 * Salva diretamente em web/public/assets/screens/.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const BASE_URL = process.env.NEO_BASE_URL || 'http://localhost:3000';
const OUT_DIR = path.join(__dirname, '..', 'web', 'public', 'assets', 'screens');
fs.mkdirSync(OUT_DIR, { recursive: true });

function findBrowserBinary() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Nenhum navegador Chromium (Edge/Chrome) encontrado para captura.');
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

async function apiLogin(email, password) {
  const payload = JSON.stringify({ email, password });
  return new Promise((resolve, reject) => {
    const req = http.request(
      `${BASE_URL}/api/auth/login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (!json.token) return reject(new Error(json.error || 'Login sem token'));
            resolve(json);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.openPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.openPromise;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    return res?.result?.value;
  }

  async screenshot(fileName) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(OUT_DIR, fileName);
    const buf = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outPath, buf);
    console.log(`  📸 ${fileName} (${Math.round(buf.length / 1024)} KB)`);
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

async function clickSidebarLabel(cdp, labels) {
  const clicked = await cdp.eval(`(() => {
    const targets = ${JSON.stringify(labels)};
    const scope = document.querySelector('aside') || document;
    const btns = Array.from(scope.querySelectorAll('button, a, [role="button"]'));
    for (const lbl of targets) {
      const found = btns.find(b => {
        const t = (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ');
        return t === lbl || t.toLowerCase() === lbl.toLowerCase();
      });
      if (found) {
        found.click();
        return found.innerText.trim().replace(/\\s+/g, ' ') || lbl;
      }
    }
    for (const lbl of targets) {
      const found = btns.find(b => (b.innerText || '').trim().toLowerCase().includes(lbl.toLowerCase()));
      if (found) {
        found.click();
        return found.innerText.trim().replace(/\\s+/g, ' ');
      }
    }
    return null;
  })()`);
  console.log(`    -> aba: ${clicked || 'não encontrada (' + labels.join('/') + ')'}`);
  return clicked;
}

async function setAuthAndReload(cdp, auth) {
  await cdp.send('Page.navigate', { url: `${BASE_URL}/login` });
  await sleep(1200);
  const authPayload = JSON.stringify({
    token: auth.token,
    user: auth.user
  });
  await cdp.eval(`(() => {
    const data = ${authPayload};
    localStorage.setItem('neoxy_auth_token', data.token);
    if (data.user) {
      localStorage.setItem('neo_user', JSON.stringify(data.user));
    }
    return true;
  })()`);
  await cdp.send('Page.navigate', { url: `${BASE_URL}/dashboard` });
  // Espera o painel autenticado montar (aside visível)
  for (let i = 0; i < 20; i++) {
    await sleep(400);
    const ready = await cdp.eval(`Boolean(document.querySelector('aside, nav') && !window.location.pathname.startsWith('/login') && window.location.pathname !== '/')`);
    if (ready) break;
  }
  await sleep(1600);
  const loc = await cdp.eval(`window.location.href`);
  console.log(`  🔐 Autenticado em: ${loc}`);
}

async function main() {
  const bin = findBrowserBinary();
  const port = 9333;
  const userDataDir = path.join(__dirname, '..', '.tmp-cdp-profile');
  fs.mkdirSync(userDataDir, { recursive: true });

  console.log(`🚀 Iniciando navegador headless: ${bin}`);
  const proc = spawn(
    bin,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,820',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  try {
    let targets = null;
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        targets = await httpGetJson(`http://127.0.0.1:${port}/json/list`);
        if (Array.isArray(targets) && targets.length > 0) break;
      } catch {}
    }
    if (!targets || !targets[0]?.webSocketDebuggerUrl) {
      throw new Error('Não foi possível conectar ao CDP na porta ' + port);
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1.5,
      mobile: false
    });

    // 1. Landing Page real (limpa sessão antes para não redirecionar ao dashboard)
    console.log('\n1. Capturando Landing Page real...');
    await cdp.send('Page.navigate', { url: `${BASE_URL}/sobre` });
    await sleep(600);
    await cdp.eval(`(() => {
      localStorage.clear();
      sessionStorage.clear();
      document.documentElement.classList.remove('dark');
      localStorage.setItem('neo_theme', 'light');
    })()`);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/` });
    await sleep(2200);
    await cdp.eval(`window.scrollTo(0, 0);`);
    await sleep(600);
    await cdp.screenshot('screen-landing-page.png');

    // 2. Login Desentupidora Guri (Serviços)
    console.log('\n2. Capturando telas reais da Desentupidora Guri...');
    const guriAuth = await apiLogin('contato@desentupidoraguri.com.br', 'neo123');
    await setAuthAndReload(cdp, guriAuth);

    // Força tema claro limpo para leitura nítida
    await cdp.eval(`(() => {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('neo_theme', 'light');
    })()`);
    await sleep(1000);

    // Resumo / Métricas
    await clickSidebarLabel(cdp, ['Resumo']);
    await sleep(1800);
    await cdp.screenshot('screen-metricas.png');

    // Conversas WhatsApp IA (expande grupo WhatsApp -> clica em Conversas)
    await clickSidebarLabel(cdp, ['WhatsApp']);
    await sleep(500);
    await clickSidebarLabel(cdp, ['Conversas', 'Chat ao Vivo', 'Atendimentos']);
    await sleep(2200);
    await cdp.eval(`(() => {
      const sessionBtn = document.querySelector('[data-testid^="inbox-session-"]')
        || document.querySelector('[data-testid="inbox-sessions-list"] button');
      if (sessionBtn) sessionBtn.click();
    })()`);
    await sleep(1800);
    await cdp.screenshot('screen-inbox-whatsapp.png');

    // Agenda Inteligente (com ocupação + feriados + mostra todos os cards se hoje estiver vazio)
    await clickSidebarLabel(cdp, ['Agenda']);
    await sleep(1800);
    await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const showAll = btns.find(b => /mostrar todos/i.test(b.innerText || ''));
      if (showAll) showAll.click();
    })()`);
    await sleep(800);
    await cdp.screenshot('screen-agenda.png');

    // Vendas & Orçamentos
    await clickSidebarLabel(cdp, ['Vendas']);
    await sleep(1600);
    await cdp.screenshot('screen-vendas-orcamento.png');

    // Cobranças
    await clickSidebarLabel(cdp, ['Cobranças']);
    await sleep(1600);
    await cdp.screenshot('screen-cobrancas.png');

    // Clientes (expande grupo Pessoas -> clica em Clientes)
    await clickSidebarLabel(cdp, ['Pessoas']);
    await sleep(500);
    await cdp.eval(`(() => {
      const btn = document.querySelector('[data-testid="sidebar-people-clients"]');
      if (btn) { btn.click(); return 'sidebar-people-clients'; }
      return null;
    })()`);
    await sleep(1800);
    await cdp.screenshot('screen-clientes.png');

    // 3. Login Ferragens Marlene (Comércio -> Catálogo -> Produtos & Estoque)
    console.log('\n3. Capturando tela real de Catálogo & Estoque (Ferragens Marlene)...');
    const marleneAuth = await apiLogin('contato@ferragensmarlene.com.br', 'neo123');
    await setAuthAndReload(cdp, marleneAuth);
    await cdp.eval(`(() => {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('neo_theme', 'light');
    })()`);
    await sleep(800);
    await clickSidebarLabel(cdp, ['Catálogo']);
    await sleep(500);
    await clickSidebarLabel(cdp, ['Produtos & Estoque', 'Produtos']);
    await sleep(2000);
    await cdp.screenshot('screen-catalogo-estoque.png');

    cdp.close();
    console.log('\n✅ Captura de screenshots reais concluída!');
  } finally {
    proc.kill();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('❌ Erro ao capturar screenshots:', err);
  process.exit(1);
});
