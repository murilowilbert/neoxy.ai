/**
 * Gera assets estáticos oficiais de SEO/AEO e Telas do Produto NEO usando @resvg/resvg-js:
 * 1) 9 imagens Open Graph (1200x630) em web/public/og/
 * 2) 11 telas vetoriais fiéis da interface NEO (900x600) em web/public/assets/screens/
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const rootDir = path.join(__dirname, '..');
const catalog = require(path.join(rootDir, 'web/src/lib/seoCatalog.json'));
const ogDir = path.join(rootDir, 'web/public/og');
const screensDir = path.join(rootDir, 'web/public/assets/screens');

fs.mkdirSync(ogDir, { recursive: true });
fs.mkdirSync(screensDir, { recursive: true });

const FONT = 'IBM Plex Sans, Segoe UI, Arial, sans-serif';

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapLines(text, maxChars, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    } else {
      cur = next;
    }
  }
  const consumed = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const rest = words.slice(consumed).join(' ');
  if (rest) {
    lines.push(rest.length > maxChars + 4 ? `${rest.slice(0, maxChars + 1)}...` : rest);
  }
  return lines.slice(0, maxLines);
}

function renderSvgToPng(svg, outPath, width) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: true }
  });
  const pngData = resvg.render().asPng();
  fs.writeFileSync(outPath, pngData);
}

function buildNeoCubeSvg(x, y, size, color = '#D4FF00') {
  const s = size;
  const cx = x + s / 2;
  const cy = y + s / 2;
  const r = s * 0.44;
  return `
    <g>
      <polygon points="${cx},${cy - r} ${cx + r * 0.88},${cy - r * 0.45} ${cx},${cy + r * 0.06} ${cx - r * 0.88},${cy - r * 0.45}" fill="${color}" />
      <polygon points="${cx - r * 0.88},${cy - r * 0.45} ${cx},${cy + r * 0.06} ${cx},${cy + r} ${cx - r * 0.88},${cy + r * 0.45}" fill="${color}" opacity="0.72" />
      <polygon points="${cx + r * 0.88},${cy - r * 0.45} ${cx + r * 0.88},${cy + r * 0.45} ${cx},${cy + r} ${cx},${cy + r * 0.06}" fill="${color}" opacity="0.46" />
    </g>
  `;
}

function buildOgSvg({ eyebrow, title, subtitle, pill }) {
  const titleLines = wrapLines(title, 28, 2);
  const subLines = wrapLines(subtitle, 56, 2);
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="voltGlow" cx="84%" cy="18%" r="58%">
      <stop offset="0%" stop-color="#D4FF00" stop-opacity="0.28"/>
      <stop offset="48%" stop-color="#8DB300" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#0A0A0B" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cardGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#17171B"/>
      <stop offset="100%" stop-color="#101013"/>
    </linearGradient>
    <pattern id="dotGrid" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="#FFFFFF" opacity="0.08"/>
    </pattern>
  </defs>

  <rect width="1200" height="630" fill="#0A0A0B"/>
  <rect width="1200" height="630" fill="url(#dotGrid)"/>
  <rect width="1200" height="630" fill="url(#voltGlow)"/>

  <!-- Borda sutil editorial -->
  <rect x="36" y="36" width="1128" height="558" rx="28" fill="none" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="1.5"/>

  <!-- Mockup decorativo de interface NEO à direita -->
  <g transform="translate(815, 118)">
    <rect width="305" height="394" rx="24" fill="url(#cardGrad)" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1.5"/>
    <rect x="20" y="20" width="90" height="10" rx="5" fill="#D4FF00" opacity="0.9"/>
    <rect x="20" y="42" width="150" height="8" rx="4" fill="#FFFFFF" opacity="0.22"/>
    <rect x="20" y="72" width="265" height="72" rx="14" fill="#1E1E24" stroke="#FFFFFF" stroke-opacity="0.08"/>
    <rect x="34" y="88" width="116" height="9" rx="4.5" fill="#FFFFFF" opacity="0.72"/>
    <rect x="34" y="106" width="188" height="8" rx="4" fill="#FFFFFF" opacity="0.26"/>
    <rect x="34" y="122" width="142" height="8" rx="4" fill="#FFFFFF" opacity="0.20"/>
    <rect x="55" y="160" width="230" height="68" rx="14" fill="#D4FF00" opacity="0.14" stroke="#D4FF00" stroke-opacity="0.45"/>
    <rect x="70" y="176" width="84" height="9" rx="4.5" fill="#D4FF00"/>
    <rect x="70" y="194" width="184" height="8" rx="4" fill="#FFFFFF" opacity="0.75"/>
    <rect x="70" y="210" width="136" height="8" rx="4" fill="#FFFFFF" opacity="0.42"/>
    <rect x="20" y="246" width="126" height="62" rx="14" fill="#1E1E24" stroke="#FFFFFF" stroke-opacity="0.08"/>
    <rect x="34" y="262" width="52" height="8" rx="4" fill="#FFFFFF" opacity="0.34"/>
    <rect x="34" y="280" width="82" height="14" rx="5" fill="#D4FF00"/>
    <rect x="159" y="246" width="126" height="62" rx="14" fill="#1E1E24" stroke="#FFFFFF" stroke-opacity="0.08"/>
    <rect x="173" y="262" width="60" height="8" rx="4" fill="#FFFFFF" opacity="0.34"/>
    <rect x="173" y="280" width="86" height="14" rx="5" fill="#FFFFFF" opacity="0.78"/>
    <rect x="20" y="328" width="265" height="44" rx="22" fill="#D4FF00"/>
    <text x="152" y="355" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#09090B">useneo.tech</text>
  </g>

  <!-- Marca NEO topo esquerdo -->
  ${buildNeoCubeSvg(86, 84, 34, '#D4FF00')}
  <text x="130" y="110" font-family="${FONT}" font-size="28" font-weight="700" fill="#FFFFFF" letter-spacing="1">NEO</text>
  <text x="204" y="109" font-family="${FONT}" font-size="18" font-weight="500" fill="#A1A1AA">· Soluções Digitais &amp; IA</text>

  <!-- Eyebrow -->
  <rect x="86" y="164" width="${Math.max(150, eyebrow.length * 10 + 36)}" height="36" rx="18" fill="#D4FF00" fill-opacity="0.14" stroke="#D4FF00" stroke-opacity="0.45"/>
  <text x="106" y="188" font-family="${FONT}" font-size="15" font-weight="700" fill="#D4FF00">${esc(eyebrow)}</text>

  <!-- Título principal -->
  ${titleLines
    .map(
      (line, idx) =>
        `<text x="86" y="${268 + idx * 64}" font-family="${FONT}" font-size="52" font-weight="700" fill="#FFFFFF" letter-spacing="-0.8">${esc(line)}</text>`
    )
    .join('\n  ')}

  <!-- Subtítulo -->
  ${subLines
    .map(
      (line, idx) =>
        `<text x="86" y="${268 + titleLines.length * 64 + 18 + idx * 32}" font-family="${FONT}" font-size="22" font-weight="400" fill="#D4D4D8">${esc(line)}</text>`
    )
    .join('\n  ')}

  <!-- Selo inferior -->
  <rect x="86" y="492" width="${Math.min(620, Math.max(240, pill.length * 10.5 + 44))}" height="46" rx="23" fill="#D4FF00"/>
  <text x="110" y="521" font-family="${FONT}" font-size="18" font-weight="700" fill="#09090B">${esc(pill)}</text>
</svg>
`;
}

// =========================================================================
// TELAS DO PRODUTO NEO (900x600) — Zero fotos genéricas de banco!
// =========================================================================
function screenFrame(title, subtitle, bodySvg, dark = false) {
  const bg = dark ? '#0A0A0B' : '#F6F6F4';
  const surface = dark ? '#141418' : '#FFFFFF';
  const border = dark ? '#27272A' : '#E4E4E7';
  const text = dark ? '#FAFAFA' : '#0A0A0B';
  const muted = dark ? '#A1A1AA' : '#52525B';

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600">
  <defs>
    <pattern id="sdots" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="${dark ? '#FFFFFF' : '#0A0A0B'}" opacity="0.06"/>
    </pattern>
  </defs>
  <rect width="900" height="600" fill="${bg}"/>
  <rect width="900" height="600" fill="url(#sdots)"/>
  <!-- Janela principal NEO -->
  <rect x="34" y="34" width="832" height="532" rx="22" fill="${surface}" stroke="${border}" stroke-width="2"/>
  <!-- Top bar -->
  <rect x="34" y="34" width="832" height="56" rx="22" fill="${dark ? '#18181D' : '#EFEFED'}"/>
  <rect x="34" y="70" width="832" height="20" fill="${dark ? '#18181D' : '#EFEFED'}"/>
  <line x1="34" y1="90" x2="866" y2="90" stroke="${border}" stroke-width="1.5"/>
  <circle cx="62" cy="62" r="6" fill="#EF4444" opacity="0.8"/>
  <circle cx="82" cy="62" r="6" fill="#F59E0B" opacity="0.8"/>
  <circle cx="102" cy="62" r="6" fill="#22C55E" opacity="0.8"/>
  <text x="128" y="67" font-family="${FONT}" font-size="16" font-weight="700" fill="${text}">${esc(title)}</text>
  <text x="842" y="66" text-anchor="end" font-family="${FONT}" font-size="13" font-weight="500" fill="${muted}">${esc(subtitle)}</text>
  ${bodySvg}
</svg>`;
}

const SCREENS = {
  'screen-inbox-whatsapp.png': screenFrame(
    'NEO · Conversas WhatsApp IA',
    'IA Ativa · Pausa em 1 clique',
    `
    <!-- Sidebar conversas -->
    <rect x="52" y="108" width="236" height="440" rx="14" fill="#F6F6F4" stroke="#E4E4E7"/>
    <rect x="66" y="122" width="208" height="32" rx="10" fill="#FFFFFF" stroke="#D4D4D8"/>
    <text x="82" y="143" font-family="${FONT}" font-size="12" fill="#71717A">Buscar conversa...</text>
    <rect x="66" y="168" width="208" height="62" rx="12" fill="#FFFFFF" stroke="#0A0A0B" stroke-width="1.5"/>
    <circle cx="94" cy="199" r="16" fill="#D4FF00"/>
    <text x="94" y="204" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#09090B">RC</text>
    <text x="118" y="194" font-family="${FONT}" font-size="13" font-weight="700" fill="#0A0A0B">Roberto Costa</text>
    <text x="118" y="212" font-family="${FONT}" font-size="11" fill="#52525B">IA: Horário confirmado!</text>
    <rect x="66" y="242" width="208" height="58" rx="12" fill="#EFEFED"/>
    <circle cx="94" cy="271" r="16" fill="#0A0A0B"/>
    <text x="94" y="276" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#D4FF00">FM</text>
    <text x="118" y="266" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">Ferragens Marlene</text>
    <text x="118" y="284" font-family="${FONT}" font-size="11" fill="#52525B">Áudio transcrito (0:14)</text>
    <rect x="66" y="312" width="208" height="58" rx="12" fill="#EFEFED"/>
    <circle cx="94" cy="341" r="16" fill="#25D366"/>
    <text x="94" y="346" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#FFFFFF">CB</text>
    <text x="118" y="336" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">Condomínio Bela Vista</text>
    <text x="118" y="354" font-family="${FONT}" font-size="11" fill="#52525B">Orçamento enviado PDF</text>
    <!-- Chat area -->
    <rect x="306" y="108" width="540" height="440" rx="14" fill="#FBFBF9" stroke="#E4E4E7"/>
    <rect x="306" y="108" width="540" height="52" rx="14" fill="#FFFFFF"/>
    <line x1="306" y1="160" x2="846" y2="160" stroke="#E4E4E7"/>
    <text x="326" y="139" font-family="${FONT}" font-size="14" font-weight="700" fill="#0A0A0B">Roberto Costa</text>
    <rect x="438" y="124" width="66" height="22" rx="11" fill="#DCFCE7"/>
    <text x="471" y="139" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#166534">IA Ativa</text>
    <rect x="688" y="120" width="140" height="30" rx="15" fill="#0A0A0B"/>
    <text x="758" y="139" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#D4FF00">Assumir conversa</text>
    <!-- Mensagem cliente -->
    <rect x="328" y="182" width="320" height="62" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
    <text x="346" y="207" font-family="${FONT}" font-size="13" fill="#0A0A0B">Oi! Vocês fazem limpeza de caixa de gordura</text>
    <text x="346" y="226" font-family="${FONT}" font-size="13" fill="#0A0A0B">ainda hoje? Quanto fica?</text>
    <!-- Mensagem IA -->
    <rect x="448" y="262" width="376" height="90" rx="16" fill="#DCF8C6" stroke="#B7E49E"/>
    <text x="466" y="287" font-family="${FONT}" font-size="12" font-weight="700" fill="#14532D">IA NEO:</text>
    <text x="466" y="308" font-family="${FONT}" font-size="13" fill="#0A0A0B">Olá, Roberto! Fazemos sim. Tenho janela livre</text>
    <text x="466" y="327" font-family="${FONT}" font-size="13" fill="#0A0A0B">hoje às 15h30. A visita técnica sai a partir de</text>
    <text x="466" y="343" font-family="${FONT}" font-size="12" font-weight="700" fill="#0A0A0B">R$ 130,00. Quer reservar?</text>
    <!-- Mensagem áudio transcrito -->
    <rect x="328" y="370" width="340" height="58" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
    <rect x="346" y="384" width="24" height="24" rx="12" fill="#0A0A0B"/>
    <polygon points="355,390 364,396 355,402" fill="#D4FF00"/>
    <text x="380" y="396" font-family="${FONT}" font-size="11" font-weight="700" fill="#52525B">Áudio transcrito pela IA</text>
    <text x="380" y="414" font-family="${FONT}" font-size="12" fill="#0A0A0B">"Pode reservar às 15h30 na Rua das Flores."</text>
    <!-- Input bar -->
    <rect x="326" y="492" width="500" height="40" rx="20" fill="#FFFFFF" stroke="#D4D4D8"/>
    <text x="350" y="517" font-family="${FONT}" font-size="12" fill="#71717A">Digite uma mensagem ou assuma o atendimento...</text>
    <circle cx="802" cy="512" r="15" fill="#D4FF00"/>
  `
  ),

  'screen-vendas-orcamento.png': screenFrame(
    'NEO · Vendas & Orçamentos',
    'PDF + Assinatura + QR Code PIX',
    `
    <!-- Resumo KPIs -->
    <rect x="54" y="112" width="250" height="90" rx="16" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="74" y="142" font-family="${FONT}" font-size="12" font-weight="600" fill="#52525B">Em andamento</text>
    <text x="74" y="178" font-family="${FONT}" font-size="28" font-weight="700" fill="#0A0A0B">R$ 8.420,00</text>
    <rect x="325" y="112" width="250" height="90" rx="16" fill="#F0FDF4" stroke="#BBF7D0"/>
    <text x="345" y="142" font-family="${FONT}" font-size="12" font-weight="600" fill="#166534">Finalizados</text>
    <text x="345" y="178" font-family="${FONT}" font-size="28" font-weight="700" fill="#15803D">R$ 21.750,00</text>
    <rect x="596" y="112" width="250" height="90" rx="16" fill="#0A0A0B"/>
    <text x="616" y="142" font-family="${FONT}" font-size="12" font-weight="600" fill="#D4FF00">Total do mês</text>
    <text x="616" y="178" font-family="${FONT}" font-size="28" font-weight="700" fill="#FFFFFF">R$ 30.170,00</text>
    <!-- Tabela -->
    <rect x="54" y="224" width="792" height="320" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
    <rect x="54" y="224" width="792" height="44" rx="16" fill="#EFEFED"/>
    <text x="78" y="252" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">CÓDIGO</text>
    <text x="176" y="252" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">CLIENTE</text>
    <text x="456" y="252" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">VALOR</text>
    <text x="588" y="252" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">STATUS</text>
    <text x="742" y="252" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">AÇÕES</text>
    ${[
      ['2PGH', 'Murilo Henrique Wilbert', 'R$ 1.230,00', 'Finalizado', '#DCFCE7', '#166534'],
      ['39KJ', 'Ferragens Marlene Ltda', 'R$ 1.200,00', 'Em andamento', '#E0F2FE', '#075985'],
      ['23TR', 'Condomínio Bela Vista', 'R$ 546,00', 'Finalizado', '#DCFCE7', '#166534'],
      ['88AB', 'Restaurante Sabor do Sul', 'R$ 2.890,00', 'Em andamento', '#E0F2FE', '#075985']
    ]
      .map(
        (r, i) => `
      <line x1="54" y1="${268 + i * 68}" x2="846" y2="${268 + i * 68}" stroke="#E4E4E7"/>
      <text x="78" y="${308 + i * 68}" font-family="${FONT}" font-size="13" font-weight="700" fill="#52525B">${r[0]}</text>
      <text x="176" y="${308 + i * 68}" font-family="${FONT}" font-size="14" font-weight="600" fill="#0A0A0B">${r[1]}</text>
      <text x="456" y="${308 + i * 68}" font-family="${FONT}" font-size="14" font-weight="700" fill="#0A0A0B">${r[2]}</text>
      <rect x="580" y="${290 + i * 68}" width="122" height="28" rx="14" fill="${r[4]}"/>
      <text x="641" y="${309 + i * 68}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="${r[5]}">${r[3]}</text>
      <rect x="734" y="${290 + i * 68}" width="92" height="28" rx="8" fill="#F6F6F4" stroke="#D4D4D8"/>
      <text x="780" y="${309 + i * 68}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#0A0A0B">PDF · PIX</text>
    `
      )
      .join('')}
  `
  ),

  'screen-cobrancas.png': screenFrame(
    'NEO · Cobranças & Financeiro',
    'NF / Boleto + Fila Anti-Spam',
    `
    <rect x="54" y="112" width="250" height="86" rx="16" fill="#FEF3C7" stroke="#FDE68A"/>
    <text x="74" y="140" font-family="${FONT}" font-size="12" font-weight="700" fill="#92400E">Em andamento</text>
    <text x="74" y="176" font-family="${FONT}" font-size="26" font-weight="700" fill="#78350F">R$ 4.680,00</text>
    <rect x="325" y="112" width="250" height="86" rx="16" fill="#DCFCE7" stroke="#BBF7D0"/>
    <text x="345" y="140" font-family="${FONT}" font-size="12" font-weight="700" fill="#166534">Finalizados (Pagos)</text>
    <text x="345" y="176" font-family="${FONT}" font-size="26" font-weight="700" fill="#15803D">R$ 16.450,00</text>
    <rect x="596" y="112" width="250" height="86" rx="16" fill="#0A0A0B"/>
    <text x="616" y="140" font-family="${FONT}" font-size="12" font-weight="700" fill="#D4FF00">Total filtrado</text>
    <text x="616" y="176" font-family="${FONT}" font-size="26" font-weight="700" fill="#FFFFFF">R$ 21.130,00</text>
    <rect x="54" y="218" width="792" height="54" rx="12" fill="#F6F6F4" stroke="#E4E4E7"/>
    <circle cx="80" cy="245" r="8" fill="#22C55E"/>
    <text x="98" y="250" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">Fila anti-spam ativa: lembretes com intervalo seguro entre 25 e 55 segundos</text>
    <rect x="54" y="290" width="792" height="252" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
    ${[
      ['R$ 1.230,00', 'Pago', '#DCFCE7', '#166534', 'NF + Boleto', 'Murilo Henrique Wilbert'],
      ['R$ 890,00', 'Em aberto', '#EDE9FE', '#5B21B6', 'Boleto PDF', 'Ferragens Marlene'],
      ['R$ 2.150,00', 'Informou pagamento', '#E0F2FE', '#075985', 'NF XML', 'Condomínio Bela Vista']
    ]
      .map(
        (r, i) => `
      ${i > 0 ? `<line x1="54" y1="${290 + i * 84}" x2="846" y2="${290 + i * 84}" stroke="#E4E4E7"/>` : ''}
      <text x="78" y="${336 + i * 84}" font-family="${FONT}" font-size="16" font-weight="700" fill="#0A0A0B">${r[0]}</text>
      <rect x="218" y="${318 + i * 84}" width="150" height="28" rx="14" fill="${r[2]}"/>
      <text x="293" y="${337 + i * 84}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="${r[3]}">${r[1]}</text>
      <text x="404" y="${336 + i * 84}" font-family="${FONT}" font-size="14" font-weight="600" fill="#0A0A0B">${r[5]}</text>
      <rect x="698" y="${318 + i * 84}" width="126" height="28" rx="8" fill="#EFEFED"/>
      <text x="761" y="${337 + i * 84}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#0A0A0B">${r[4]}</text>
    `
      )
      .join('')}
  `
  ),

  'screen-agenda.png': screenFrame(
    'NEO · Agenda Inteligente',
    'Confirmação automática no WhatsApp',
    `
    <rect x="54" y="114" width="248" height="430" rx="16" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="76" y="148" font-family="${FONT}" font-size="15" font-weight="700" fill="#0A0A0B">Dezembro 2026</text>
    ${Array.from({ length: 28 })
      .map((_, i) => {
        const col = i % 7;
        const row = Math.floor(i / 7);
        const cx = 86 + col * 30;
        const cy = 190 + row * 34;
        const isActive = i === 22;
        return `${isActive ? `<circle cx="${cx}" cy="${cy - 4}" r="13" fill="#D4FF00"/>` : ''}<text x="${cx}" y="${cy}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="${isActive ? '700' : '500'}" fill="${isActive ? '#09090B' : '#3F3F46'}">${i + 1}</text>`;
      })
      .join('')}
    <rect x="74" y="346" width="208" height="176" rx="12" fill="#FFFFFF" stroke="#E4E4E7"/>
    <text x="92" y="376" font-family="${FONT}" font-size="12" font-weight="700" fill="#52525B">EQUIPE ATIVA</text>
    <text x="92" y="410" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">● Equipe 01 · Caminhão</text>
    <text x="92" y="442" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">● Laura Isabelly</text>
    <text x="92" y="474" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">● Murilo Wilbert</text>
    <text x="92" y="502" font-family="${FONT}" font-size="11" fill="#16A34A">Confirmação WA ligada</text>
    <!-- Slots -->
    ${[
      ['09:00', 'Desentupimento de pia', 'Confirmado via WA', '#DCFCE7', '#166534'],
      ['11:00', 'Hidrojateamento residencial', 'Aguardando resposta', '#FEF3C7', '#92400E'],
      ['14:30', 'Limpeza de caixa de gordura', 'Confirmado via WA', '#DCFCE7', '#166534'],
      ['16:30', 'Visita técnica comercial', 'Auto-agendado IA', '#E0F2FE', '#075985']
    ]
      .map(
        (s, i) => `
      <rect x="326" y="${114 + i * 108}" width="520" height="92" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
      <rect x="346" y="${138 + i * 108}" width="78" height="42" rx="10" fill="#0A0A0B"/>
      <text x="385" y="${164 + i * 108}" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#D4FF00">${s[0]}</text>
      <text x="444" y="${154 + i * 108}" font-family="${FONT}" font-size="16" font-weight="700" fill="#0A0A0B">${s[1]}</text>
      <text x="444" y="${178 + i * 108}" font-family="${FONT}" font-size="12" fill="#52525B">Lembrete automático 24h antes · Sem conflito</text>
      <rect x="680" y="${144 + i * 108}" width="146" height="30" rx="15" fill="${s[3]}"/>
      <text x="753" y="${163 + i * 108}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="${s[4]}">${s[2]}</text>
    `
      )
      .join('')}
  `
  ),

  'screen-clientes.png': screenFrame(
    'NEO · Clientes PF / CNPJ',
    'Histórico de Vendas & Cobranças',
    `
    <rect x="54" y="114" width="792" height="58" rx="14" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="78" y="149" font-family="${FONT}" font-size="14" font-weight="700" fill="#0A0A0B">Cadastro unificado com consulta automática de CNPJ, CEP e foto do WhatsApp</text>
    ${[
      ['MW', 'Murilo Henrique Wilbert', 'CPF · 044.xxx.xxx-52', '3 vendas · 2 cobranças', '#D4FF00', '#09090B'],
      ['RS', 'Restaurante Sabor do Sul', 'CNPJ · 12.345.678/0001-90', '5 vendas · 4 cobranças', '#0A0A0B', '#D4FF00'],
      ['CB', 'Condomínio Bela Vista', 'CNPJ · 23.456.789/0001-12', '8 vendas · 7 cobranças', '#22C55E', '#FFFFFF']
    ]
      .map(
        (c, i) => `
      <rect x="54" y="${194 + i * 116}" width="792" height="100" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
      <circle cx="106" cy="${244 + i * 116}" r="26" fill="${c[4]}"/>
      <text x="106" y="${250 + i * 116}" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="${c[5]}">${c[0]}</text>
      <circle cx="126" cy="${264 + i * 116}" r="9" fill="#25D366" stroke="#FFFFFF" stroke-width="2"/>
      <text x="150" y="${236 + i * 116}" font-family="${FONT}" font-size="17" font-weight="700" fill="#0A0A0B">${c[1]}</text>
      <text x="150" y="${260 + i * 116}" font-family="${FONT}" font-size="13" fill="#52525B">${c[2]} · WhatsApp vinculado</text>
      <rect x="614" y="${228 + i * 116}" width="208" height="34" rx="17" fill="#EFEFED"/>
      <text x="718" y="${250 + i * 116}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#0A0A0B">${c[3]}</text>
    `
      )
      .join('')}
  `
  ),

  'screen-catalogo-estoque.png': screenFrame(
    'NEO · Catálogo & Estoque Vivo',
    'CSV, Excel & API PDV sincronizados',
    `
    ${[
      ['Parafuso Sextavado 1/4', 'R$ 0,85 / un', '420 em estoque', 'SKU 1042'],
      ['Tubo PVC 100mm Tigre', 'R$ 64,90 / barra', '38 em estoque', 'SKU 2091'],
      ['Registro Esfera 3/4', 'R$ 29,50 / un', '19 em estoque', 'SKU 3118'],
      ['Bomba Submersa 1CV', 'R$ 689,00 / un', '6 em estoque', 'SKU 4402']
    ]
      .map((p, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = 54 + col * 408;
        const y = 114 + row * 218;
        return `
      <rect x="${x}" y="${y}" width="384" height="196" rx="18" fill="#FFFFFF" stroke="#E4E4E7"/>
      <rect x="${x + 18}" y="${y + 18}" width="348" height="72" rx="12" fill="#F6F6F4"/>
      <rect x="${x + 32}" y="${y + 34}" width="84" height="22" rx="11" fill="#0A0A0B"/>
      <text x="${x + 74}" y="${y + 49}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#D4FF00">${p[3]}</text>
      <rect x="${x + 240}" y="${y + 34}" width="112" height="22" rx="11" fill="#DCFCE7"/>
      <text x="${x + 296}" y="${y + 49}" text-anchor="middle" font-family="${FONT}" font-size="10" font-weight="700" fill="#166534">${p[2]}</text>
      <text x="${x + 18}" y="${y + 122}" font-family="${FONT}" font-size="18" font-weight="700" fill="#0A0A0B">${p[0]}</text>
      <text x="${x + 18}" y="${y + 158}" font-family="${FONT}" font-size="22" font-weight="700" fill="#0A0A0B">${p[1]}</text>
      <text x="${x + 366}" y="${y + 156}" text-anchor="end" font-family="${FONT}" font-size="11" font-weight="600" fill="#52525B">Sync ativo</text>
    `;
      })
      .join('')}
  `
  ),

  'screen-landing-page.png': screenFrame(
    'NEO · Landing Page Sob Medida',
    'SEO + AEO + Velocidade Mobile',
    `
    <rect x="54" y="114" width="792" height="430" rx="18" fill="#0A0A0B"/>
    <rect x="86" y="146" width="128" height="26" rx="13" fill="#D4FF00"/>
    <text x="150" y="164" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#09090B">CARREGA EM 0,9s</text>
    <text x="86" y="226" font-family="${FONT}" font-size="38" font-weight="700" fill="#FFFFFF">Páginas criadas para</text>
    <text x="86" y="272" font-family="${FONT}" font-size="38" font-weight="700" fill="#D4FF00">converter cliques em leads.</text>
    <text x="86" y="316" font-family="${FONT}" font-size="16" fill="#A1A1AA">HTML semântico, JSON-LD, Open Graph 1200x630 e CTA direto no WhatsApp.</text>
    <rect x="86" y="350" width="194" height="46" rx="23" fill="#D4FF00"/>
    <text x="183" y="378" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#09090B">Solicitar orçamento</text>
    <rect x="294" y="350" width="170" height="46" rx="23" fill="none" stroke="#3F3F46" stroke-width="1.5"/>
    <text x="379" y="378" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="600" fill="#FFFFFF">Ver serviços</text>
    <!-- Mini cards métricas SEO -->
    <rect x="86" y="428" width="224" height="86" rx="14" fill="#18181D" stroke="#27272A"/>
    <text x="108" y="458" font-family="${FONT}" font-size="12" fill="#A1A1AA">Google Lighthouse</text>
    <text x="108" y="494" font-family="${FONT}" font-size="28" font-weight="700" fill="#D4FF00">98 / 100</text>
    <rect x="330" y="428" width="224" height="86" rx="14" fill="#18181D" stroke="#27272A"/>
    <text x="352" y="458" font-family="${FONT}" font-size="12" fill="#A1A1AA">Core Web Vitals</text>
    <text x="352" y="494" font-family="${FONT}" font-size="28" font-weight="700" fill="#FFFFFF">LCP &lt; 1,5s</text>
    <rect x="574" y="428" width="240" height="86" rx="14" fill="#18181D" stroke="#27272A"/>
    <text x="596" y="458" font-family="${FONT}" font-size="12" fill="#A1A1AA">Pronta para IA &amp; SEO</text>
    <text x="596" y="494" font-family="${FONT}" font-size="24" font-weight="700" fill="#FFFFFF">SSR + llms.txt</text>
  `,
    true
  ),

  'screen-ia-instagram.png': screenFrame(
    'NEO · IA para Instagram',
    'Direct & Comentários em segundos',
    `
    <rect x="54" y="114" width="370" height="430" rx="18" fill="#FFFFFF" stroke="#E4E4E7"/>
    <rect x="74" y="136" width="330" height="210" rx="14" fill="#18181B"/>
    <text x="239" y="232" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="700" fill="#D4FF00">REEL · PROMOÇÃO ATIVA</text>
    <text x="239" y="258" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#D4D4D8">48 comentários aguardando resposta</text>
    <text x="74" y="382" font-family="${FONT}" font-size="14" font-weight="700" fill="#0A0A0B">@camila.souza comentou:</text>
    <text x="74" y="406" font-family="${FONT}" font-size="14" fill="#52525B">"Qual o valor e como faço para agendar?"</text>
    <rect x="74" y="430" width="330" height="88" rx="12" fill="#F0FDF4" stroke="#BBF7D0"/>
    <text x="90" y="456" font-family="${FONT}" font-size="12" font-weight="700" fill="#166534">Respondido pela IA em 3s</text>
    <text x="90" y="480" font-family="${FONT}" font-size="13" fill="#0A0A0B">"Te enviei o valor e os horários livres</text>
    <text x="90" y="499" font-family="${FONT}" font-size="13" fill="#0A0A0B">no Direct agora mesmo!"</text>
    <!-- Direct panel -->
    <rect x="448" y="114" width="398" height="430" rx="18" fill="#FFFFFF" stroke="#E4E4E7"/>
    <text x="474" y="152" font-family="${FONT}" font-size="16" font-weight="700" fill="#0A0A0B">Direct · @camila.souza</text>
    <rect x="474" y="176" width="346" height="96" rx="16" fill="#0A0A0B"/>
    <text x="494" y="204" font-family="${FONT}" font-size="12" font-weight="700" fill="#D4FF00">IA NEO (Direct):</text>
    <text x="494" y="226" font-family="${FONT}" font-size="13" fill="#FFFFFF">Oi Camila! O serviço está R$ 197 no plano</text>
    <text x="494" y="246" font-family="${FONT}" font-size="13" fill="#FFFFFF">anual. Quer que eu chame no WhatsApp?</text>
    <rect x="524" y="290" width="296" height="58" rx="16" fill="#EFEFED"/>
    <text x="544" y="324" font-family="${FONT}" font-size="13" fill="#0A0A0B">Sim! Meu whats é (51) 9xxxx-xxxx</text>
    <rect x="474" y="370" width="346" height="72" rx="14" fill="#DCFCE7" stroke="#86EFAC"/>
    <text x="494" y="400" font-family="${FONT}" font-size="13" font-weight="700" fill="#166534">Lead qualificado e enviado ao painel</text>
    <text x="494" y="422" font-family="${FONT}" font-size="12" fill="#15803D">Zero espera fora do horário comercial.</text>
    <rect x="474" y="468" width="346" height="48" rx="24" fill="#D4FF00"/>
    <text x="647" y="497" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#09090B">Continuar no WhatsApp</text>
  `
  ),

  'screen-ia-email.png': screenFrame(
    'NEO · IA para E-mail Corporativo',
    'Triagem + Rascunho ou Envio Automático',
    `
    <rect x="54" y="114" width="262" height="430" rx="16" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="74" y="148" font-family="${FONT}" font-size="13" font-weight="700" fill="#52525B">CAIXAS CLASSIFICADAS</text>
    ${[
      ['Orçamentos', '14', '#D4FF00', '#09090B'],
      ['Financeiro', '6', '#E0F2FE', '#075985'],
      ['Suporte urgente', '2', '#FEE2E2', '#991B1B'],
      ['Respondidos IA', '39', '#DCFCE7', '#166534']
    ]
      .map(
        (b, i) => `
      <rect x="70" y="${170 + i * 62}" width="230" height="46" rx="12" fill="#FFFFFF" stroke="#E4E4E7"/>
      <text x="88" y="${198 + i * 62}" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">${b[0]}</text>
      <rect x="248" y="${182 + i * 62}" width="38" height="22" rx="11" fill="${b[2]}"/>
      <text x="267" y="${197 + i * 62}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="${b[3]}">${b[1]}</text>
    `
      )
      .join('')}
    <rect x="336" y="114" width="510" height="430" rx="16" fill="#FFFFFF" stroke="#E4E4E7"/>
    <text x="362" y="152" font-family="${FONT}" font-size="18" font-weight="700" fill="#0A0A0B">Pedido de Orçamento · Condomínio Solar</text>
    <text x="362" y="176" font-family="${FONT}" font-size="12" fill="#52525B">De: administracao@condominiosolar.com.br · Anexo: especificacao.pdf</text>
    <line x1="336" y1="194" x2="846" y2="194" stroke="#E4E4E7"/>
    <rect x="362" y="214" width="458" height="230" rx="14" fill="#F6F6F4" stroke="#E4E4E7"/>
    <rect x="380" y="232" width="166" height="24" rx="12" fill="#0A0A0B"/>
    <text x="463" y="248" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#D4FF00">Rascunho pronto pela IA</text>
    <text x="380" y="284" font-family="${FONT}" font-size="14" fill="#0A0A0B">Olá! Analisamos o PDF enviado e separamos a</text>
    <text x="380" y="308" font-family="${FONT}" font-size="14" fill="#0A0A0B">proposta técnica com prazo de execução de 2 dias</text>
    <text x="380" y="332" font-family="${FONT}" font-size="14" fill="#0A0A0B">úteis. Podemos agendar uma visita para amanhã</text>
    <text x="380" y="356" font-family="${FONT}" font-size="14" fill="#0A0A0B">às 09h ou preferem na parte da tarde?</text>
    <text x="380" y="410" font-family="${FONT}" font-size="12" font-weight="600" fill="#16A34A">● Prioridade: Alta · Classificado como Comercial</text>
    <rect x="362" y="472" width="176" height="44" rx="22" fill="#D4FF00"/>
    <text x="450" y="499" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#09090B">Aprovar e enviar</text>
    <rect x="554" y="472" width="166" height="44" rx="22" fill="#EFEFED"/>
    <text x="637" y="499" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="600" fill="#0A0A0B">Editar resposta</text>
  `
  ),

  'screen-software-modular.png': screenFrame(
    'NEO · Software Sob Medida & Painel Modular',
    'Arquitetura Multi-Tenant · OWASP',
    `
    ${[
      ['IA WhatsApp', 'Ativo', '#D4FF00', '#09090B'],
      ['Agenda & OS', 'Ativo', '#DCFCE7', '#166534'],
      ['Vendas & PIX', 'Ativo', '#DCFCE7', '#166534'],
      ['Cobranças NF', 'Ativo', '#DCFCE7', '#166534'],
      ['Web → Links', 'Ativo', '#DCFCE7', '#166534'],
      ['API / ERP', 'Sob medida', '#E0F2FE', '#075985']
    ]
      .map((m, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = 54 + col * 270;
        const y = 118 + row * 144;
        return `
      <rect x="${x}" y="${y}" width="250" height="124" rx="18" fill="#18181D" stroke="#27272A" stroke-width="1.5"/>
      <text x="${x + 22}" y="${y + 48}" font-family="${FONT}" font-size="19" font-weight="700" fill="#FFFFFF">${esc(m[0])}</text>
      <rect x="${x + 22}" y="${y + 72}" width="106" height="28" rx="14" fill="${m[2]}"/>
      <text x="${x + 75}" y="${y + 91}" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="${m[3]}">${m[1]}</text>
    `;
      })
      .join('')}
    <rect x="54" y="416" width="792" height="122" rx="18" fill="#18181D" stroke="#D4FF00" stroke-opacity="0.4"/>
    <text x="82" y="458" font-family="${FONT}" font-size="18" font-weight="700" fill="#D4FF00">Segurança e isolamento garantidos por tenant</text>
    <text x="82" y="488" font-family="${FONT}" font-size="14" fill="#D4D4D8">Proteção anti-IDOR, anti-XSS, anti-SSRF, criptografia HTTPS/TLS e conformidade LGPD.</text>
    <text x="82" y="514" font-family="${FONT}" font-size="13" fill="#A1A1AA">13/13 verificações automatizadas OWASP · Node.js, React, Prisma &amp; APIs REST</text>
  `,
    true
  ),

  'screen-metricas.png': screenFrame(
    'NEO · Tráfego, Métricas & Demandas',
    'Dados reais em tempo real',
    `
    <rect x="54" y="114" width="184" height="92" rx="16" fill="#0A0A0B"/>
    <text x="72" y="144" font-family="${FONT}" font-size="12" fill="#A1A1AA">Taxa da IA</text>
    <text x="72" y="182" font-family="${FONT}" font-size="30" font-weight="700" fill="#D4FF00">92%</text>
    <rect x="256" y="114" width="184" height="92" rx="16" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="274" y="144" font-family="${FONT}" font-size="12" fill="#52525B">Cliques no Link Hub</text>
    <text x="274" y="182" font-family="${FONT}" font-size="30" font-weight="700" fill="#0A0A0B">3.480</text>
    <rect x="458" y="114" width="184" height="92" rx="16" fill="#F6F6F4" stroke="#E4E4E7"/>
    <text x="476" y="144" font-family="${FONT}" font-size="12" fill="#52525B">Tempo médio</text>
    <text x="476" y="182" font-family="${FONT}" font-size="30" font-weight="700" fill="#0A0A0B">4,2s</text>
    <rect x="660" y="114" width="186" height="92" rx="16" fill="#FEF3C7" stroke="#FDE68A"/>
    <text x="678" y="144" font-family="${FONT}" font-size="12" fill="#92400E">Demandas perdidas</text>
    <text x="678" y="182" font-family="${FONT}" font-size="30" font-weight="700" fill="#78350F">17</text>
    <!-- Gráfico de barras -->
    <rect x="54" y="232" width="792" height="310" rx="18" fill="#FFFFFF" stroke="#E4E4E7"/>
    <text x="80" y="270" font-family="${FONT}" font-size="16" font-weight="700" fill="#0A0A0B">Atendimentos e conversões por dia</text>
    ${[110, 148, 128, 184, 168, 212, 198, 224, 190, 232]
      .map((h, i) => {
        const x = 94 + i * 72;
        const y = 502 - h;
        const isLast = i >= 8;
        return `<rect x="${x}" y="${y}" width="44" height="${h}" rx="10" fill="${isLast ? '#D4FF00' : '#0A0A0B'}" opacity="${isLast ? '1' : '0.82'}"/>`;
      })
      .join('')}
  `
  ),

  'screen-controle-humano.png': screenFrame(
    'NEO · Controle Humano & Equipe',
    'Atendimento híbrido sem atrito',
    `
    <rect x="54" y="114" width="792" height="430" rx="18" fill="#F6F6F4" stroke="#E4E4E7"/>
    <rect x="82" y="146" width="356" height="366" rx="18" fill="#FFFFFF" stroke="#E4E4E7"/>
    <circle cx="132" cy="198" r="24" fill="#DCFCE7"/>
    <text x="132" y="204" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#166534">IA</text>
    <text x="172" y="194" font-family="${FONT}" font-size="19" font-weight="700" fill="#0A0A0B">Modo IA Ativo</text>
    <text x="172" y="216" font-family="${FONT}" font-size="13" fill="#52525B">Triagem, preços, agenda e dúvidas</text>
    <text x="108" y="274" font-family="${FONT}" font-size="14" fill="#0A0A0B">● Responde em segundos, 24h/dia</text>
    <text x="108" y="310" font-family="${FONT}" font-size="14" fill="#0A0A0B">● Lê áudios, fotos e PDFs</text>
    <text x="108" y="346" font-family="${FONT}" font-size="14" fill="#0A0A0B">● Não inventa preço nem estoque</text>
    <text x="108" y="382" font-family="${FONT}" font-size="14" fill="#0A0A0B">● Fila cadenciada anti-spam</text>
    <rect x="108" y="428" width="304" height="50" rx="25" fill="#0A0A0B"/>
    <text x="260" y="458" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#D4FF00">Pausar IA em 1 clique</text>

    <rect x="462" y="146" width="356" height="366" rx="18" fill="#0A0A0B"/>
    <circle cx="512" cy="198" r="24" fill="#D4FF00"/>
    <text x="512" y="204" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#09090B">EQ</text>
    <text x="552" y="194" font-family="${FONT}" font-size="19" font-weight="700" fill="#FFFFFF">Atendimento Humano</text>
    <text x="552" y="216" font-family="${FONT}" font-size="13" fill="#A1A1AA">Operador selecionado por sessão</text>
    <text x="488" y="274" font-family="${FONT}" font-size="14" fill="#E4E4E7">● Assina automaticamente como *Nome:</text>
    <text x="488" y="310" font-family="${FONT}" font-size="14" fill="#E4E4E7">● Pausa a IA só naquele cliente hoje</text>
    <text x="488" y="346" font-family="${FONT}" font-size="14" fill="#E4E4E7">● Histórico completo sem repetições</text>
    <text x="488" y="382" font-family="${FONT}" font-size="14" fill="#E4E4E7">● Envio de PIX, contato, foto e PDF</text>
    <rect x="488" y="428" width="304" height="50" rx="25" fill="#D4FF00"/>
    <text x="640" y="458" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="#09090B">Retomar IA automaticamente</text>
  `
  )
};

function main() {
  // 1. OG Images 1200x630
  const ogJobs = [
    {
      file: 'neo-home.png',
      eyebrow: 'NEO | SOLUÇÕES DIGITAIS & IA',
      title: 'IA para WhatsApp, Sites e Software',
      subtitle: 'Atendimento humanizado 24h, landing pages rápidas e sistemas sob medida.',
      pill: 'Planos a partir de R$ 197/mês'
    },
    {
      file: 'neo-sobre.png',
      eyebrow: 'SOBRE A NEO',
      title: 'Engenharia e IA sem cara de robô',
      subtitle: 'Sistemas rápidos, seguros, multi-tenant e em conformidade com a LGPD.',
      pill: 'Atendimento em todo o Brasil'
    },
    {
      file: 'neo-servicos.png',
      eyebrow: 'SERVIÇOS NEO',
      title: '6 frentes digitais no mesmo ecossistema',
      subtitle: 'WhatsApp, Instagram, E-mail, Landing Pages, Link na Bio e Software.',
      pill: 'Contratação independente ou integrada'
    },
    ...catalog.services.map((s) => ({
      file: path.basename(s.ogImage),
      eyebrow: s.category.toUpperCase(),
      title: s.name,
      subtitle: s.description,
      pill: s.timeline.summary
    }))
  ];

  for (const job of ogJobs) {
    const out = path.join(ogDir, job.file);
    renderSvgToPng(buildOgSvg(job), out, 1200);
  }

  // 2. Preserva screenshots reais do sistema em web/public/assets/screens/ (capturados via capture_real_screens.js)
  console.log(
    `[generate_seo_assets] OK: ${ogJobs.length} imagens OG (1200x630). Telas reais em web/public/assets/screens/ preservadas.`
  );
}

main();
