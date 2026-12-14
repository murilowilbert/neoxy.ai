import * as THREE from 'three';
import { getSmoothPingPongScroll } from './bentoTextures';

export type LinkHubLiveVariant = 'brasa' | 'guri' | 'studio';

const FONT = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const W = 720;
const H = 1556;

const BRASA_URLS = [
  'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=700&q=85',
  'https://images.unsplash.com/photo-1553979459-d2229ba7433b?auto=format&fit=crop&w=700&q=85',
  'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=700&q=85',
  'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=700&q=85'
];

const STUDIO_URLS = [
  'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?auto=format&fit=crop&w=700&q=85',
  'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=700&q=85'
];

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  radius: number,
  fallbackGrad: [string, string],
  srcRect?: [number, number, number, number]
) {
  ctx.save();
  rr(ctx, dx, dy, dw, dh, radius);
  ctx.clip();

  if (img && img.complete && img.naturalWidth > 0) {
    const [sx, sy, sw, sh] = srcRect || [0, 0, img.naturalWidth, img.naturalHeight];
    const targetRatio = dw / dh;
    const srcRatio = sw / sh;
    let cropX = sx;
    let cropY = sy;
    let cropW = sw;
    let cropH = sh;
    if (srcRatio > targetRatio) {
      cropW = sh * targetRatio;
      cropX = sx + (sw - cropW) / 2;
    } else {
      cropH = sw / targetRatio;
      cropY = sy + (sh - cropH) / 2;
    }
    ctx.drawImage(img, cropX, cropY, cropW, cropH, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
    g.addColorStop(0, fallbackGrad[0]);
    g.addColorStop(1, fallbackGrad[1]);
    ctx.fillStyle = g;
    ctx.fillRect(dx, dy, dw, dh);
  }
  ctx.restore();
}

function drawIosStatusAndNavbar(
  ctx: CanvasRenderingContext2D,
  opts: {
    lightSurfaceUnderTop: boolean;
    brand: string;
    ctaLabel: string;
    ctaBg: string;
    ctaFg: string;
  }
) {
  const { lightSurfaceUnderTop, brand, ctaLabel, ctaBg, ctaFg } = opts;
  const fg = lightSurfaceUnderTop ? '#0A0A0B' : '#FFFFFF';

  // Barra de status iOS fixa (09:41 | sinal + Wi-Fi + bateria; Dynamic Island física já existe no GLB)
  ctx.fillStyle = fg;
  ctx.font = `700 24px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 50, 48);

  // Sinal celular (4 barras)
  ctx.fillStyle = fg;
  [10, 15, 20, 25].forEach((bh, i) => {
    rr(ctx, 548 + i * 9, 59 - bh, 5.5, bh, 2);
    ctx.fill();
  });

  // Wi-Fi em arcos limpos
  ctx.save();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  const wx = 602;
  const wy = 56;
  [15, 10].forEach((rArc) => {
    ctx.beginPath();
    ctx.arc(wx, wy, rArc, Math.PI * 1.24, Math.PI * 1.76);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.arc(wx, wy - 1.5, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.restore();

  // Bateria iOS completa
  ctx.strokeStyle = lightSurfaceUnderTop ? 'rgba(10,10,11,0.85)' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.4;
  rr(ctx, 628, 37, 42, 21, 5.5);
  ctx.stroke();
  rr(ctx, 632, 41, 31, 13, 2.5);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.fillRect(672, 43, 3.5, 9);

  // Navbar Flutuante Glass Pill fixa por cima do scroll
  rr(ctx, 24, 92, W - 48, 76, 38);
  ctx.fillStyle = lightSurfaceUnderTop
    ? 'rgba(255, 255, 255, 0.88)'
    : 'rgba(16, 18, 22, 0.72)';
  ctx.fill();
  ctx.strokeStyle = lightSurfaceUnderTop
    ? 'rgba(10, 10, 11, 0.10)'
    : 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = lightSurfaceUnderTop ? '#0A0A0B' : '#FFFFFF';
  ctx.font = `800 22px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(brand, 54, 131);

  ctx.font = `700 20px ${FONT}`;
  const btnW = Math.max(158, ctx.measureText(ctaLabel).width + 58);
  const btnX = W - 36 - btnW;
  rr(ctx, btnX, 104, btnW, 52, 26);
  ctx.fillStyle = ctaBg;
  ctx.fill();
  ctx.fillStyle = ctaFg;
  ctx.textAlign = 'center';
  ctx.fillText(`${ctaLabel} ›`, btnX + btnW / 2, 131);

  // Home indicator fixo iOS
  rr(ctx, W / 2 - 120, H - 28, 240, 8, 4);
  ctx.fillStyle = lightSurfaceUnderTop ? 'rgba(10,10,11,0.22)' : 'rgba(255,255,255,0.34)';
  ctx.fill();
}

function drawActionButton(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bg: string,
  border: string,
  fg: string,
  muted: string,
  title: string,
  sublabel: string,
  badgeBg: string,
  badgeFg: string,
  badgeChar: string
) {
  rr(ctx, x, y, w, h, 24);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  rr(ctx, x + 20, y + (h - 50) / 2, 50, 50, 15);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.fillStyle = badgeFg;
  ctx.font = `800 22px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeChar, x + 45, y + h / 2 + 1);

  ctx.textAlign = 'left';
  ctx.fillStyle = fg;
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(title, x + 88, y + h / 2 - 13);

  ctx.fillStyle = muted;
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(sublabel, x + 88, y + h / 2 + 16);

  ctx.fillStyle = muted;
  ctx.font = `700 24px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('↗', x + w - 26, y + h / 2);
}

function drawSocialAndFooter(
  ctx: CanvasRenderingContext2D,
  y: number,
  isDark: boolean,
  bgFill: string,
  borderStroke: string,
  fg: string,
  muted: string
) {
  const labels = ['IG', 'FB', 'TT', 'X'];
  const gap = 22;
  const d = 66;
  const startX = (W - (4 * d + 3 * gap)) / 2;
  labels.forEach((lbl, idx) => {
    const cx = startX + idx * (d + gap) + d / 2;
    ctx.beginPath();
    ctx.arc(cx, y + d / 2, d / 2, 0, Math.PI * 2);
    ctx.fillStyle = bgFill;
    ctx.fill();
    ctx.strokeStyle = borderStroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.font = `700 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, cx, y + d / 2 + 1);
  });

  ctx.fillStyle = muted;
  ctx.font = `600 18px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Feito com NEO · useneo.tech', W / 2, y + 118);

  if (isDark) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(48, y + 86, W - 96, 1);
  }
}

export interface LiveLinkHubController {
  texture: THREE.CanvasTexture;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Motor Retina 2x (720×1556) em GPU para os 3 iPhones do Card Customização:
 * - Cores OLED puras com fotos reais;
 * - Barra iOS completa (09:41, rede, Wi-Fi, bateria) e navbar pill flutuante FIXAS;
 * - Scroll suave por baixo da navbar + animações vivas (timer regressivo e carrosséis).
 */
export function createLiveLinkHubController(
  variant: LinkHubLiveVariant,
  phaseOffsetSec = 0
): LiveLinkHubController {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 1170;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(0.75, 0, 0, 0.75, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const imgs: Record<string, HTMLImageElement> = {};

  const loadImg = (key: string, url: string, useCors: boolean) => {
    const im = new Image();
    if (useCors) im.crossOrigin = 'anonymous';
    im.src = url;
    imgs[key] = im;
  };

  if (variant === 'brasa') {
    BRASA_URLS.forEach((u, i) => loadImg(`b${i}`, u, true));
  } else if (variant === 'guri') {
    loadImg('guri', '/assets/bento/linkhub-guri.png', false);
  } else {
    STUDIO_URLS.forEach((u, i) => loadImg(`s${i}`, u, true));
  }

  const renderBrasa = (t: number, scrollY: number) => {
    ctx.fillStyle = '#0E0C0B';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(0, -scrollY);

    // 1. Hero full-bleed com foto real de smash burger
    const heroCycle = Math.floor(t / 4.2) % 3;
    const heroTitles = [
      'Crosta perfeita na brasa.',
      '12 horas de defumação real.',
      'Combo Casal com fritas.'
    ];
    const heroPills = ['Smash Duplo Brasa', 'Costela Defumada', 'Combo Casal Sextou'];
    const heroImg = imgs[`b${heroCycle}`] || imgs.b0;
    drawCoverImage(ctx, heroImg, 0, 0, W, 680, 0, ['#2B1810', '#0E0C0B']);

    const hg = ctx.createLinearGradient(0, 260, 0, 685);
    hg.addColorStop(0, 'rgba(14,12,11,0)');
    hg.addColorStop(0.55, 'rgba(14,12,11,0.48)');
    hg.addColorStop(1, '#0E0C0B');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 260, W, 425);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 42px ${FONT}`;
    ctx.fillText(heroTitles[heroCycle], W / 2, 540);

    rr(ctx, W / 2 - 205, 574, 410, 50, 25);
    ctx.fillStyle = 'rgba(20, 17, 15, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#B5ABA2';
    ctx.font = `700 18px ${FONT}`;
    ctx.fillText(`NA TELA · ${heroPills[heroCycle]} ›`, W / 2, 600);

    // Barrinhas indicadoras do hero
    [0, 1, 2].forEach((idx) => {
      rr(ctx, 130 + idx * 160, 646, 140, 5, 3);
      ctx.fillStyle = idx === heroCycle ? '#F97316' : 'rgba(255,255,255,0.22)';
      ctx.fill();
    });

    // 2. Cupom Ticket Fiel (#431407 -> #C2410C -> #F97316)
    const cy = 690;
    rr(ctx, 26, cy, W - 52, 290, 28);
    const cg = ctx.createLinearGradient(26, cy, W - 26, cy + 200);
    cg.addColorStop(0, '#431407');
    cg.addColorStop(0.5, '#C2410C');
    cg.addColorStop(1, '#F97316');
    ctx.fillStyle = cg;
    ctx.fill();

    // Base escura do cupom
    rr(ctx, 26, cy + 196, W - 52, 94, 28);
    ctx.fillStyle = 'rgba(12, 6, 3, 0.65)';
    ctx.fill();

    // Recortes laterais de ticket
    [26, W - 26].forEach((nx) => {
      ctx.beginPath();
      ctx.arc(nx, cy + 196, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#0E0C0B';
      ctx.fill();
    });
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(46, cy + 196);
    ctx.lineTo(W - 46, cy + 196);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText('1º PEDIDO NO WHATSAPP', 54, cy + 40);
    ctx.textAlign = 'right';
    ctx.fillText('BRASA & MALTE', W - 54, cy + 40);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 58px ${FONT}`;
    ctx.fillText('15%', 54, cy + 104);
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText('OFF', 168, cy + 114);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText('Válido para pedidos acima de R$ 55', 54, cy + 158);

    rr(ctx, W - 260, cy + 72, 206, 76, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.fillStyle = '#0A0A0B';
    ctx.font = `800 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('BRASA15 →', W - 157, cy + 111);

    ['Entrega própria', 'Retirada sem fila', '+5% OFF no Pix'].forEach((perk, i) => {
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(perk, 134 + i * 224, cy + 245);
    });

    // 3. Carrossel de ofertas deslizando AO VIVO para o lado
    const oy = 1018;
    rr(ctx, 26, oy, W - 52, 470, 28);
    ctx.fillStyle = '#151210';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FAF8F5';
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText('Ofertas na chapa hoje:', 54, oy + 48);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#B5ABA2';
    ctx.font = `500 18px ${FONT}`;
    ctx.fillText('Arraste →', W - 54, oy + 48);

    const offers = [
      { img: imgs.b0, badge: '-15%', title: 'Smash Duplo Angus 180g', sub: '47 pedidos hoje.' },
      { img: imgs.b2 || imgs.b1, badge: 'R$ 42', title: 'Cheddar Trufado & Bacon', sub: '32 pedidos hoje.' },
      { img: imgs.b3 || imgs.b0, badge: 'R$ 84', title: 'Combo Casal Completo', sub: '19 combos hoje.' },
      { img: imgs.b4 || imgs.b1, badge: 'R$ 22', title: 'Shake Ovomaltine 400ml', sub: '25 pedidos hoje.' }
    ];
    const cardW = 280;
    const cardGap = 20;
    const trackW = offers.length * (cardW + cardGap);
    const slideShift = (t * 42) % trackW;

    ctx.save();
    rr(ctx, 38, oy + 76, W - 76, 376, 18);
    ctx.clip();

    [...offers, ...offers].forEach((of, idx) => {
      const cx = 44 + idx * (cardW + cardGap) - slideShift;
      if (cx + cardW < 20 || cx > W - 20) return;

      rr(ctx, cx, oy + 82, cardW, 356, 22);
      ctx.fillStyle = '#1E1917';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      drawCoverImage(ctx, of.img, cx + 10, oy + 92, cardW - 20, 210, 16, ['#3A2318', '#141110']);

      rr(ctx, cx + cardW - 108, oy + 266, 86, 32, 16);
      ctx.fillStyle = '#09090B';
      ctx.fill();
      ctx.fillStyle = '#F97316';
      ctx.font = `800 17px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(of.badge, cx + cardW - 65, oy + 283);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FAF8F5';
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(of.title, cx + 16, oy + 340);
      ctx.fillStyle = '#B5ABA2';
      ctx.font = `500 17px ${FONT}`;
      ctx.fillText(of.sub, cx + 16, oy + 372);
    });
    ctx.restore();

    // 4. Botões de conversão + Sociais + Footer
    drawActionButton(
      ctx, 26, 1524, W - 52, 108,
      '#F97316', '', '#0B0908', 'rgba(11,9,8,0.72)',
      'Fazer pedido', 'Cardápio digital · Entrega própria',
      'rgba(11,9,8,0.14)', '#0B0908', '☰'
    );
    drawActionButton(
      ctx, 26, 1650, W - 52, 108,
      '#191513', 'rgba(255,255,255,0.10)', '#FAF8F5', '#B5ABA2',
      'Falar no WhatsApp', 'Dúvidas, encomendas ou eventos',
      'rgba(249,115,22,0.16)', '#F97316', '✆'
    );
    drawActionButton(
      ctx, 26, 1776, W - 52, 108,
      '#191513', 'rgba(255,255,255,0.10)', '#FAF8F5', '#B5ABA2',
      'Como chegar — Moinhos', 'Rua Padre Chagas, 310 · POA',
      'rgba(249,115,22,0.16)', '#F97316', '⌖'
    );
    drawSocialAndFooter(ctx, 1924, true, '#191513', 'rgba(255,255,255,0.12)', '#FAF8F5', '#B5ABA2');

    ctx.restore();

    // Barra iOS + Navbar flutuante FIXAS no topo
    drawIosStatusAndNavbar(ctx, {
      lightSurfaceUnderTop: false,
      brand: 'BRASA & MALTE',
      ctaLabel: 'Pedir Agora',
      ctaBg: '#FFFFFF',
      ctaFg: '#0A0A0B'
    });
  };

  const renderGuri = (t: number, scrollY: number) => {
    ctx.fillStyle = '#F4F7FB';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(0, -scrollY);

    const guriSheet = imgs.guri;

    // 1. Hero com foto real do caminhão da Guri extraída da captura
    drawCoverImage(ctx, guriSheet, 0, 0, W, 590, 0, ['#0E3A75', '#071426'], [0, 88, 460, 325]);
    const hg = ctx.createLinearGradient(0, 230, 0, 595);
    hg.addColorStop(0, 'rgba(10, 29, 55, 0)');
    hg.addColorStop(0.55, 'rgba(10, 29, 55, 0.56)');
    hg.addColorStop(1, '#0A1D37');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 230, W, 365);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 38px ${FONT}`;
    ctx.fillText('Fossa, esgoto, ralos e', W / 2, 444);
    ctx.fillText('caixa de gordura.', W / 2, 490);

    rr(ctx, W / 2 - 260, 518, 520, 48, 24);
    ctx.fillStyle = 'rgba(15, 39, 68, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('ATENDIMENTO RS · Vale do Sinos • Serra ›', W / 2, 543);

    // 2. Card Black Friday Guri com timer contando AO VIVO
    const by = 616;
    rr(ctx, 26, by, W - 52, 404, 30);
    const bgBlack = ctx.createRadialGradient(W / 2, by + 180, 40, W / 2, by + 200, 420);
    bgBlack.addColorStop(0, '#1D1808');
    bgBlack.addColorStop(0.65, '#0F0F12');
    bgBlack.addColorStop(1, '#09090B');
    ctx.fillStyle = bgBlack;
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    rr(ctx, 56, by + 28, 232, 36, 18);
    ctx.fillStyle = '#FACC15';
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.font = `800 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('● BLACK FRIDAY GURI', 172, by + 47);

    rr(ctx, W - 244, by + 28, 188, 36, 18);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.fillText('OFERTA LIMITADA', W - 150, by + 47);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 36px ${FONT}`;
    ctx.fillText('Começo da Black Friday', W / 2, by + 108);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `400 18px ${FONT}`;
    ctx.fillText('Condições exclusivas em desentupimento,', W / 2, by + 144);
    ctx.fillText('hidrojateamento e fossa.', W / 2, by + 168);

    // 4 caixas de contagem regressiva animadas ao vivo
    const totalRemaining = Math.max(0, 109698 - Math.floor(t));
    const days = String(Math.floor(totalRemaining / 86400)).padStart(2, '0');
    const hrs = String(Math.floor((totalRemaining % 86400) / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalRemaining % 3600) / 60)).padStart(2, '0');
    const secs = String(totalRemaining % 60).padStart(2, '0');
    const units = [
      { v: days, l: 'DIAS', hot: false },
      { v: hrs, l: 'HORAS', hot: false },
      { v: mins, l: 'MIN', hot: false },
      { v: secs, l: 'SEG', hot: true }
    ];
    units.forEach((u, i) => {
      const ux = 56 + i * 155;
      rr(ctx, ux, by + 198, 140, 106, 20);
      ctx.fillStyle = u.hot ? 'rgba(250, 204, 21, 0.08)' : '#14151A';
      ctx.fill();
      ctx.strokeStyle = u.hot ? '#FACC15' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = u.hot ? 2.2 : 1.4;
      ctx.stroke();

      ctx.fillStyle = u.hot ? '#FACC15' : '#FFFFFF';
      ctx.font = `800 42px ${FONT}`;
      ctx.fillText(u.v, ux + 70, by + 244);
      ctx.fillStyle = u.hot ? '#FDE047' : '#94A3B8';
      ctx.font = `700 14px ${FONT}`;
      ctx.fillText(u.l, ux + 70, by + 284);
    });

    rr(ctx, 56, by + 322, W - 112, 58, 18);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText('🔔  LEMBRETE ATIVADO', W / 2, by + 352);

    // 3. Carrossel 3-cards em loop com transição suave de slide + escala e anel circular
    const sy = 1052;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText('NOSSOS PRINCIPAIS SERVIÇOS', 34, sy + 20);

    const cycleLen = 3.2;
    const rawStep = t / cycleLen;
    const activeService = Math.floor(rawStep) % 3;
    const ringProgress = rawStep % 1;
    const transStart = 1 - 0.55 / cycleLen;
    const rawTrans = ringProgress > transStart ? (ringProgress - transStart) / (1 - transStart) : 0;
    const slideEase = rawTrans * rawTrans * (3 - 2 * rawTrans);

    const services = [
      { title: 'Desentupimento', sub: 'Esgoto, pias e ralos', tag: 'Plantão 24h', crop: [82, 1008, 294, 210] as [number, number, number, number] },
      { title: 'Hidrojateamento', sub: 'Alta pressão industrial', tag: 'Frota própria', crop: [82, 876, 294, 130] as [number, number, number, number] },
      { title: 'Limpa Fossa', sub: 'Caminhão vácuo 24h', tag: 'Vale do Sinos', crop: [0, 88, 460, 325] as [number, number, number, number] }
    ];

    const centerCardW = 480;
    const centerCardH = 380;
    const cardStepX = 240;

    const drawCarouselCard = (svcIdx: number, relSlot: number) => {
      const svc = services[((svcIdx % 3) + 3) % 3];
      const absSlot = Math.abs(relSlot);
      const scale = Math.max(0.84, 1 - absSlot * 0.14);
      const cw = centerCardW * scale;
      const ch = centerCardH * scale;
      const cx = W / 2 + relSlot * cardStepX - cw / 2;
      const cyCard = sy + 44 + (centerCardH - ch) / 2;
      const alpha = Math.max(0.45, 1 - absSlot * 0.42);

      ctx.save();
      ctx.globalAlpha = alpha;
      drawCoverImage(ctx, guriSheet, cx, cyCard, cw, ch, 26, ['#1E3A5F', '#0B1626'], svc.crop);

      const sg = ctx.createLinearGradient(cx, cyCard + ch * 0.35, cx, cyCard + ch);
      sg.addColorStop(0, 'rgba(9,16,28,0)');
      sg.addColorStop(1, 'rgba(9,16,28,0.88)');
      ctx.fillStyle = sg;
      rr(ctx, cx, cyCard, cw, ch, 26);
      ctx.fill();

      if (absSlot < 0.72) {
        rr(ctx, cx + 24 * scale, cyCard + 24 * scale, 144 * scale, 34 * scale, 17 * scale);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(15 * scale)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(svc.tag, cx + 96 * scale, cyCard + 42 * scale);

        const arcX = cx + cw - 42 * scale;
        const arcY = cyCard + 44 * scale;
        ctx.beginPath();
        ctx.arc(arcX, arcY, 20 * scale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(9, 14, 24, 0.56)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(arcX, arcY, 20 * scale, -Math.PI / 2, -Math.PI / 2 + ringProgress * Math.PI * 2);
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `500 ${Math.round(18 * scale)}px ${FONT}`;
        ctx.fillText(svc.sub, cx + 28 * scale, cyCard + ch - 134 * scale);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(31 * scale)}px ${FONT}`;
        ctx.fillText(svc.title, cx + 28 * scale, cyCard + ch - 94 * scale);

        rr(ctx, cx + 28 * scale, cyCard + ch - 68 * scale, cw - 56 * scale, 48 * scale, 24 * scale);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(17 * scale)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('Solicitar orçamento  ›', cx + cw / 2, cyCard + ch - 44 * scale);
      }
      ctx.restore();
    };

    const slots = [
      { idx: activeService + 2, rel: -1 - slideEase },
      { idx: activeService + 1, rel: 1 - slideEase },
      { idx: activeService, rel: -slideEase }
    ];
    if (slideEase > 0.5) {
      slots.push({ idx: activeService + 2, rel: 2 - slideEase });
    }
    slots.sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel));
    slots.forEach((s) => drawCarouselCard(s.idx, s.rel));

    // Pontinhos indicadores do carrossel Guri
    const dotNext = slideEase > 0.5 ? (activeService + 1) % 3 : activeService;
    [0, 1, 2].forEach((dIdx) => {
      const activeDot = dIdx === dotNext;
      rr(ctx, W / 2 - 44 + dIdx * 32, sy + 440, activeDot ? 26 : 10, 8, 4);
      ctx.fillStyle = activeDot ? '#2563EB' : '#CBD5E1';
      ctx.fill();
    });

    // 4. Botões de conversão + Footer
    drawActionButton(
      ctx, 26, 1528, W - 52, 106,
      '#4A80C4', '', '#FFFFFF', 'rgba(255,255,255,0.82)',
      'Solicitar orçamento WhatsApp', '(51) 99132-5265 · Resposta rápida',
      'rgba(255,255,255,0.18)', '#FFFFFF', '✆'
    );
    drawActionButton(
      ctx, 26, 1650, W - 52, 106,
      '#FFFFFF', 'rgba(15,39,68,0.10)', '#0F2744', '#64748B',
      'Ligar para a Central', '(51) 99132-5265 · Vale do Sinos',
      '#EFF6FF', '#2563EB', '☏'
    );
    drawActionButton(
      ctx, 26, 1772, W - 52, 106,
      '#FFFFFF', 'rgba(15,39,68,0.10)', '#0F2744', '#64748B',
      'Site Oficial — Ambiental', 'desentupidoraguri.com.br',
      '#EFF6FF', '#2563EB', '🌐'
    );
    drawSocialAndFooter(ctx, 1916, false, '#FFFFFF', 'rgba(15,39,68,0.12)', '#0F2744', '#64748B');

    ctx.restore();

    drawIosStatusAndNavbar(ctx, {
      lightSurfaceUnderTop: scrollY > 560,
      brand: 'DESENTUPIDORA GURI',
      ctaLabel: 'Orçamento',
      ctaBg: '#2E7D32',
      ctaFg: '#FFFFFF'
    });
  };

  const renderStudio = (t: number, scrollY: number) => {
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(0, -scrollY);

    // 1. Hero clínica/spa
    drawCoverImage(ctx, imgs.s0, 0, 0, W, 640, 0, ['#27272A', '#18181B']);
    const hg = ctx.createLinearGradient(0, 260, 0, 645);
    hg.addColorStop(0, 'rgba(24,24,27,0)');
    hg.addColorStop(0.55, 'rgba(17,17,19,0.52)');
    hg.addColorStop(1, '#111113');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 260, W, 385);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText('Realce sua beleza natural.', W / 2, 512);

    rr(ctx, W / 2 - 205, 550, 410, 48, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#F4F4F5';
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText('PROTOCOLO · Bioestimulador ›', W / 2, 575);

    // 2. Cupom contraste carbono + NEO Volt (#0A0A0B + #D4FF00)
    const cy = 678;
    rr(ctx, 26, cy, W - 52, 276, 28);
    ctx.fillStyle = '#0A0A0B';
    ctx.fill();

    rr(ctx, 26, cy + 190, W - 52, 86, 28);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,11,0.10)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#A1A1AA';
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText('PRIMEIRA VISITA · AGENDA ABERTA', 54, cy + 38);

    ctx.fillStyle = '#D4FF00';
    ctx.font = `800 54px ${FONT}`;
    ctx.fillText('10% OFF', 54, cy + 104);
    ctx.fillStyle = '#E4E4E7';
    ctx.font = `500 19px ${FONT}`;
    ctx.fillText('Válido em limpeza de pele e peelings', 54, cy + 150);

    rr(ctx, W - 262, cy + 72, 208, 72, 18);
    ctx.fillStyle = '#D4FF00';
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.font = `800 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('LUMINA10 →', W - 158, cy + 109);

    ['Avaliação inclusa', 'Atendimento VIP', 'Parcelamento 6x'].forEach((perk, i) => {
      ctx.fillStyle = '#3F3F46';
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(perk, 134 + i * 224, cy + 234);
    });

    // 3. Carrossel de tratamentos deslizando AO VIVO
    const ty = 990;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0A0A0B';
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText('Tratamentos em destaque', 34, ty + 28);

    const treatments = [
      { img: imgs.s0, badge: 'Favorito', title: 'Skinbooster Glow', sub: 'Hidratação profunda' },
      { img: imgs.s1 || imgs.s0, badge: 'Novo', title: 'Limpeza Detox', sub: 'Renovação celular' },
      { img: imgs.s2 || imgs.s0, badge: 'Top 1', title: 'Bioestimulador', sub: 'Colágeno natural' }
    ];
    const cardW = 280;
    const cardGap = 20;
    const trackW = treatments.length * (cardW + cardGap);
    const slideShift = (t * 36) % trackW;

    ctx.save();
    rr(ctx, 26, ty + 56, W - 52, 360, 22);
    ctx.clip();
    [...treatments, ...treatments].forEach((tr, idx) => {
      const cx = 30 + idx * (cardW + cardGap) - slideShift;
      if (cx + cardW < 10 || cx > W - 10) return;

      rr(ctx, cx, ty + 62, cardW, 344, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,10,11,0.09)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawCoverImage(ctx, tr.img, cx + 10, ty + 72, cardW - 20, 198, 16, ['#E4E4E7', '#D4D4D8']);

      rr(ctx, cx + 22, ty + 84, 96, 30, 15);
      ctx.fillStyle = '#0A0A0B';
      ctx.fill();
      ctx.fillStyle = '#D4FF00';
      ctx.font = `800 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(tr.badge, cx + 70, ty + 100);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0A0A0B';
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(tr.title, cx + 16, ty + 310);
      ctx.fillStyle = '#52525B';
      ctx.font = `500 17px ${FONT}`;
      ctx.fillText(tr.sub, cx + 16, ty + 344);
    });
    ctx.restore();

    // 4. Botões claros + NEO Volt + Footer
    drawActionButton(
      ctx, 26, 1444, W - 52, 108,
      '#D4FF00', 'rgba(10,10,11,0.08)', '#09090B', 'rgba(9,9,11,0.72)',
      'Agendar Avaliação', 'Horários flexíveis via WhatsApp',
      '#09090B', '#D4FF00', '📅'
    );
    drawActionButton(
      ctx, 26, 1570, W - 52, 108,
      '#FFFFFF', 'rgba(10,10,11,0.10)', '#0A0A0B', '#52525B',
      'Falar com a Clínica', 'Tire suas dúvidas na hora',
      '#F4F4F5', '#0A0A0B', '✆'
    );
    drawActionButton(
      ctx, 26, 1696, W - 52, 108,
      '#FFFFFF', 'rgba(10,10,11,0.10)', '#0A0A0B', '#52525B',
      'Ver Protocolos & Antes/Depois', 'Resultados reais em estética',
      '#F4F4F5', '#0A0A0B', '✦'
    );
    drawSocialAndFooter(ctx, 1844, false, '#FFFFFF', 'rgba(10,10,11,0.12)', '#0A0A0B', '#52525B');

    ctx.restore();

    drawIosStatusAndNavbar(ctx, {
      lightSurfaceUnderTop: scrollY > 560,
      brand: 'STUDIO LUMINA',
      ctaLabel: 'Agendar',
      ctaBg: '#D4FF00',
      ctaFg: '#09090B'
    });
  };

  const maxScroll = variant === 'guri' ? 560 : variant === 'brasa' ? 520 : 440;

  const drawFrame = (elapsedSec: number) => {
    const t = elapsedSec + phaseOffsetSec;
    const p = getSmoothPingPongScroll(elapsedSec, phaseOffsetSec / 22, 22);
    const scrollY = maxScroll * p;

    if (variant === 'brasa') renderBrasa(t, scrollY);
    else if (variant === 'guri') renderGuri(t, scrollY);
    else renderStudio(t, scrollY);

    texture.needsUpdate = true;
  };

  // Frame inicial imediato para primeira pintura sem atraso
  drawFrame(0);

  return {
    texture,
    update: (elapsedSec: number) => {
      drawFrame(elapsedSec);
    },
    dispose: () => {
      texture.dispose();
    }
  };
}
