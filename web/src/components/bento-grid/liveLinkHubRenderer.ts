import * as THREE from 'three';
import { getSmoothPingPongScroll } from './bentoTextures';

export type LinkHubLiveVariant = 'brasa' | 'guri' | 'studio';

const FONT = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const W = 720;
const H = 1556;
const S = 0.6;
const CW = 432;
const CH = 936;
const STATIC_H = 2140;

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

function createOffscreen(logicalW: number, logicalH: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(logicalW * S);
  canvas.height = Math.ceil(logicalH * S);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  return { canvas, ctx };
}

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

  ctx.fillStyle = fg;
  ctx.font = `700 24px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 50, 48);

  ctx.fillStyle = fg;
  [10, 15, 20, 25].forEach((bh, i) => {
    rr(ctx, 548 + i * 9, 59 - bh, 5.5, bh, 2);
    ctx.fill();
  });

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

  ctx.strokeStyle = lightSurfaceUnderTop ? 'rgba(10,10,11,0.85)' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.4;
  rr(ctx, 628, 37, 42, 21, 5.5);
  ctx.stroke();
  rr(ctx, 632, 41, 31, 13, 2.5);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.fillRect(672, 43, 3.5, 9);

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
 * Motor True 60 FPS (432×936) com pré-bake em canvases offscreen:
 * - Camadas estáticas, faixas horizontais de carrossel, overlays iOS e cards pré-assados em memória;
 * - Em tempo real faz apenas 3 a 5 blits `drawImage` (< 0.2ms/celular) para 60 FPS reais nos 3 iPhones.
 */
export function createLiveLinkHubController(
  variant: LinkHubLiveVariant,
  phaseOffsetSec = 0
): LiveLinkHubController {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(S, 0, 0, S, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const imgs: Record<string, HTMLImageElement> = {};
  let assetsDirty = true;
  let bakedHeroCycle = -1;

  const loadImg = (key: string, url: string, useCors: boolean) => {
    const im = new Image();
    if (useCors) im.crossOrigin = 'anonymous';
    im.onload = () => {
      assetsDirty = true;
    };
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

  // Overlays iOS + Navbar pré-assados 1 única vez por variante
  const overlayOpts =
    variant === 'brasa'
      ? { brand: 'BRASA & MALTE', ctaLabel: 'Pedir Agora', ctaBg: '#FFFFFF', ctaFg: '#0A0A0B' }
      : variant === 'guri'
      ? { brand: 'DESENTUPIDORA GURI', ctaLabel: 'Orçamento', ctaBg: '#2E7D32', ctaFg: '#FFFFFF' }
      : { brand: 'STUDIO LUMINA', ctaLabel: 'Agendar', ctaBg: '#D4FF00', ctaFg: '#09090B' };

  const overlayDark = createOffscreen(W, H);
  drawIosStatusAndNavbar(overlayDark.ctx, { ...overlayOpts, lightSurfaceUnderTop: false });

  const overlayLight = createOffscreen(W, H);
  drawIosStatusAndNavbar(overlayLight.ctx, { ...overlayOpts, lightSurfaceUnderTop: true });

  // Offscreens da página estática + faixas/cards deslizantes
  const staticBody = createOffscreen(W, STATIC_H);

  // --- BRASA & MALTE ---
  const BRASA_CARD_W = 280;
  const BRASA_CARD_GAP = 20;
  const BRASA_TRACK_W = 4 * (BRASA_CARD_W + BRASA_CARD_GAP);
  const brasaStrip = variant === 'brasa' ? createOffscreen(BRASA_TRACK_W * 2 + 24, 368) : null;

  const bakeBrasaAssets = (heroCycle: number) => {
    const sc = staticBody.ctx;
    sc.fillStyle = '#0E0C0B';
    sc.fillRect(0, 0, W, STATIC_H);

    const heroTitles = [
      'Crosta perfeita na brasa.',
      '12 horas de defumação real.',
      'Combo Casal com fritas.'
    ];
    const heroPills = ['Smash Duplo Brasa', 'Costela Defumada', 'Combo Casal Sextou'];
    const heroImg = imgs[`b${heroCycle}`] || imgs.b0;
    drawCoverImage(sc, heroImg, 0, 0, W, 680, 0, ['#2B1810', '#0E0C0B']);

    const hg = sc.createLinearGradient(0, 260, 0, 685);
    hg.addColorStop(0, 'rgba(14,12,11,0)');
    hg.addColorStop(0.55, 'rgba(14,12,11,0.48)');
    hg.addColorStop(1, '#0E0C0B');
    sc.fillStyle = hg;
    sc.fillRect(0, 260, W, 425);

    sc.textAlign = 'center';
    sc.fillStyle = '#FFFFFF';
    sc.font = `800 42px ${FONT}`;
    sc.fillText(heroTitles[heroCycle], W / 2, 540);

    rr(sc, W / 2 - 205, 574, 410, 50, 25);
    sc.fillStyle = 'rgba(20, 17, 15, 0.78)';
    sc.fill();
    sc.strokeStyle = 'rgba(255,255,255,0.20)';
    sc.lineWidth = 1.5;
    sc.stroke();
    sc.fillStyle = '#B5ABA2';
    sc.font = `700 18px ${FONT}`;
    sc.textBaseline = 'middle';
    sc.fillText(`NA TELA · ${heroPills[heroCycle]} ›`, W / 2, 600);

    [0, 1, 2].forEach((idx) => {
      rr(sc, 130 + idx * 160, 646, 140, 5, 3);
      sc.fillStyle = idx === heroCycle ? '#F97316' : 'rgba(255,255,255,0.22)';
      sc.fill();
    });

    // Cupom Brasa
    const cy = 690;
    rr(sc, 26, cy, W - 52, 290, 28);
    const cg = sc.createLinearGradient(26, cy, W - 26, cy + 200);
    cg.addColorStop(0, '#431407');
    cg.addColorStop(0.5, '#C2410C');
    cg.addColorStop(1, '#F97316');
    sc.fillStyle = cg;
    sc.fill();

    rr(sc, 26, cy + 196, W - 52, 94, 28);
    sc.fillStyle = 'rgba(12, 6, 3, 0.65)';
    sc.fill();

    [26, W - 26].forEach((nx) => {
      sc.beginPath();
      sc.arc(nx, cy + 196, 15, 0, Math.PI * 2);
      sc.fillStyle = '#0E0C0B';
      sc.fill();
    });
    sc.save();
    sc.setLineDash([7, 7]);
    sc.strokeStyle = 'rgba(255,255,255,0.28)';
    sc.lineWidth = 2;
    sc.beginPath();
    sc.moveTo(46, cy + 196);
    sc.lineTo(W - 46, cy + 196);
    sc.stroke();
    sc.restore();

    sc.textAlign = 'left';
    sc.fillStyle = 'rgba(255,255,255,0.85)';
    sc.font = `700 17px ${FONT}`;
    sc.fillText('1º PEDIDO NO WHATSAPP', 54, cy + 40);
    sc.textAlign = 'right';
    sc.fillText('BRASA & MALTE', W - 54, cy + 40);

    sc.textAlign = 'left';
    sc.fillStyle = '#FFFFFF';
    sc.font = `800 58px ${FONT}`;
    sc.fillText('15%', 54, cy + 104);
    sc.font = `800 26px ${FONT}`;
    sc.fillText('OFF', 168, cy + 114);
    sc.fillStyle = 'rgba(255,255,255,0.85)';
    sc.font = `500 20px ${FONT}`;
    sc.fillText('Válido para pedidos acima de R$ 55', 54, cy + 158);

    rr(sc, W - 260, cy + 72, 206, 76, 18);
    sc.fillStyle = '#FFFFFF';
    sc.fill();
    sc.fillStyle = '#0A0A0B';
    sc.font = `800 24px ${FONT}`;
    sc.textAlign = 'center';
    sc.fillText('BRASA15 →', W - 157, cy + 111);

    ['Entrega própria', 'Retirada sem fila', '+5% OFF no Pix'].forEach((perk, i) => {
      sc.fillStyle = 'rgba(255,255,255,0.86)';
      sc.font = `700 16px ${FONT}`;
      sc.fillText(perk, 134 + i * 224, cy + 245);
    });

    // Moldura fixa do carrossel
    const oy = 1018;
    rr(sc, 26, oy, W - 52, 470, 28);
    sc.fillStyle = '#151210';
    sc.fill();
    sc.strokeStyle = 'rgba(255,255,255,0.08)';
    sc.lineWidth = 1.5;
    sc.stroke();

    sc.textAlign = 'left';
    sc.fillStyle = '#FAF8F5';
    sc.font = `700 24px ${FONT}`;
    sc.fillText('Ofertas na chapa hoje:', 54, oy + 48);
    sc.textAlign = 'right';
    sc.fillStyle = '#B5ABA2';
    sc.font = `500 18px ${FONT}`;
    sc.fillText('Arraste →', W - 54, oy + 48);

    drawActionButton(
      sc, 26, 1524, W - 52, 108,
      '#F97316', '', '#0B0908', 'rgba(11,9,8,0.72)',
      'Fazer pedido', 'Cardápio digital · Entrega própria',
      'rgba(11,9,8,0.14)', '#0B0908', '☰'
    );
    drawActionButton(
      sc, 26, 1650, W - 52, 108,
      '#191513', 'rgba(255,255,255,0.10)', '#FAF8F5', '#B5ABA2',
      'Falar no WhatsApp', 'Dúvidas, encomendas ou eventos',
      'rgba(249,115,22,0.16)', '#F97316', '✆'
    );
    drawActionButton(
      sc, 26, 1776, W - 52, 108,
      '#191513', 'rgba(255,255,255,0.10)', '#FAF8F5', '#B5ABA2',
      'Como chegar — Moinhos', 'Rua Padre Chagas, 310 · POA',
      'rgba(249,115,22,0.16)', '#F97316', '⌖'
    );
    drawSocialAndFooter(sc, 1924, true, '#191513', 'rgba(255,255,255,0.12)', '#FAF8F5', '#B5ABA2');

    if (brasaStrip && assetsDirty) {
      const bc = brasaStrip.ctx;
      bc.clearRect(0, 0, BRASA_TRACK_W * 2 + 24, 368);
      const offers = [
        { img: imgs.b0, badge: '-15%', title: 'Smash Duplo Angus 180g', sub: '47 pedidos hoje.' },
        { img: imgs.b2 || imgs.b1, badge: 'R$ 42', title: 'Cheddar Trufado & Bacon', sub: '32 pedidos hoje.' },
        { img: imgs.b3 || imgs.b0, badge: 'R$ 84', title: 'Combo Casal Completo', sub: '19 combos hoje.' },
        { img: imgs.b4 || imgs.b1, badge: 'R$ 22', title: 'Shake Ovomaltine 400ml', sub: '25 pedidos hoje.' }
      ];
      [...offers, ...offers].forEach((of, idx) => {
        const cx = idx * (BRASA_CARD_W + BRASA_CARD_GAP);
        rr(bc, cx, 4, BRASA_CARD_W, 356, 22);
        bc.fillStyle = '#1E1917';
        bc.fill();
        bc.strokeStyle = 'rgba(255,255,255,0.10)';
        bc.lineWidth = 1.4;
        bc.stroke();

        drawCoverImage(bc, of.img, cx + 10, 14, BRASA_CARD_W - 20, 210, 16, ['#3A2318', '#141110']);

        rr(bc, cx + BRASA_CARD_W - 108, 188, 86, 32, 16);
        bc.fillStyle = '#09090B';
        bc.fill();
        bc.fillStyle = '#F97316';
        bc.font = `800 17px ${FONT}`;
        bc.textAlign = 'center';
        bc.textBaseline = 'middle';
        bc.fillText(of.badge, cx + BRASA_CARD_W - 65, 205);

        bc.textAlign = 'left';
        bc.fillStyle = '#FAF8F5';
        bc.font = `700 20px ${FONT}`;
        bc.fillText(of.title, cx + 16, 262);
        bc.fillStyle = '#B5ABA2';
        bc.font = `500 17px ${FONT}`;
        bc.fillText(of.sub, cx + 16, 294);
      });
    }
  };

  // --- DESENTUPIDORA GURI ---
  const GURI_CARD_W = 480;
  const GURI_CARD_H = 380;
  const guriServices = [
    { title: 'Desentupimento', sub: 'Esgoto, pias e ralos', tag: 'Plantão 24h', crop: [82, 1008, 294, 210] as [number, number, number, number] },
    { title: 'Hidrojateamento', sub: 'Alta pressão industrial', tag: 'Frota própria', crop: [82, 876, 294, 130] as [number, number, number, number] },
    { title: 'Limpa Fossa', sub: 'Caminhão vácuo 24h', tag: 'Vale do Sinos', crop: [0, 88, 460, 325] as [number, number, number, number] }
  ];
  const guriServiceCards =
    variant === 'guri'
      ? guriServices.map(() => ({
          bgOnly: createOffscreen(GURI_CARD_W, GURI_CARD_H),
          full: createOffscreen(GURI_CARD_W, GURI_CARD_H)
        }))
      : [];

  const bakeGuriAssets = () => {
    const sc = staticBody.ctx;
    sc.fillStyle = '#F4F7FB';
    sc.fillRect(0, 0, W, STATIC_H);

    const guriSheet = imgs.guri;
    drawCoverImage(sc, guriSheet, 0, 0, W, 590, 0, ['#0E3A75', '#071426'], [0, 88, 460, 325]);
    const hg = sc.createLinearGradient(0, 230, 0, 595);
    hg.addColorStop(0, 'rgba(10, 29, 55, 0)');
    hg.addColorStop(0.55, 'rgba(10, 29, 55, 0.56)');
    hg.addColorStop(1, '#0A1D37');
    sc.fillStyle = hg;
    sc.fillRect(0, 230, W, 365);

    sc.textAlign = 'center';
    sc.textBaseline = 'middle';
    sc.fillStyle = '#FFFFFF';
    sc.font = `800 38px ${FONT}`;
    sc.fillText('Fossa, esgoto, ralos e', W / 2, 444);
    sc.fillText('caixa de gordura.', W / 2, 490);

    rr(sc, W / 2 - 260, 518, 520, 48, 24);
    sc.fillStyle = 'rgba(15, 39, 68, 0.85)';
    sc.fill();
    sc.strokeStyle = 'rgba(255,255,255,0.22)';
    sc.lineWidth = 1.4;
    sc.stroke();
    sc.fillStyle = '#E2E8F0';
    sc.font = `600 17px ${FONT}`;
    sc.fillText('ATENDIMENTO RS · Vale do Sinos • Serra ›', W / 2, 543);

    // Moldura Black Friday Guri (caixas dos números já pré-assadas!)
    const by = 616;
    rr(sc, 26, by, W - 52, 404, 30);
    const bgBlack = sc.createRadialGradient(W / 2, by + 180, 40, W / 2, by + 200, 420);
    bgBlack.addColorStop(0, '#1D1808');
    bgBlack.addColorStop(0.65, '#0F0F12');
    bgBlack.addColorStop(1, '#09090B');
    sc.fillStyle = bgBlack;
    sc.fill();
    sc.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    sc.lineWidth = 2.2;
    sc.stroke();

    rr(sc, 56, by + 28, 232, 36, 18);
    sc.fillStyle = '#FACC15';
    sc.fill();
    sc.fillStyle = '#09090B';
    sc.font = `800 15px ${FONT}`;
    sc.fillText('● BLACK FRIDAY GURI', 172, by + 47);

    rr(sc, W - 244, by + 28, 188, 36, 18);
    sc.fillStyle = 'rgba(250, 204, 21, 0.14)';
    sc.fill();
    sc.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    sc.lineWidth = 1.4;
    sc.stroke();
    sc.fillStyle = '#FACC15';
    sc.fillText('OFERTA LIMITADA', W - 150, by + 47);

    sc.fillStyle = '#FFFFFF';
    sc.font = `800 36px ${FONT}`;
    sc.fillText('Começo da Black Friday', W / 2, by + 108);
    sc.fillStyle = '#CBD5E1';
    sc.font = `400 18px ${FONT}`;
    sc.fillText('Condições exclusivas em desentupimento,', W / 2, by + 144);
    sc.fillText('hidrojateamento e fossa.', W / 2, by + 168);

    const boxLabels = ['DIAS', 'HORAS', 'MIN', 'SEG'];
    boxLabels.forEach((lbl, i) => {
      const hot = i === 3;
      const ux = 56 + i * 155;
      rr(sc, ux, by + 198, 140, 106, 20);
      sc.fillStyle = hot ? 'rgba(250, 204, 21, 0.08)' : '#14151A';
      sc.fill();
      sc.strokeStyle = hot ? '#FACC15' : 'rgba(255,255,255,0.16)';
      sc.lineWidth = hot ? 2.2 : 1.4;
      sc.stroke();
      sc.fillStyle = hot ? '#FDE047' : '#94A3B8';
      sc.font = `700 14px ${FONT}`;
      sc.fillText(lbl, ux + 70, by + 284);
    });

    rr(sc, 56, by + 322, W - 112, 58, 18);
    sc.fillStyle = 'rgba(250, 204, 21, 0.14)';
    sc.fill();
    sc.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    sc.lineWidth = 1.6;
    sc.stroke();
    sc.fillStyle = '#FDE047';
    sc.font = `800 19px ${FONT}`;
    sc.fillText('🔔  LEMBRETE ATIVADO', W / 2, by + 352);

    const sy = 1052;
    sc.textAlign = 'left';
    sc.fillStyle = '#475569';
    sc.font = `800 20px ${FONT}`;
    sc.fillText('NOSSOS PRINCIPAIS SERVIÇOS', 34, sy + 20);

    drawActionButton(
      sc, 26, 1528, W - 52, 106,
      '#4A80C4', '', '#FFFFFF', 'rgba(255,255,255,0.82)',
      'Solicitar orçamento WhatsApp', '(51) 99132-5265 · Resposta rápida',
      'rgba(255,255,255,0.18)', '#FFFFFF', '✆'
    );
    drawActionButton(
      sc, 26, 1650, W - 52, 106,
      '#FFFFFF', 'rgba(15,39,68,0.10)', '#0F2744', '#64748B',
      'Ligar para a Central', '(51) 99132-5265 · Vale do Sinos',
      '#EFF6FF', '#2563EB', '☏'
    );
    drawActionButton(
      sc, 26, 1772, W - 52, 106,
      '#FFFFFF', 'rgba(15,39,68,0.10)', '#0F2744', '#64748B',
      'Site Oficial — Ambiental', 'desentupidoraguri.com.br',
      '#EFF6FF', '#2563EB', '🌐'
    );
    drawSocialAndFooter(sc, 1916, false, '#FFFFFF', 'rgba(15,39,68,0.12)', '#0F2744', '#64748B');

    // Pré-assar os 3 cards de serviço da Guri
    guriServices.forEach((svc, idx) => {
      const pair = guriServiceCards[idx];
      if (!pair) return;

      [pair.bgOnly.ctx, pair.full.ctx].forEach((c2, passIdx) => {
        c2.clearRect(0, 0, GURI_CARD_W, GURI_CARD_H);
        drawCoverImage(c2, guriSheet, 0, 0, GURI_CARD_W, GURI_CARD_H, 26, ['#1E3A5F', '#0B1626'], svc.crop);
        const sg = c2.createLinearGradient(0, GURI_CARD_H * 0.35, 0, GURI_CARD_H);
        sg.addColorStop(0, 'rgba(9,16,28,0)');
        sg.addColorStop(1, 'rgba(9,16,28,0.88)');
        c2.fillStyle = sg;
        rr(c2, 0, 0, GURI_CARD_W, GURI_CARD_H, 26);
        c2.fill();

        if (passIdx === 1) {
          c2.textBaseline = 'middle';
          rr(c2, 24, 24, 144, 34, 17);
          c2.fillStyle = 'rgba(255,255,255,0.22)';
          c2.fill();
          c2.fillStyle = '#FFFFFF';
          c2.font = `700 15px ${FONT}`;
          c2.textAlign = 'center';
          c2.fillText(svc.tag, 96, 42);

          c2.textAlign = 'left';
          c2.fillStyle = '#E2E8F0';
          c2.font = `500 18px ${FONT}`;
          c2.fillText(svc.sub, 28, GURI_CARD_H - 134);
          c2.fillStyle = '#FFFFFF';
          c2.font = `800 31px ${FONT}`;
          c2.fillText(svc.title, 28, GURI_CARD_H - 94);

          rr(c2, 28, GURI_CARD_H - 68, GURI_CARD_W - 56, 48, 24);
          c2.fillStyle = 'rgba(15, 23, 42, 0.78)';
          c2.fill();
          c2.strokeStyle = 'rgba(255,255,255,0.34)';
          c2.lineWidth = 1.5;
          c2.stroke();
          c2.fillStyle = '#FFFFFF';
          c2.font = `700 17px ${FONT}`;
          c2.textAlign = 'center';
          c2.fillText('Solicitar orçamento  ›', GURI_CARD_W / 2, GURI_CARD_H - 44);
        }
      });
    });
  };

  // --- STUDIO LUMINA ---
  const STUDIO_CARD_W = 280;
  const STUDIO_CARD_GAP = 20;
  const STUDIO_TRACK_W = 3 * (STUDIO_CARD_W + STUDIO_CARD_GAP);
  const studioStrip = variant === 'studio' ? createOffscreen(STUDIO_TRACK_W * 2 + 24, 356) : null;

  const bakeStudioAssets = () => {
    const sc = staticBody.ctx;
    sc.fillStyle = '#FAF9F6';
    sc.fillRect(0, 0, W, STATIC_H);

    drawCoverImage(sc, imgs.s0, 0, 0, W, 640, 0, ['#27272A', '#18181B']);
    const hg = sc.createLinearGradient(0, 260, 0, 645);
    hg.addColorStop(0, 'rgba(24,24,27,0)');
    hg.addColorStop(0.55, 'rgba(17,17,19,0.52)');
    hg.addColorStop(1, '#111113');
    sc.fillStyle = hg;
    sc.fillRect(0, 260, W, 385);

    sc.textAlign = 'center';
    sc.textBaseline = 'middle';
    sc.fillStyle = '#FFFFFF';
    sc.font = `800 40px ${FONT}`;
    sc.fillText('Realce sua beleza natural.', W / 2, 512);

    rr(sc, W / 2 - 205, 550, 410, 48, 24);
    sc.fillStyle = 'rgba(255,255,255,0.16)';
    sc.fill();
    sc.strokeStyle = 'rgba(255,255,255,0.30)';
    sc.lineWidth = 1.4;
    sc.stroke();
    sc.fillStyle = '#F4F4F5';
    sc.font = `700 17px ${FONT}`;
    sc.fillText('PROTOCOLO · Bioestimulador ›', W / 2, 575);

    const cy = 678;
    rr(sc, 26, cy, W - 52, 276, 28);
    sc.fillStyle = '#0A0A0B';
    sc.fill();

    rr(sc, 26, cy + 190, W - 52, 86, 28);
    sc.fillStyle = '#FFFFFF';
    sc.fill();
    sc.strokeStyle = 'rgba(10,10,11,0.10)';
    sc.lineWidth = 1.6;
    sc.stroke();

    sc.textAlign = 'left';
    sc.fillStyle = '#A1A1AA';
    sc.font = `700 16px ${FONT}`;
    sc.fillText('PRIMEIRA VISITA · AGENDA ABERTA', 54, cy + 38);

    sc.fillStyle = '#D4FF00';
    sc.font = `800 54px ${FONT}`;
    sc.fillText('10% OFF', 54, cy + 104);
    sc.fillStyle = '#E4E4E7';
    sc.font = `500 19px ${FONT}`;
    sc.fillText('Válido em limpeza de pele e peelings', 54, cy + 150);

    rr(sc, W - 262, cy + 72, 208, 72, 18);
    sc.fillStyle = '#D4FF00';
    sc.fill();
    sc.fillStyle = '#09090B';
    sc.font = `800 22px ${FONT}`;
    sc.textAlign = 'center';
    sc.fillText('LUMINA10 →', W - 158, cy + 109);

    ['Avaliação inclusa', 'Atendimento VIP', 'Parcelamento 6x'].forEach((perk, i) => {
      sc.fillStyle = '#3F3F46';
      sc.font = `700 16px ${FONT}`;
      sc.fillText(perk, 134 + i * 224, cy + 234);
    });

    const ty = 990;
    sc.textAlign = 'left';
    sc.fillStyle = '#0A0A0B';
    sc.font = `800 24px ${FONT}`;
    sc.fillText('Tratamentos em destaque', 34, ty + 28);

    drawActionButton(
      sc, 26, 1444, W - 52, 108,
      '#D4FF00', 'rgba(10,10,11,0.08)', '#09090B', 'rgba(9,9,11,0.72)',
      'Agendar Avaliação', 'Horários flexíveis via WhatsApp',
      '#09090B', '#D4FF00', '📅'
    );
    drawActionButton(
      sc, 26, 1570, W - 52, 108,
      '#FFFFFF', 'rgba(10,10,11,0.10)', '#0A0A0B', '#52525B',
      'Falar com a Clínica', 'Tire suas dúvidas na hora',
      '#F4F4F5', '#0A0A0B', '✆'
    );
    drawActionButton(
      sc, 26, 1696, W - 52, 108,
      '#FFFFFF', 'rgba(10,10,11,0.10)', '#0A0A0B', '#52525B',
      'Ver Protocolos & Antes/Depois', 'Resultados reais em estética',
      '#F4F4F5', '#0A0A0B', '✦'
    );
    drawSocialAndFooter(sc, 1844, false, '#FFFFFF', 'rgba(10,10,11,0.12)', '#0A0A0B', '#52525B');

    if (studioStrip) {
      const tc = studioStrip.ctx;
      tc.clearRect(0, 0, STUDIO_TRACK_W * 2 + 24, 356);
      const treatments = [
        { img: imgs.s0, badge: 'Favorito', title: 'Skinbooster Glow', sub: 'Hidratação profunda' },
        { img: imgs.s1 || imgs.s0, badge: 'Novo', title: 'Limpeza Detox', sub: 'Renovação celular' },
        { img: imgs.s2 || imgs.s0, badge: 'Top 1', title: 'Bioestimulador', sub: 'Colágeno natural' }
      ];
      [...treatments, ...treatments].forEach((tr, idx) => {
        const cx = idx * (STUDIO_CARD_W + STUDIO_CARD_GAP);
        rr(tc, cx, 4, STUDIO_CARD_W, 344, 22);
        tc.fillStyle = '#FFFFFF';
        tc.fill();
        tc.strokeStyle = 'rgba(10,10,11,0.09)';
        tc.lineWidth = 1.5;
        tc.stroke();

        drawCoverImage(tc, tr.img, cx + 10, 14, STUDIO_CARD_W - 20, 198, 16, ['#E4E4E7', '#D4D4D8']);

        rr(tc, cx + 22, 26, 96, 30, 15);
        tc.fillStyle = '#0A0A0B';
        tc.fill();
        tc.fillStyle = '#D4FF00';
        tc.font = `800 15px ${FONT}`;
        tc.textAlign = 'center';
        tc.textBaseline = 'middle';
        tc.fillText(tr.badge, cx + 70, 42);

        tc.textAlign = 'left';
        tc.fillStyle = '#0A0A0B';
        tc.font = `700 20px ${FONT}`;
        tc.fillText(tr.title, cx + 16, 252);
        tc.fillStyle = '#52525B';
        tc.font = `500 17px ${FONT}`;
        tc.fillText(tr.sub, cx + 16, 286);
      });
    }
  };

  const maxScroll = variant === 'guri' ? 560 : variant === 'brasa' ? 520 : 440;

  const drawFrame = (elapsedSec: number) => {
    const t = elapsedSec + phaseOffsetSec;
    const p = getSmoothPingPongScroll(elapsedSec, phaseOffsetSec / 22, 22);
    const scrollY = maxScroll * p;

    if (variant === 'brasa') {
      const heroCycle = Math.floor(t / 4.2) % 3;
      if (assetsDirty || heroCycle !== bakedHeroCycle) {
        bakeBrasaAssets(heroCycle);
        bakedHeroCycle = heroCycle;
        assetsDirty = false;
      }

      ctx.save();
      ctx.translate(0, -scrollY);
      ctx.drawImage(staticBody.canvas, 0, 0, W, STATIC_H);

      if (brasaStrip) {
        const oy = 1018;
        const slideShift = (t * 42) % BRASA_TRACK_W;
        ctx.save();
        rr(ctx, 38, oy + 76, W - 76, 376, 18);
        ctx.clip();
        ctx.drawImage(brasaStrip.canvas, 44 - slideShift, oy + 78, BRASA_TRACK_W * 2 + 24, 368);
        ctx.restore();
      }
      ctx.restore();

      ctx.drawImage(overlayDark.canvas, 0, 0, W, H);
    } else if (variant === 'guri') {
      if (assetsDirty) {
        bakeGuriAssets();
        assetsDirty = false;
      }

      ctx.save();
      ctx.translate(0, -scrollY);
      ctx.drawImage(staticBody.canvas, 0, 0, W, STATIC_H);

      // Apenas os 4 números do timer Black Friday em tempo real
      const by = 616;
      const totalRemaining = Math.max(0, 109698 - Math.floor(t));
      const vals = [
        String(Math.floor(totalRemaining / 86400)).padStart(2, '0'),
        String(Math.floor((totalRemaining % 86400) / 3600)).padStart(2, '0'),
        String(Math.floor((totalRemaining % 3600) / 60)).padStart(2, '0'),
        String(totalRemaining % 60).padStart(2, '0')
      ];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 42px ${FONT}`;
      vals.forEach((v, i) => {
        ctx.fillStyle = i === 3 ? '#FACC15' : '#FFFFFF';
        ctx.fillText(v, 56 + i * 155 + 70, by + 244);
      });

      // Carrossel Guri (apenas 3 blits + anel dourado de progresso)
      const sy = 1052;
      const cycleLen = 3.2;
      const rawStep = t / cycleLen;
      const activeService = Math.floor(rawStep) % 3;
      const ringProgress = rawStep % 1;
      const transStart = 1 - 0.55 / cycleLen;
      const rawTrans = ringProgress > transStart ? (ringProgress - transStart) / (1 - transStart) : 0;
      const slideEase = rawTrans * rawTrans * (3 - 2 * rawTrans);
      const cardStepX = 240;

      const slots = [
        { idx: activeService + 2, rel: -1 - slideEase },
        { idx: activeService + 1, rel: 1 - slideEase },
        { idx: activeService, rel: -slideEase }
      ];
      if (slideEase > 0.5) {
        slots.push({ idx: activeService + 2, rel: 2 - slideEase });
      }
      slots.sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel));

      slots.forEach((s) => {
        const svcIdx = ((s.idx % 3) + 3) % 3;
        const absSlot = Math.abs(s.rel);
        const scale = Math.max(0.84, 1 - absSlot * 0.14);
        const cw = GURI_CARD_W * scale;
        const ch = GURI_CARD_H * scale;
        const cx = W / 2 + s.rel * cardStepX - cw / 2;
        const cyCard = sy + 44 + (GURI_CARD_H - ch) / 2;
        const alpha = Math.max(0.45, 1 - absSlot * 0.42);
        const cardPair = guriServiceCards[svcIdx];
        if (!cardPair) return;

        ctx.save();
        ctx.globalAlpha = alpha;
        const src = absSlot < 0.72 ? cardPair.full.canvas : cardPair.bgOnly.canvas;
        ctx.drawImage(src, cx, cyCard, cw, ch);

        if (absSlot < 0.72) {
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
        }
        ctx.restore();
      });

      const dotNext = slideEase > 0.5 ? (activeService + 1) % 3 : activeService;
      [0, 1, 2].forEach((dIdx) => {
        const activeDot = dIdx === dotNext;
        rr(ctx, W / 2 - 44 + dIdx * 32, sy + 440, activeDot ? 26 : 10, 8, 4);
        ctx.fillStyle = activeDot ? '#2563EB' : '#CBD5E1';
        ctx.fill();
      });
      ctx.restore();

      const ov = scrollY > 560 ? overlayLight.canvas : overlayDark.canvas;
      ctx.drawImage(ov, 0, 0, W, H);
    } else {
      if (assetsDirty) {
        bakeStudioAssets();
        assetsDirty = false;
      }

      ctx.save();
      ctx.translate(0, -scrollY);
      ctx.drawImage(staticBody.canvas, 0, 0, W, STATIC_H);

      if (studioStrip) {
        const ty = 990;
        const slideShift = (t * 36) % STUDIO_TRACK_W;
        ctx.save();
        rr(ctx, 26, ty + 56, W - 52, 360, 22);
        ctx.clip();
        ctx.drawImage(studioStrip.canvas, 30 - slideShift, ty + 58, STUDIO_TRACK_W * 2 + 24, 356);
        ctx.restore();
      }
      ctx.restore();

      const ov = scrollY > 560 ? overlayLight.canvas : overlayDark.canvas;
      ctx.drawImage(ov, 0, 0, W, H);
    }

    texture.needsUpdate = true;
  };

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
