import * as THREE from 'three';

const FONT = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Textura limpa de tela WhatsApp para o iPhone 3D do Card 1 (Automação).
 * Os balões principais flutuam com profundidade real no eixo Z à frente desta tela.
 */
export interface AutomationClientProfile {
  name: string;
  initials: string;
  avatarUrl: string;
  avatarGradient: [string, string];
}

function drawWhatsAppDoodleWallpaper(
  ctx: CanvasRenderingContext2D,
  width: number,
  topY: number,
  bottomY: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, topY, width, bottomY - topY);
  ctx.clip();

  ctx.strokeStyle = 'rgba(233, 237, 239, 0.048)';
  ctx.fillStyle = 'rgba(233, 237, 239, 0.048)';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const step = 92;
  let idx = 0;
  for (let gy = topY + 34; gy < bottomY; gy += step) {
    const row = Math.round((gy - topY) / step);
    const shiftX = (row % 2) * (step / 2);
    for (let gx = 30 - shiftX; gx < width + 20; gx += step) {
      const motif = idx % 8;
      const rot = ((idx % 5) - 2) * 0.16;
      idx++;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);

      switch (motif) {
        case 0: {
          // Balão de conversa doodle
          roundedRect(ctx, -14, -10, 28, 20, 7);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(-5, 0, 1.5, 0, Math.PI * 2);
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.arc(5, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 1: {
          // Lua crescente + estrela
          ctx.beginPath();
          ctx.arc(0, 0, 11, 0.4, Math.PI * 1.65);
          ctx.quadraticCurveTo(4, -2, 0, -11);
          ctx.stroke();
          break;
        }
        case 2: {
          // Avião de papel
          ctx.beginPath();
          ctx.moveTo(-12, 2);
          ctx.lineTo(13, -9);
          ctx.lineTo(4, 12);
          ctx.lineTo(-1, 4);
          ctx.closePath();
          ctx.stroke();
          break;
        }
        case 3: {
          // Coração delineado
          ctx.beginPath();
          ctx.moveTo(0, 9);
          ctx.bezierCurveTo(-14, 0, -13, -12, 0, -4);
          ctx.bezierCurveTo(13, -12, 14, 0, 0, 9);
          ctx.stroke();
          break;
        }
        case 4: {
          // Câmera compacta
          roundedRect(ctx, -12, -8, 24, 17, 4);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 1, 4.5, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 5: {
          // Nota musical
          ctx.beginPath();
          ctx.arc(-5, 7, 4, 0, Math.PI * 2);
          ctx.arc(7, 5, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-1, 7);
          ctx.lineTo(-1, -10);
          ctx.lineTo(11, -12);
          ctx.lineTo(11, 5);
          ctx.stroke();
          break;
        }
        case 6: {
          // Fone de telefone doodle
          ctx.beginPath();
          ctx.moveTo(-8, -9);
          ctx.quadraticCurveTo(-10, 4, 9, 9);
          ctx.lineTo(11, 4);
          ctx.lineTo(5, 2);
          ctx.quadraticCurveTo(-2, -1, -3, -6);
          ctx.lineTo(-4, -10);
          ctx.closePath();
          ctx.stroke();
          break;
        }
        default: {
          // Relógio + brilho
          ctx.beginPath();
          ctx.arc(0, 0, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.lineTo(0, 0);
          ctx.lineTo(5, 3);
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Textura de tela WhatsApp iOS Dark fiel ao app oficial (wallpaper doodle, header e barra inferior).
 */
export function createAutomationScreenTexture(
  client: AutomationClientProfile = {
    name: 'Lucas Ferreira',
    initials: 'LF',
    avatarUrl:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=160&h=160&q=80',
    avatarGradient: ['#475569', '#1E293B']
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1556;
  const ctx = canvas.getContext('2d')!;

  // Fundo escuro oficial WhatsApp iOS Dark (#0B141A) + wallpaper de doodles clássico
  ctx.fillStyle = '#0B141A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawWhatsAppDoodleWallpaper(ctx, canvas.width, 218, canvas.height - 130);

  // Cabeçalho WhatsApp iOS Dark (#1F2C34)
  ctx.fillStyle = '#1F2C34';
  ctx.fillRect(0, 0, canvas.width, 218);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillRect(0, 217, canvas.width, 1.5);

  // Barra de status iOS 2x (sem pílula duplicada — usa Dynamic Island física do GLB)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 26px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 50, 56);

  // 4 barras de sinal + Wi-Fi + bateria à direita
  [10, 15, 20, 25].forEach((bh, i) => {
    roundedRect(ctx, 550 + i * 9, 64 - bh, 6, bh, 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  });
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  [16, 10].forEach((rArc) => {
    ctx.beginPath();
    ctx.arc(604, 62, rArc, Math.PI * 1.24, Math.PI * 1.76);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.arc(604, 62, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, 630, 42, 42, 22, 6);
  ctx.stroke();
  roundedRect(ctx, 634, 46, 32, 14, 3);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.fillRect(674, 49, 3.5, 9);

  // Botão voltar "<" estilo WhatsApp iOS
  ctx.strokeStyle = '#E9EDEF';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 142);
  ctx.lineTo(32, 156);
  ctx.lineTo(46, 170);
  ctx.stroke();

  // Avatar circular do cliente atual com fallback instantâneo + foto real via Unsplash
  const drawAvatarFallback = () => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(104, 156, 36, 0, Math.PI * 2);
    ctx.closePath();
    const grad = ctx.createLinearGradient(68, 120, 140, 192);
    grad.addColorStop(0, client.avatarGradient[0]);
    grad.addColorStop(1, client.avatarGradient[1]);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(client.initials, 104, 157);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();
    ctx.restore();
  };
  drawAvatarFallback();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E9EDEF';
  ctx.font = `700 27px ${FONT}`;
  ctx.fillText(client.name, 156, 142);
  ctx.fillStyle = '#25D366';
  ctx.font = `500 20px ${FONT}`;
  ctx.fillText('online', 156, 174);

  // Ícones fiéis do WhatsApp iOS: Vídeo + Fone de ouvido completo à direita
  ctx.strokeStyle = '#E9EDEF';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  roundedRect(ctx, 574, 144, 30, 22, 5.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(604, 151);
  ctx.lineTo(617, 144);
  ctx.lineTo(617, 166);
  ctx.lineTo(604, 159);
  ctx.closePath();
  ctx.stroke();

  // Telefone handset completo outlined
  ctx.save();
  ctx.translate(658, 155);
  ctx.beginPath();
  ctx.moveTo(-11, -11);
  ctx.lineTo(-5, -13);
  ctx.lineTo(-2, -6);
  ctx.lineTo(-6, -3);
  ctx.quadraticCurveTo(-3, 3, 3, 6);
  ctx.lineTo(6, 2);
  ctx.lineTo(13, 5);
  ctx.lineTo(11, 11);
  ctx.quadraticCurveTo(-6, 10, -11, -11);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Pill "Hoje" oficial do WhatsApp
  roundedRect(ctx, canvas.width / 2 - 58, 246, 116, 38, 12);
  ctx.fillStyle = '#182229';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#8696A0';
  ctx.textAlign = 'center';
  ctx.font = `600 19px ${FONT}`;
  ctx.fillText('Hoje', canvas.width / 2, 266);

  // Barra inferior realista do WhatsApp iOS (#1F2C34 + "+", campo Mensagem + figurinha + câmera + mic #25D366)
  ctx.fillStyle = '#1F2C34';
  ctx.fillRect(0, canvas.height - 130, canvas.width, 130);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(0, canvas.height - 130, canvas.width, 1.5);

  // Botão "+" à esquerda
  ctx.strokeStyle = '#E9EDEF';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(46, canvas.height - 80);
  ctx.lineTo(46, canvas.height - 52);
  ctx.moveTo(32, canvas.height - 66);
  ctx.lineTo(60, canvas.height - 66);
  ctx.stroke();

  // Campo de entrada pill "Mensagem" + ícone figurinha dentro + câmera fora à direita
  roundedRect(ctx, 82, canvas.height - 95, canvas.width - 246, 58, 29);
  ctx.fillStyle = '#2A3942';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8696A0';
  ctx.font = `400 22px ${FONT}`;
  ctx.fillText('Mensagem', 108, canvas.height - 65);

  // Ícone figurinha dobrada dentro da pill
  ctx.strokeStyle = '#E9EDEF';
  ctx.lineWidth = 2.4;
  roundedRect(ctx, canvas.width - 210, canvas.height - 78, 24, 24, 6);
  ctx.stroke();

  // Ícone câmera ao lado direito
  roundedRect(ctx, canvas.width - 144, canvas.height - 77, 28, 21, 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(canvas.width - 130, canvas.height - 66.5, 4.8, 0, Math.PI * 2);
  ctx.stroke();

  // Botão circular verde #25D366 com microfone à direita
  ctx.beginPath();
  ctx.arc(canvas.width - 52, canvas.height - 66, 29, 0, Math.PI * 2);
  ctx.fillStyle = '#25D366';
  ctx.fill();
  ctx.strokeStyle = '#0B141A';
  ctx.lineWidth = 3;
  roundedRect(ctx, canvas.width - 57, canvas.height - 80, 10, 18, 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(canvas.width - 52, canvas.height - 66, 9, 0.1, Math.PI - 0.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(canvas.width - 52, canvas.height - 57);
  ctx.lineTo(canvas.width - 52, canvas.height - 51);
  ctx.stroke();

  // Indicador home iOS na base
  roundedRect(ctx, canvas.width / 2 - 96, canvas.height - 20, 192, 6.5, 3.25);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fill();

  // Brilho diagonal sutil de vidro sobre o terço superior-direito da tela
  const drawGlassHighlight = () => {
    ctx.save();
    const sheen = ctx.createLinearGradient(canvas.width * 0.22, 0, canvas.width, canvas.height * 0.62);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.055)');
    sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0.018)');
    sheen.addColorStop(0.75, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.18, 0);
    ctx.lineTo(canvas.width, 0);
    ctx.lineTo(canvas.width, canvas.height * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawGlassHighlight();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (typeof Image !== 'undefined' && client.avatarUrl) {
    const avatarImg = new Image();
    avatarImg.crossOrigin = 'anonymous';
    avatarImg.onload = () => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(104, 156, 36, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(avatarImg, 68, 120, 72, 72);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(104, 156, 36, 0, Math.PI * 2);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.stroke();
      ctx.restore();
      drawGlassHighlight();
      tex.needsUpdate = true;
    };
    avatarImg.src = client.avatarUrl;
  }

  return tex;
}

export interface WhatsAppBubbleOptions {
  sender: 'client' | 'ai';
  kind?: 'text' | 'receipt' | 'photo' | 'audio' | 'pdf';
  text: string[];
  time: string;
  badge?: string;
  mediaTitle?: string;
  mediaSub?: string;
  mediaAmount?: string;
  photoUrl?: string;
  audioDuration?: string;
  audioTranscript?: string[];
}

export function getWhatsAppBubbleHeight(opts: WhatsAppBubbleOptions): number {
  const kind = opts.kind ?? 'text';
  if (kind === 'photo') return 368;
  if (kind === 'receipt' || kind === 'pdf') return 310;
  if (kind === 'audio') return 318;
  const lineH = 34;
  const headerH = opts.sender === 'ai' ? 50 : 22;
  return Math.max(146, headerH + opts.text.length * lineH + 54);
}

/**
 * Balão plano autêntico do WhatsApp iOS Dark Mode com iluminação NEO (.nx-bento-lit),
 * suporte a comprovante PIX, foto, áudio com legenda/transcrição e PDF.
 */
export function createWhatsAppBubbleTexture(opts: WhatsAppBubbleOptions): THREE.CanvasTexture {
  const kind = opts.kind ?? 'text';
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = getWhatsAppBubbleHeight(opts);
  const ctx = canvas.getContext('2d')!;

  const isClient = opts.sender === 'client';
  const w = canvas.width;
  const h = canvas.height;

  const bx = isClient ? 26 : 16;
  const bw = w - 42;
  const by = 10;
  const bh = h - 24;
  const r = 22;

  const traceBubbleWithTail = () => {
    ctx.beginPath();
    if (isClient) {
      ctx.moveTo(bx - 14, by);
      ctx.lineTo(bx + bw - r, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
      ctx.lineTo(bx + bw, by + bh - r);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
      ctx.lineTo(bx + r, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
      ctx.lineTo(bx, by + 18);
      ctx.quadraticCurveTo(bx - 6, by + 7, bx - 14, by);
    } else {
      ctx.moveTo(bx + r, by);
      ctx.lineTo(bx + bw + 14, by);
      ctx.quadraticCurveTo(bx + bw + 6, by + 7, bx + bw, by + 18);
      ctx.lineTo(bx + bw, by + bh - r);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
      ctx.lineTo(bx + r, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
      ctx.lineTo(bx, by + r);
      ctx.quadraticCurveTo(bx, by, bx + r, by);
    }
    ctx.closePath();
  };

  let loadedPhoto: HTMLImageElement | null = null;

  const renderBubble = () => {
    ctx.clearRect(0, 0, w, h);

    // Sombra suave externa + corpo com gradiente direcional NEO
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 5;
    traceBubbleWithTail();
    const bodyGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    if (isClient) {
      bodyGrad.addColorStop(0, '#283741');
      bodyGrad.addColorStop(0.54, '#202C33');
      bodyGrad.addColorStop(1, '#182228');
    } else {
      bodyGrad.addColorStop(0, '#0B7A63');
      bodyGrad.addColorStop(0.54, '#005C4B');
      bodyGrad.addColorStop(1, '#004437');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // Iluminação spotlight NEO dentro do contorno do balão
    ctx.save();
    traceBubbleWithTail();
    ctx.clip();

    const spot = ctx.createRadialGradient(
      bx + bw * 0.16,
      by + bh * 0.12,
      8,
      bx + bw * 0.16,
      by + bh * 0.12,
      bw * 0.72
    );
    spot.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
    spot.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    // Reflexo superior e sombra inferior interna (efeito esculpido .nx-bento-lit)
    ctx.fillStyle = isClient ? 'rgba(255, 255, 255, 0.14)' : 'rgba(212, 255, 0, 0.24)';
    ctx.fillRect(bx - 16, by, bw + 32, 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fillRect(bx - 16, by + bh - 2, bw + 32, 2);
    ctx.restore();

    traceBubbleWithTail();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isClient ? 'rgba(255, 255, 255, 0.18)' : 'rgba(212, 255, 0, 0.34)';
    ctx.stroke();

    let contentY = by + 16;

    // Selo "Atendente NEO" nos balões verdes da IA
    if (!isClient) {
      roundedRect(ctx, bx + 20, by + 13, 142, 25, 12.5);
      ctx.fillStyle = '#D4FF00';
      ctx.fill();
      ctx.fillStyle = '#09090B';
      ctx.font = `800 13.5px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(opts.badge || 'Atendente NEO', bx + 91, by + 26);
      contentY = by + 48;
    }

    if (kind === 'receipt') {
      const cx = bx + 16;
      const cy = contentY;
      const cw = bw - 32;
      const ch = 98;
      roundedRect(ctx, cx, cy, cw, ch, 14);
      ctx.fillStyle = '#152026';
      ctx.fill();
      ctx.strokeStyle = 'rgba(37, 211, 102, 0.32)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      roundedRect(ctx, cx, cy, 7, ch, 4);
      ctx.fillStyle = '#25D366';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx + 38, cy + ch / 2, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(37, 211, 102, 0.18)';
      ctx.fill();
      ctx.strokeStyle = '#25D366';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + 30, cy + ch / 2);
      ctx.lineTo(cx + 36, cy + ch / 2 + 6);
      ctx.lineTo(cx + 47, cy + ch / 2 - 6);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#E9EDEF';
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(opts.mediaTitle || 'Comprovante PIX', cx + 70, cy + 34);
      ctx.fillStyle = '#8696A0';
      ctx.font = `500 16px ${FONT}`;
      ctx.fillText(opts.mediaSub || 'Banco Inter · Pago agora', cx + 70, cy + 64);

      if (opts.mediaAmount) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#25D366';
        ctx.font = `800 24px ${FONT}`;
        ctx.fillText(opts.mediaAmount, cx + cw - 18, cy + ch / 2);
      }
      contentY = cy + ch + 14;
    } else if (kind === 'photo') {
      const px = bx + 14;
      const py = contentY - 2;
      const pw = bw - 28;
      const ph = 186;
      ctx.save();
      roundedRect(ctx, px, py, pw, ph, 14);
      ctx.clip();
      if (loadedPhoto && loadedPhoto.complete && loadedPhoto.naturalWidth > 0) {
        const tr = pw / ph;
        const sr = loadedPhoto.naturalWidth / loadedPhoto.naturalHeight;
        let sx = 0;
        let sy = 0;
        let sw = loadedPhoto.naturalWidth;
        let sh = loadedPhoto.naturalHeight;
        if (sr > tr) {
          sw = sh * tr;
          sx = (loadedPhoto.naturalWidth - sw) / 2;
        } else {
          sh = sw / tr;
          sy = (loadedPhoto.naturalHeight - sh) / 2;
        }
        ctx.drawImage(loadedPhoto, sx, sy, sw, sh, px, py, pw, ph);
      } else {
        const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
        pg.addColorStop(0, '#334155');
        pg.addColorStop(1, '#1E293B');
        ctx.fillStyle = pg;
        ctx.fillRect(px, py, pw, ph);
      }
      ctx.restore();
      contentY = py + ph + 14;
    } else if (kind === 'audio') {
      const ax = bx + 18;
      const ay = contentY + 2;
      // Botão play
      ctx.beginPath();
      ctx.arc(ax + 24, ay + 28, 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
      ctx.fillStyle = '#E9EDEF';
      ctx.beginPath();
      ctx.moveTo(ax + 19, ay + 19);
      ctx.lineTo(ax + 34, ay + 28);
      ctx.lineTo(ax + 19, ay + 37);
      ctx.closePath();
      ctx.fill();

      // Waveform WhatsApp (24 barras)
      const bars = [10, 18, 26, 16, 30, 22, 14, 28, 24, 18, 12, 26, 32, 20, 16, 24, 18, 12, 22, 28, 16, 12, 18, 10];
      bars.forEach((bhBar, bi) => {
        roundedRect(ctx, ax + 60 + bi * 16, ay + 28 - bhBar / 2, 7, bhBar, 3.5);
        ctx.fillStyle = bi < 15 ? '#53BDEB' : '#6B7C85';
        ctx.fill();
      });

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8696A0';
      ctx.font = `600 15px ${FONT}`;
      ctx.fillText(opts.audioDuration || '0:14', ax + 60, ay + 58);

      // Divisória + legenda nativa "Transcrição"
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(bx + 18, ay + 78, bw - 36, 1.5);
      ctx.fillStyle = '#8696A0';
      ctx.font = `700 13.5px ${FONT}`;
      ctx.fillText('Transcrição automática', bx + 20, ay + 96);

      const lines = opts.audioTranscript || opts.text;
      ctx.fillStyle = '#E9EDEF';
      ctx.font = `500 22px ${FONT}`;
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, bx + 20, ay + 114 + idx * 30);
      });
      contentY = ay + 184;
    } else if (kind === 'pdf') {
      const dx = bx + 16;
      const dy = contentY;
      const dw = bw - 32;
      const dh = 96;
      roundedRect(ctx, dx, dy, dw, dh, 14);
      ctx.fillStyle = '#152026';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      roundedRect(ctx, dx + 14, dy + 16, 56, 64, 10);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 17px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PDF', dx + 42, dy + 49);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#E9EDEF';
      ctx.font = `700 19.5px ${FONT}`;
      ctx.fillText(opts.mediaTitle || 'Orcamento_Obra.pdf', dx + 86, dy + 35);
      ctx.fillStyle = '#8696A0';
      ctx.font = `500 16px ${FONT}`;
      ctx.fillText(opts.mediaSub || '3 páginas · 420 KB · PDF', dx + 86, dy + 64);

      contentY = dy + dh + 14;
    }

    if (kind !== 'audio') {
      ctx.textAlign = 'left';
      ctx.fillStyle = isClient ? '#E9EDEF' : '#F2F5F7';
      ctx.font = `500 24.5px ${FONT}`;
      ctx.textBaseline = 'top';
      opts.text.forEach((line, idx) => {
        ctx.fillText(line, bx + 20, contentY + idx * 34);
      });
    }

    // Horário + duplo check azul (#53BDEB) na IA
    const cleanTime = opts.time.replace(/\s*✓+/g, '');
    ctx.fillStyle = isClient ? '#8696A0' : '#A6C9BE';
    ctx.font = `500 16.5px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    const timeX = isClient ? bx + bw - 20 : bx + bw - 54;
    const timeY = by + bh - 12;
    ctx.fillText(cleanTime, timeX, timeY);

    if (!isClient) {
      ctx.strokeStyle = '#53BDEB';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const cx = bx + bw - 42;
      const cy = by + bh - 18;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 4.5, cy + 4.5);
      ctx.lineTo(cx + 12.5, cy - 5.5);
      ctx.moveTo(cx + 6.5, cy);
      ctx.lineTo(cx + 11, cy + 4.5);
      ctx.lineTo(cx + 19, cy - 5.5);
      ctx.stroke();
    }
  };

  renderBubble();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (kind === 'photo' && opts.photoUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedPhoto = img;
      renderBubble();
      tex.needsUpdate = true;
    };
    img.src = opts.photoUrl;
  }

  return tex;
}

/**
 * Pílula compacta de reação do WhatsApp (ícone check verde) para surgir sobre o comprovante PIX.
 */
export function createWhatsAppReactionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  roundedRect(ctx, 14, 10, 68, 44, 22);
  ctx.fillStyle = '#233138';
  ctx.fill();
  ctx.restore();

  roundedRect(ctx, 14, 10, 68, 44, 22);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0B141A';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(48, 32, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#25D366';
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(41, 32);
  ctx.lineTo(46, 37);
  ctx.lineTo(56, 26);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Textura de balão flutuante 3D estilo WhatsApp iOS Dark (profundidade real no eixo Z no Card 1).
 */
export function createFloatingBubbleTexture(opts: {
  sender: 'client' | 'ai';
  text: string[];
  time: string;
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 580;
  canvas.height = opts.text.length > 2 ? 226 : 168;
  const ctx = canvas.getContext('2d')!;

  const isClient = opts.sender === 'client';
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Sombra projetada realista do balão WhatsApp sobre a tela
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = isClient ? 4 : -4;
  ctx.shadowOffsetY = 7;

  roundedRect(ctx, 14, 10, canvas.width - 28, canvas.height - 24, 24);
  ctx.fillStyle = isClient ? '#202C33' : '#005C4B';
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 2;
  ctx.strokeStyle = isClient ? 'rgba(255, 255, 255, 0.10)' : 'rgba(37, 211, 102, 0.34)';
  roundedRect(ctx, 14, 10, canvas.width - 28, canvas.height - 24, 24);
  ctx.stroke();

  // Tag discreta IA no balão da resposta automática
  if (!isClient) {
    roundedRect(ctx, 32, 24, 106, 26, 13);
    ctx.fillStyle = '#D4FF00';
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.font = `800 14px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('IA · 0,9s', 85, 37);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E9EDEF';
  ctx.font = `500 25px ${FONT}`;
  ctx.textBaseline = 'top';
  const startY = isClient ? 30 : 62;
  opts.text.forEach((line, idx) => {
    ctx.fillText(line, 34, startY + idx * 35);
  });

  // Timestamp + duplo check azul (#53BDEB) no balão enviado pela IA
  const cleanTime = opts.time.replace(/\s*✓+/g, '');
  ctx.fillStyle = isClient ? '#8696A0' : '#A6C9BE';
  ctx.font = `500 17px ${FONT}`;
  ctx.textAlign = 'right';
  const timeX = isClient ? canvas.width - 34 : canvas.width - 66;
  const timeY = canvas.height - 42;
  ctx.fillText(cleanTime, timeX, timeY);

  if (!isClient) {
    ctx.strokeStyle = '#53BDEB';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx = canvas.width - 54;
    const cy = canvas.height - 32;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx + 12.5, cy - 5.5);
    ctx.moveTo(cx + 6.5, cy);
    ctx.lineTo(cx + 11, cy + 4.5);
    ctx.lineTo(cx + 19, cy - 5.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Textura frontal transparente para os balões 3D extrudados (RoundedBox) do Card 1:
 * desenha apenas a pílula IA, texto nítido, horário e check azul sobre fundo 100% transparente.
 */
export function createFloatingBubbleFaceTexture(opts: {
  sender: 'client' | 'ai';
  text: string[];
  time: string;
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 580;
  canvas.height = opts.text.length > 2 ? 226 : 168;
  const ctx = canvas.getContext('2d')!;

  const isClient = opts.sender === 'client';
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!isClient) {
    roundedRect(ctx, 22, 16, 108, 28, 14);
    ctx.fillStyle = '#D4FF00';
    ctx.fill();
    ctx.fillStyle = '#09090B';
    ctx.font = `800 14.5px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('IA · 0,9s', 76, 30);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#F2F5F7';
  ctx.font = `500 25px ${FONT}`;
  ctx.textBaseline = 'top';
  const startY = isClient ? 24 : 56;
  opts.text.forEach((line, idx) => {
    ctx.fillText(line, 24, startY + idx * 35);
  });

  const cleanTime = opts.time.replace(/\s*✓+/g, '');
  ctx.fillStyle = isClient ? '#94A3B8' : '#A6C9BE';
  ctx.font = `500 17px ${FONT}`;
  ctx.textAlign = 'right';
  const timeX = isClient ? canvas.width - 24 : canvas.width - 58;
  const timeY = canvas.height - 34;
  ctx.fillText(cleanTime, timeX, timeY);

  if (!isClient) {
    ctx.strokeStyle = '#53BDEB';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const cx = canvas.width - 46;
    const cy = canvas.height - 24;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx + 12.5, cy - 5.5);
    ctx.moveTo(cx + 6.5, cy);
    ctx.lineTo(cx + 11, cy + 4.5);
    ctx.lineTo(cx + 19, cy - 5.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sombra projetada suave de cada balão 3D sobre a tela OLED do WhatsApp.
 */
export function createBubbleShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.filter = 'blur(18px)';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  roundedRect(ctx, 28, 22, canvas.width - 56, canvas.height - 44, 20);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export type LinkHubVariantKey = 'brasa' | 'guri' | 'studio';

/**
 * Gera 3 variações fiéis aos nossos Agregadores de Links NEO reais
 * para os 3 iPhones 3D entre os Cards 3 e 5.
 */
export function createLinkHubScreenTexture(variant: LinkHubVariantKey): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d')!;

  const cfg =
    variant === 'brasa'
      ? {
          bg: '#0E0B0A',
          heroGrad: ['#3A1A0B', '#180E0A'],
          card: '#1A1412',
          accent: '#F59E0B',
          accentFg: '#09090B',
          text: '#FAF5F0',
          muted: '#B8A89A',
          brand: 'BRASA & MALTE',
          sub: 'Hamburgueria Artesanal · Delivery',
          coupon: 'BRASA15 · 15% OFF',
          cta1: 'Fazer Pedido Agora',
          cta2: 'Chamar no WhatsApp',
          items: ['Smash Duplo', 'Costela BBQ', 'Combo Malte']
        }
      : variant === 'guri'
      ? {
          bg: '#071426',
          heroGrad: ['#0E3A75', '#071426'],
          card: '#0F223D',
          accent: '#FACC15',
          accentFg: '#09090B',
          text: '#F8FAFC',
          muted: '#94A3B8',
          brand: 'DESENTUPIDORA GURI',
          sub: 'Plantão 24h · Orçamento Grátis',
          coupon: 'BLACK · 20% OFF HOJE',
          cta1: 'Plantão 24h WhatsApp',
          cta2: 'Ligar para Central',
          items: ['Hidrojateamento', 'Caixa Gordura', 'Pias e Ralos']
        }
      : {
          bg: '#F6F6F4',
          heroGrad: ['#111113', '#27272A'],
          card: '#FFFFFF',
          accent: '#D4FF00',
          accentFg: '#09090B',
          text: '#0A0A0B',
          muted: '#52525B',
          brand: 'STUDIO LUMINA',
          sub: 'Estética & Harmonização · Agende',
          coupon: 'PRIMEIRA VISITA · -10%',
          cta1: 'Agendar Avaliação',
          cta2: 'Ver Procedimentos',
          items: ['Limpeza', 'Bioestimulador', 'Protocolos']
        };

  ctx.fillStyle = cfg.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Hero topo sem margens (fiel ao nosso LinkHub)
  const heroG = ctx.createLinearGradient(0, 0, 0, 390);
  heroG.addColorStop(0, cfg.heroGrad[0]);
  heroG.addColorStop(1, cfg.heroGrad[1]);
  ctx.fillStyle = heroG;
  ctx.fillRect(0, 0, canvas.width, 390);

  // Dynamic Island + Navbar vidro
  roundedRect(ctx, canvas.width / 2 - 66, 20, 132, 34, 17);
  ctx.fillStyle = '#000000';
  ctx.fill();

  roundedRect(ctx, 26, 72, canvas.width - 52, 54, 27);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 18px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(cfg.brand, 48, 99);
  roundedRect(ctx, canvas.width - 144, 82, 106, 34, 17);
  ctx.fillStyle = cfg.accent;
  ctx.fill();
  ctx.fillStyle = cfg.accentFg;
  ctx.font = `700 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Pedir', canvas.width - 91, 99);

  // Título Hero
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 32px ${FONT}`;
  ctx.fillText(cfg.brand, 28, 286);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `500 18px ${FONT}`;
  ctx.fillText(cfg.sub, 28, 326);

  // Cupom / Banner Destaque com linha pontilhada
  roundedRect(ctx, 26, 412, canvas.width - 52, 108, 20);
  ctx.fillStyle = cfg.accent;
  ctx.fill();
  ctx.fillStyle = cfg.accentFg;
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(cfg.coupon, 48, 454);
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText('Toque para copiar e usar agora', 48, 488);

  // Carrossel de 3 mini cards
  cfg.items.forEach((label, idx) => {
    const cx = 26 + idx * 160;
    roundedRect(ctx, cx, 546, 148, 176, 20);
    ctx.fillStyle = cfg.card;
    ctx.fill();
    ctx.strokeStyle = variant === 'studio' ? '#E4E4E7' : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    ctx.stroke();

    roundedRect(ctx, cx + 10, 556, 128, 104, 14);
    ctx.fillStyle = idx === 1 ? cfg.accent : cfg.heroGrad[0];
    ctx.fill();

    ctx.fillStyle = cfg.text;
    ctx.font = `700 16px ${FONT}`;
    ctx.fillText(label, cx + 14, 688);
  });

  // Botões principais de conversão
  roundedRect(ctx, 26, 750, canvas.width - 52, 72, 18);
  ctx.fillStyle = cfg.accent;
  ctx.fill();
  ctx.fillStyle = cfg.accentFg;
  ctx.font = `700 21px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(cfg.cta1, canvas.width / 2, 786);

  roundedRect(ctx, 26, 840, canvas.width - 52, 68, 18);
  ctx.fillStyle = cfg.card;
  ctx.fill();
  ctx.strokeStyle = variant === 'studio' ? '#D4D4D8' : 'rgba(255,255,255,0.14)';
  ctx.stroke();
  ctx.fillStyle = cfg.text;
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText(cfg.cta2, canvas.width / 2, 874);

  // Bolinhas de redes sociais na base
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(146 + i * 76, 976, 24, 0, Math.PI * 2);
    ctx.fillStyle = cfg.card;
    ctx.fill();
    ctx.strokeStyle = variant === 'studio' ? '#D4D4D8' : 'rgba(255,255,255,0.15)';
    ctx.stroke();
  }

  // Assinatura discreta NEO
  ctx.fillStyle = cfg.muted;
  ctx.font = `600 15px ${FONT}`;
  ctx.fillText('Feito com NEO · useneo.tech', canvas.width / 2, 1060);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.84);
  tex.offset.set(0, 0.16);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Desenha uma página longa editorial da NEO para rolar suavemente dentro do monitor 3D (Card 7).
 * Zero <iframe> — 100% CanvasTexture com repeat/offset animado no GPU.
 */
export function createScrollingLandingPageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 1800;
  const ctx = canvas.getContext('2d')!;

  // Fundo Alabastro NEO
  ctx.fillStyle = '#F6F6F4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Navbar pílula branca
  roundedRect(ctx, 56, 36, canvas.width - 112, 62, 31);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E4E4E7';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#0A0A0B';
  ctx.font = `800 24px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('NEO', 96, 68);
  roundedRect(ctx, canvas.width - 246, 48, 168, 38, 19);
  ctx.fillStyle = '#D4FF00';
  ctx.fill();
  ctx.fillStyle = '#09090B';
  ctx.font = `700 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Solicitar projeto', canvas.width - 162, 68);

  // Seção 1 — Hero NEO
  ctx.textAlign = 'left';
  roundedRect(ctx, 64, 150, 210, 32, 16);
  ctx.fillStyle = '#D4FF00';
  ctx.fill();
  ctx.fillStyle = '#09090B';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText('NEO · Soluções Digitais & IA', 82, 166);

  ctx.fillStyle = '#0A0A0B';
  ctx.font = `800 50px ${FONT}`;
  ctx.fillText('Sites que convertem', 64, 238);
  ctx.fillText('e IA que vende 24h.', 64, 298);

  ctx.fillStyle = '#52525B';
  ctx.font = `400 21px ${FONT}`;
  ctx.fillText('Landing pages de alta performance, links na bio', 64, 356);
  ctx.fillText('e agentes treinados para a rotina da sua empresa.', 64, 386);

  roundedRect(ctx, 64, 424, 200, 48, 24);
  ctx.fillStyle = '#D4FF00';
  ctx.fill();
  ctx.fillStyle = '#09090B';
  ctx.font = `700 17px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('Começar agora →', 164, 448);

  // Vitrine lateral direita do Hero
  const vitrineColors = ['#0A0A0B', '#D4FF00', '#FFFFFF', '#18181B'];
  vitrineColors.forEach((col, i) => {
    const colX = 560 + (i % 2) * 176;
    const colY = 148 + Math.floor(i / 2) * 168;
    roundedRect(ctx, colX, colY, 160, 152, 22);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#E4E4E7';
    ctx.stroke();
  });

  // Seção 2 — Bloco Escuro de Métricas / Conversão
  roundedRect(ctx, 56, 540, canvas.width - 112, 340, 28);
  ctx.fillStyle = '#0A0A0B';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#D4FF00';
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText('PERFORMANCE EM PRODUÇÃO', 96, 594);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 36px ${FONT}`;
  ctx.fillText('Design sob medida focado em resultado.', 96, 642);

  [
    { kpi: '0,9s', label: 'Tempo de resposta' },
    { kpi: '+38%', label: 'Conversão em leads' },
    { kpi: '24/7', label: 'Atendimento ativo' }
  ].forEach((m, idx) => {
    const bx = 96 + idx * 260;
    roundedRect(ctx, bx, 704, 240, 136, 20);
    ctx.fillStyle = '#18181B';
    ctx.fill();
    ctx.fillStyle = '#D4FF00';
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText(m.kpi, bx + 24, 756);
    ctx.fillStyle = '#A1A1AA';
    ctx.font = `500 17px ${FONT}`;
    ctx.fillText(m.label, bx + 24, 804);
  });

  // Seção 3 — Mini Bento / Planos
  ctx.fillStyle = '#0A0A0B';
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText('Tudo conectado em um só painel', 64, 962);

  const cardCols = ['#B5D38E', '#F78EB5', '#FCE078', '#C6F826'];
  cardCols.forEach((col, i) => {
    const cx = 64 + i * 212;
    roundedRect(ctx, cx, 1004, 196, 210, 24);
    ctx.fillStyle = col;
    ctx.fill();
  });

  // Seção 4 — Planos Escuros
  roundedRect(ctx, 56, 1270, canvas.width - 112, 460, 28);
  ctx.fillStyle = '#0E0E10';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 32px ${FONT}`;
  ctx.fillText('Planos transparentes para escalar', 96, 1330);

  for (let i = 0; i < 3; i++) {
    const px = 96 + i * 262;
    roundedRect(ctx, px, 1378, 244, 306, 22);
    ctx.fillStyle = i === 1 ? '#171E08' : '#18181B';
    ctx.fill();
    ctx.strokeStyle = i === 1 ? '#D4FF00' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    roundedRect(ctx, px + 22, 1612, 200, 44, 22);
    ctx.fillStyle = i === 1 ? '#D4FF00' : '#27272A';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.36);
  tex.offset.set(0, 0.64);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const IPHONE_SCREEN_ASPECT = 1556 / 720;

/**
 * Carrega um screenshot real de página inteira (/assets/bento/linkhub-*.png) com proporção
 * travada na tela do iPhone 15 Pro Max (sem esticar) e retorna função de limpeza.
 */
export function loadLinkHubScreenshotTexture(
  url: string,
  onLoaded: (tex: THREE.Texture, visibleFraction: number) => void
): () => void {
  let cancelled = false;
  const loader = new THREE.TextureLoader();

  loader.load(
    url,
    (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      const img = tex.image as { width?: number; height?: number } | undefined;
      const w = img?.width || 460;
      const h = img?.height || 1900;
      const visibleFraction = Math.min(1, (w * IPHONE_SCREEN_ASPECT) / h);

      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.repeat.set(1, visibleFraction);
      tex.offset.set(0, Math.max(0, 1 - visibleFraction));
      tex.needsUpdate = true;

      onLoaded(tex, visibleFraction);
    },
    undefined,
    () => {
      // Fallback já está visível no Three.js caso a rede/imagem falhe
    }
  );

  return () => {
    cancelled = true;
  };
}

/**
 * Curva suave ping-pong com leve pausa no topo e na base para rolar prints reais no iPhone 3D.
 */
export function getSmoothPingPongScroll(
  elapsedSec: number,
  phaseOffset = 0,
  cycleSec = 18
): number {
  const t = ((elapsedSec / cycleSec) + phaseOffset) % 1;
  const cosine = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
  const clamped = Math.max(0, Math.min(1, (cosine - 0.08) / 0.84));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Textura procedural de titânio escovado anodizado para bumpMap/roughnessMap
 * das bordas e botões dos iPhones 3D.
 */
export function createBrushedTitaniumTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#A8A8A8';
  ctx.fillRect(0, 0, 256, 256);

  // Micro-estrias lineares determinísticas simulando aço/titânio escovado
  for (let i = 0; i < 420; i++) {
    const y = (i * 19.37) % 256;
    const x = (i * 47.13) % 256;
    const len = 36 + ((i * 29) % 140);
    const isLight = i % 2 === 0;
    ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = (i % 3 === 0 ? 1.4 : 0.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
    if (x + len > 256) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(x + len - 256, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sombra projetada suave em alpha para plano 3D atrás de cada iPhone
 * (esmaecimento completo até alpha 0 antes das bordas, sem recorte quadrado).
 */
export function createSoftPhoneShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 512);
  ctx.save();
  ctx.filter = 'blur(20px)';
  ctx.fillStyle = 'rgba(6, 8, 14, 0.78)';
  roundedRect(ctx, 44, 46, 168, 420, 36);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tela de bloqueio iOS luminosa para o iPhone 3D do Card 6 (Lembretes),
 * com horário 09:41 e Dynamic Island grande/nítida no topo.
 */
export function createRemindersLockScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 1170;
  const ctx = canvas.getContext('2d')!;

  // Wallpaper iOS aurora azul-gelo luminoso
  const bgGrad = ctx.createRadialGradient(120, 210, 40, 270, 520, 980);
  bgGrad.addColorStop(0, '#E0F2FE');
  bgGrad.addColorStop(0.38, '#93C5FD');
  bgGrad.addColorStop(0.68, '#60A5FA');
  bgGrad.addColorStop(1, '#1E3A5F');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Aura dourada quente suave no topo direito
  const warmGlow = ctx.createRadialGradient(420, 140, 20, 420, 140, 320);
  warmGlow.addColorStop(0, 'rgba(254, 243, 199, 0.72)');
  warmGlow.addColorStop(0.55, 'rgba(253, 186, 116, 0.42)');
  warmGlow.addColorStop(1, 'rgba(253, 186, 116, 0)');
  ctx.fillStyle = warmGlow;
  ctx.fillRect(0, 0, canvas.width, 520);

  // Aura celeste suave inferior esquerda
  const coolGlow = ctx.createRadialGradient(130, 540, 20, 130, 540, 340);
  coolGlow.addColorStop(0, 'rgba(186, 230, 253, 0.65)');
  coolGlow.addColorStop(0.6, 'rgba(56, 189, 248, 0.25)');
  coolGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = coolGlow;
  ctx.fillRect(0, 180, canvas.width, 640);

  // Horário iOS 09:41 à esquerda (Dynamic Island física já vem do modelo 3D — zero duplicação)
  ctx.fillStyle = '#0A0A0B';
  ctx.font = `700 28px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('09:41', 58, 52);

  // Barra de sinal + bateria no canto superior direito (corta fora no enquadramento da Imagem 3)
  ctx.fillStyle = '#0A0A0B';
  [10, 15, 20, 25].forEach((barH, idx) => {
    roundedRect(ctx, 412 + idx * 8, 62 - barH, 5, barH, 2);
    ctx.fill();
  });
  ctx.strokeStyle = 'rgba(10, 10, 11, 0.85)';
  ctx.lineWidth = 2.4;
  roundedRect(ctx, 456, 40, 38, 20, 5);
  ctx.stroke();
  roundedRect(ctx, 460, 44, 28, 12, 2);
  ctx.fillStyle = '#0A0A0B';
  ctx.fill();
  ctx.fillRect(496, 46, 3, 8);

  // Brilho suave de vidro sutil no canto superior direito da tela de bloqueio (sem avatares)
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}
