/*
3D Model Attribution:
Auto-generated structure adapted from pmndrs/gltfjsx & adrianhajdin/iphone (MIT)
Author: polyman (https://sketchfab.com/Polyman_3D)
License: CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
Source: https://sketchfab.com/3d-models/apple-iphone-15-pro-max-black-df17520841214c1792fb8a44c6783ee7
Title: Apple iPhone 15 Pro Max
*/

import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import {
  createBrushedTitaniumTexture,
  createSoftPhoneShadowTexture
} from '../bento-grid/bentoTextures';

export interface WhatsAppScreenData {
  contactName: string;
  statusText: string;
  today: string;
  inputPlaceholder: string;
  activeStep: number;
  messages: {
    user1Caption: string;
    user1Time: string;
    bot1Text: string;
    bot1Time: string;
    user2Text: string;
    user2Time: string;
    bot2Text: string;
    bot2Time: string;
  };
}

const PRODUCT_PHOTO_URL =
  'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=480&q=80';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: number | [number, number, number, number]
) {
  const [tl, tr, br, bl] = Array.isArray(radii)
    ? radii
    : [radii, radii, radii, radii];
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawDoubleCheck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Primeiro check
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 5, y + 5);
  ctx.lineTo(x + 14, y - 6);
  ctx.stroke();

  // Segundo check
  ctx.beginPath();
  ctx.moveTo(x + 6, y);
  ctx.lineTo(x + 11, y + 5);
  ctx.lineTo(x + 20, y - 6);
  ctx.stroke();
  ctx.restore();
}

function renderWhatsAppCanvas(
  canvas: HTMLCanvasElement,
  data: WhatsAppScreenData,
  productImg: HTMLImageElement | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const fontStack = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  // Fundo escuro autêntico do WhatsApp
  ctx.fillStyle = '#0B141A';
  ctx.fillRect(0, 0, W, H);

  // Textura sutil de pontos do papel de parede do WhatsApp
  ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
  for (let gx = 20; gx < W; gx += 44) {
    for (let gy = 210; gy < H - 135; gy += 44) {
      ctx.beginPath();
      ctx.arc(gx + ((gy / 44) % 2 === 0 ? 0 : 22), gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Topo iOS + Cabeçalho WhatsApp
  ctx.fillStyle = '#1F2C34';
  ctx.fillRect(0, 0, W, 214);

  // Barra de status iOS (ao redor da Dynamic Island)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 26px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('14:33', 52, 58);

  // Dynamic Island
  drawRoundedRect(ctx, W / 2 - 104, 32, 208, 52, 26);
  ctx.fillStyle = '#000000';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W / 2 + 64, 58, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#121826';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W / 2 + 67, 55, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#2B3F6B';
  ctx.fill();

  // Ícones de sinal, Wi-Fi e bateria à direita
  const rx = W - 160;
  ctx.fillStyle = '#FFFFFF';
  [10, 15, 20, 25].forEach((barH, idx) => {
    drawRoundedRect(ctx, rx + idx * 10, 68 - barH, 6, barH, 2);
    ctx.fill();
  });
  // Bateria
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2.6;
  drawRoundedRect(ctx, rx + 56, 46, 48, 24, 6);
  ctx.stroke();
  drawRoundedRect(ctx, rx + 61, 51, 36, 14, 3);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.fillRect(rx + 106, 53, 4, 10);

  // Seta voltar (<)
  ctx.strokeStyle = '#00A884';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(54, 134);
  ctx.lineTo(38, 150);
  ctx.lineTo(54, 166);
  ctx.stroke();

  // Avatar circular FM
  ctx.beginPath();
  ctx.arc(110, 150, 36, 0, Math.PI * 2);
  ctx.fillStyle = '#2A3942';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#E9EDEF';
  ctx.font = `700 26px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText('FM', 110, 152);

  // Nome do contato e status
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 30px ${fontStack}`;
  ctx.fillText(data.contactName, 164, 136);
  ctx.fillStyle = '#8696A0';
  ctx.font = `400 22px ${fontStack}`;
  ctx.fillText(data.statusText, 164, 170);

  // Ícones de vídeo e telefone à direita do cabeçalho
  ctx.strokeStyle = '#00A884';
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, W - 150, 136, 34, 26, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W - 116, 145);
  ctx.lineTo(W - 102, 138);
  ctx.lineTo(W - 102, 160);
  ctx.lineTo(W - 116, 153);
  ctx.stroke();

  // Telefone
  ctx.beginPath();
  ctx.arc(W - 58, 149, 14, 0.2 * Math.PI, 1.35 * Math.PI);
  ctx.stroke();

  // Linha divisória do cabeçalho
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 213, W, 1.5);

  // Pill "Hoje"
  ctx.font = `500 21px ${fontStack}`;
  const todayW = Math.max(104, ctx.measureText(data.today).width + 40);
  drawRoundedRect(ctx, (W - todayW) / 2, 236, todayW, 38, 12);
  ctx.fillStyle = '#182229';
  ctx.fill();
  ctx.fillStyle = '#8696A0';
  ctx.textAlign = 'center';
  ctx.fillText(data.today, W / 2, 256);

  let cursorY = 300;
  const sidePad = 30;
  const maxBubbleW = W * 0.78;
  const msgFont = `400 25px ${fontStack}`;
  const lineH = 34;

  // --- MENSAGEM 1 (Cliente envia foto + texto) ---
  {
    ctx.font = msgFont;
    const padX = 18;
    const imgH = 210;
    const bubbleW = Math.min(maxBubbleW, 560);
    const lines = wrapText(ctx, data.messages.user1Caption, bubbleW - padX * 2);
    const bubbleH = 14 + imgH + 16 + lines.length * lineH + 36;
    const bx = W - sidePad - bubbleW;

    drawRoundedRect(ctx, bx, cursorY, bubbleW, bubbleH, [20, 4, 20, 20]);
    ctx.fillStyle = '#005C4B';
    ctx.fill();

    // Foto do produto com borda arredondada
    ctx.save();
    drawRoundedRect(ctx, bx + 12, cursorY + 12, bubbleW - 24, imgH, 14);
    ctx.clip();
    if (productImg && productImg.complete && productImg.naturalWidth > 0) {
      const iw = productImg.naturalWidth;
      const ih = productImg.naturalHeight;
      const boxW = bubbleW - 24;
      const scale = Math.max(boxW / iw, imgH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(
        productImg,
        bx + 12 + (boxW - dw) / 2,
        cursorY + 12 + (imgH - dh) / 2,
        dw,
        dh
      );
    } else {
      const grad = ctx.createLinearGradient(bx + 12, cursorY + 12, bx + bubbleW - 12, cursorY + 12 + imgH);
      grad.addColorStop(0, '#184A40');
      grad.addColorStop(1, '#0F2E28');
      ctx.fillStyle = grad;
      ctx.fillRect(bx + 12, cursorY + 12, bubbleW - 24, imgH);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(bx + bubbleW / 2, cursorY + 12 + imgH / 2, 42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Legenda
    ctx.fillStyle = '#E9EDEF';
    ctx.font = msgFont;
    ctx.textAlign = 'left';
    let ty = cursorY + 12 + imgH + 30;
    for (const l of lines) {
      ctx.fillText(l, bx + padX, ty);
      ty += lineH;
    }

    // Horário + check azul
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `400 19px ${fontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(data.messages.user1Time, bx + bubbleW - 44, cursorY + bubbleH - 18);
    drawDoubleCheck(ctx, bx + bubbleW - 38, cursorY + bubbleH - 18, '#53BDEB');

    cursorY += bubbleH + 22;
  }

  // Helper para bolhas de texto
  const drawBubble = (
    text: string,
    time: string,
    isUser: boolean,
    visible: boolean
  ) => {
    if (!visible) return;
    ctx.font = msgFont;
    const padX = 22;
    const padY = 18;
    const lines = wrapText(ctx, text, maxBubbleW - padX * 2);
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bubbleW = Math.min(maxBubbleW, Math.max(maxLineW + padX * 2 + 12, 220));
    const bubbleH = padY * 2 + lines.length * lineH + 22;
    const bx = isUser ? W - sidePad - bubbleW : sidePad;

    drawRoundedRect(
      ctx,
      bx,
      cursorY,
      bubbleW,
      bubbleH,
      isUser ? [20, 4, 20, 20] : [4, 20, 20, 20]
    );
    ctx.fillStyle = isUser ? '#005C4B' : '#202C33';
    ctx.fill();

    ctx.fillStyle = '#E9EDEF';
    ctx.font = msgFont;
    ctx.textAlign = 'left';
    let ty = cursorY + padY + 16;
    for (const l of lines) {
      ctx.fillText(l, bx + padX, ty);
      ty += lineH;
    }

    ctx.fillStyle = isUser ? 'rgba(255,255,255,0.68)' : '#8696A0';
    ctx.font = `400 19px ${fontStack}`;
    ctx.textAlign = 'right';
    if (isUser) {
      ctx.fillText(time, bx + bubbleW - 44, cursorY + bubbleH - 16);
      drawDoubleCheck(ctx, bx + bubbleW - 38, cursorY + bubbleH - 16, '#53BDEB');
    } else {
      ctx.fillText(time, bx + bubbleW - 18, cursorY + bubbleH - 16);
    }

    cursorY += bubbleH + 22;
  };

  drawBubble(data.messages.bot1Text, data.messages.bot1Time, false, data.activeStep >= 1);
  drawBubble(data.messages.user2Text, data.messages.user2Time, true, data.activeStep >= 2);
  drawBubble(data.messages.bot2Text, data.messages.bot2Time, false, data.activeStep >= 3);

  // --- BARRA INFERIOR AUTÊNTICA DO WHATSAPP iOS ---
  const barY = H - 146;
  ctx.fillStyle = '#1F2C34';
  ctx.fillRect(0, barY, W, 146);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(0, barY, W, 1.5);

  // Botão "+"
  ctx.strokeStyle = '#00A884';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, barY + 46);
  ctx.lineTo(72, barY + 46);
  ctx.moveTo(59, barY + 33);
  ctx.lineTo(59, barY + 59);
  ctx.stroke();

  // Campo de entrada pill "Mensagem"
  drawRoundedRect(ctx, 96, barY + 20, W - 260, 56, 28);
  ctx.fillStyle = '#2A3942';
  ctx.fill();
  ctx.fillStyle = '#8696A0';
  ctx.font = `400 24px ${fontStack}`;
  ctx.textAlign = 'left';
  ctx.fillText(data.inputPlaceholder, 124, barY + 49);

  // Ícone Câmera
  ctx.strokeStyle = '#8696A0';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, W - 144, barY + 34, 34, 24, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 127, barY + 46, 6, 0, Math.PI * 2);
  ctx.stroke();

  // Botão Microfone verde WhatsApp
  ctx.beginPath();
  ctx.arc(W - 58, barY + 48, 28, 0, Math.PI * 2);
  ctx.fillStyle = '#00A884';
  ctx.fill();
  ctx.strokeStyle = '#0B141A';
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, W - 64, barY + 34, 12, 18, 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 58, barY + 48, 10, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  // Home indicator iOS
  drawRoundedRect(ctx, W / 2 - 115, H - 30, 230, 8, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.fill();
}

interface IPhone15ProModelProps {
  scrollValueRef: React.MutableRefObject<number>;
  screenData: WhatsAppScreenData;
}

export const IPhone15ProModel: React.FC<IPhone15ProModelProps> = ({
  scrollValueRef,
  screenData
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const { nodes, materials } = useGLTF('/models/iphone.glb', '/draco/') as any;

  // Canvas Retina 2x (720 x 1556, proporção exata da tela do iPhone 15 Pro Max)
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 720;
    c.height = 1556;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.flipY = true;
    tex.needsUpdate = true;
    return { canvas: c, texture: tex };
  }, []);

  const productImgRef = useRef<HTMLImageElement | null>(null);
  const screenDataRef = useRef(screenData);
  screenDataRef.current = screenData;

  // Carrega a foto do produto uma única vez com CORS limpo
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      productImgRef.current = img;
      renderWhatsAppCanvas(canvas, screenDataRef.current, img);
      texture.needsUpdate = true;
    };
    img.src = PRODUCT_PHOTO_URL;
  }, [canvas, texture]);

  // Redesenha a tela do WhatsApp sempre que o passo ou idioma muda
  useEffect(() => {
    renderWhatsAppCanvas(canvas, screenData, productImgRef.current);
    texture.needsUpdate = true;
  }, [canvas, texture, screenData]);

  // Limpa textura ao desmontar
  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  // Acabamento Titânio Natural elegante no chassi (mantendo materiais de lente/vidro intactos)
  useEffect(() => {
    const locked = new Set([
      'zFdeDaGNRwzccye',
      'ujsvqBWRMnqdwPx',
      'hUlRcbieVuIiOXG',
      'jlzuBkUzuJqgiAK',
      'xNrofRCqOXXHVZt',
      'pIJKfZsazmcpEiU'
    ]);
    Object.entries(materials).forEach(([name, mat]: [string, any]) => {
      if (!locked.has(name) && mat?.color) {
        mat.color = new THREE.Color('#8F8A81');
        if (typeof mat.metalness === 'number') {
          mat.metalness = Math.max(mat.metalness, 0.72);
        }
        if (typeof mat.roughness === 'number') {
          mat.roughness = Math.min(mat.roughness, 0.34);
        }
        mat.needsUpdate = true;
      }
    });
  }, [materials]);

  // Rotação 3D fluida conduzida pelo scroll (tela virada para o visitante com ângulo 3D real)
  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const p = scrollValueRef.current;
    const t = state.clock.getElapsedTime();

    // No GLB original a tela aponta para -Z, portanto Math.PI deixa a tela de frente (+Z)
    const targetRotY = Math.PI - 0.38 + p * 0.28;
    const targetRotX = 0.06 - p * 0.04 + Math.sin(t * 0.9) * 0.012;
    const targetRotZ = -0.025 + p * 0.025;
    const targetPosY = 0.08 + Math.sin(t * 1.1) * 0.032;

    const damp = 1 - Math.exp(-delta * 6.5);
    g.rotation.y += (targetRotY - g.rotation.y) * damp;
    g.rotation.x += (targetRotX - g.rotation.x) * damp;
    g.rotation.z += (targetRotZ - g.rotation.z) * damp;
    g.position.y += (targetPosY - g.position.y) * damp;
  });

  return (
    <group
      ref={groupRef}
      position={[0, 0.08, 0]}
      rotation={[0.06, Math.PI - 0.38, -0.025]}
      scale={28.5}
      dispose={null}
    >
      <mesh castShadow receiveShadow geometry={nodes.ttmRoLdJipiIOmf.geometry} material={materials.hUlRcbieVuIiOXG} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.DjsDkGiopeiEJZK.geometry} material={materials.PaletteMaterial001} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.buRWvyqhBBgcJFo.geometry} material={materials.PaletteMaterial002} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.MrMmlCAsAxJpYqQ_0.geometry} material={materials.dxCVrUCvYhjVxqy} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.wqbHSzWaUxBCwxY_0.geometry} material={materials.MHFGNLrDQbTNima} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.QvGDcbDApaGssma.geometry} material={materials.kUhjpatHUvkBwfM} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.vFwJFNASGvEHWhs.geometry} material={materials.RJoymvEsaIItifI} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.evAxFwhaQUwXuua.geometry} material={materials.KSIxMqttXxxmOYl} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.USxQiqZgxHbRvqB.geometry} material={materials.mcPrzcBUcdqUybC} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.TvgBVmqNmSrFVfW.geometry} material={materials.pIhYLPqiSQOZTjn} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.GuYJryuYunhpphO.geometry} material={materials.eShKpuMNVJTRrgg} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.pvdHknDTGDzVpwc.geometry} material={materials.xdyiJLYTYRfJffH} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.CfghdUoyzvwzIum.geometry} material={materials.jpGaQNgTtEGkTfo} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.DjdhycfQYjKMDyn.geometry} material={materials.ujsvqBWRMnqdwPx} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.usFLmqcyrnltBUr.geometry} material={materials.sxNzrmuTqVeaXdg} scale={0.01} />

      {/* Malha exata da tela OLED com textura dinâmica Retina do WhatsApp + brilho real de vidro */}
      <mesh castShadow receiveShadow geometry={nodes.xXDHkMplTIDAXLN.geometry} scale={0.01}>
        <meshPhysicalMaterial
          map={texture}
          emissiveMap={texture}
          emissive="#ffffff"
          emissiveIntensity={0.62}
          roughness={0.14}
          metalness={0.04}
          clearcoat={1}
          clearcoatRoughness={0.06}
          toneMapped={false}
        />
      </mesh>

      <mesh castShadow receiveShadow geometry={nodes.vELORlCJixqPHsZ.geometry} material={materials.zFdeDaGNRwzccye} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.EbQGKrWAqhBHiMv.geometry} material={materials.TBLSREBUyLMVtJa} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.EddVrWkqZTlvmci.geometry} material={materials.xNrofRCqOXXHVZt} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.KSWlaxBcnPDpFCs.geometry} material={materials.yQQySPTfbEJufve} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.TakBsdEjEytCAMK.geometry} material={materials.PaletteMaterial003} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.IykfmVvLplTsTEW.geometry} material={materials.PaletteMaterial004} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.wLfSXtbwRlBrwof.geometry} material={materials.oZRkkORNzkufnGD} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.WJwwVjsahIXbJpU.geometry} material={materials.yhcAXNGcJWCqtIS} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.YfrJNXgMvGOAfzz.geometry} material={materials.bCgzXjHOanGdTFV} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.DCLCbjzqejuvsqH.geometry} material={materials.vhaEJjZoqGtyLdo} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.CdalkzDVnwgdEhS.geometry} material={materials.jlzuBkUzuJqgiAK} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.NtjcIgolNGgYlCg.geometry} material={materials.PpwUTnTFZJXxCoE} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.pXBNoLiaMwsDHRF.geometry} material={materials.yiDkEwDSyEhavuP} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.IkoiNqATMVoZFKD.geometry} material={materials.hiVunnLeAHkwGEo} scale={0.01} />
      <mesh castShadow receiveShadow geometry={nodes.rqgRAGHOwnuBypi.geometry} material={materials.HGhEhpqSBZRnjHC} scale={0.01} />
    </group>
  );
};

export interface IPhone15ProMeshProps {
  texture: THREE.Texture;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  chassisColor?: string;
  lightFrame?: boolean;
  screenGloss?: boolean;
  shadowOffset?: [number, number, number];
  shadowOpacity?: number;
  children?: React.ReactNode;
}

let sharedLightFrameTextures: {
  brushedTex: THREE.CanvasTexture;
  softShadowTex: THREE.CanvasTexture;
} | null = null;

function getSharedLightFrameTextures() {
  if (!sharedLightFrameTextures) {
    sharedLightFrameTextures = {
      brushedTex: createBrushedTitaniumTexture(),
      softShadowTex: createSoftPhoneShadowTexture()
    };
  }
  return sharedLightFrameTextures;
}

/**
 * Malha reutilizável do iPhone 15 Pro Max em Three.js (/models/iphone.glb).
 * Aceita qualquer CanvasTexture na tela OLED + filhos 3D (como balões flutuantes no eixo Z).
 */
export const IPhone15ProMesh: React.FC<IPhone15ProMeshProps> = ({
  texture,
  position = [0, 0, 0],
  rotation = [0, Math.PI, 0],
  scale = 26,
  chassisColor = '#8F8A81',
  lightFrame = false,
  screenGloss = false,
  shadowOffset = [-0.014, -0.006, 0.011],
  shadowOpacity = 0.68,
  children
}) => {
  const { nodes, materials } = useGLTF('/models/iphone.glb', '/draco/') as any;

  const { brushedTex, softShadowTex } = useMemo(() => {
    if (!lightFrame) {
      return { brushedTex: null, softShadowTex: null };
    }
    return getSharedLightFrameTextures();
  }, [lightFrame]);

  const { silverFrameMat, silverButtonMat, thinBlackBezelMat } = useMemo(
    () => ({
      silverFrameMat: new THREE.MeshStandardMaterial({
        color: chassisColor,
        metalness: 0.62,
        roughness: 0.34,
        roughnessMap: brushedTex,
        bumpMap: brushedTex,
        bumpScale: 0.0012,
        envMapIntensity: 1.15
      }),
      silverButtonMat: new THREE.MeshStandardMaterial({
        color: '#BFC8BF',
        metalness: 0.68,
        roughness: 0.28,
        roughnessMap: brushedTex,
        bumpMap: brushedTex,
        bumpScale: 0.001,
        envMapIntensity: 1.2
      }),
      thinBlackBezelMat: new THREE.MeshStandardMaterial({
        color: '#09090B',
        metalness: 0.14,
        roughness: 0.16
      })
    }),
    [chassisColor, brushedTex]
  );

  useEffect(() => {
    return () => {
      silverFrameMat.dispose();
      silverButtonMat.dispose();
      thinBlackBezelMat.dispose();
    };
  }, [silverFrameMat, silverButtonMat, thinBlackBezelMat]);

  useEffect(() => {
    if (lightFrame) return;
    const locked = new Set([
      'zFdeDaGNRwzccye',
      'ujsvqBWRMnqdwPx',
      'hUlRcbieVuIiOXG',
      'jlzuBkUzuJqgiAK',
      'xNrofRCqOXXHVZt',
      'pIJKfZsazmcpEiU'
    ]);
    Object.entries(materials).forEach(([name, mat]: [string, any]) => {
      if (!locked.has(name) && mat?.color) {
        mat.color = new THREE.Color(chassisColor);
        if (typeof mat.metalness === 'number') {
          mat.metalness = Math.max(mat.metalness, 0.72);
        }
        if (typeof mat.roughness === 'number') {
          mat.roughness = Math.min(mat.roughness, 0.34);
        }
        mat.needsUpdate = true;
      }
    });
  }, [materials, chassisColor, lightFrame]);

  return (
    <group position={position} rotation={rotation} scale={scale} dispose={null}>
      <mesh geometry={nodes.ttmRoLdJipiIOmf.geometry} material={lightFrame ? thinBlackBezelMat : materials.hUlRcbieVuIiOXG} scale={0.01} />
      <mesh geometry={nodes.DjsDkGiopeiEJZK.geometry} material={lightFrame ? silverFrameMat : materials.PaletteMaterial001} scale={0.01} />
      <mesh geometry={nodes.buRWvyqhBBgcJFo.geometry} material={lightFrame ? silverFrameMat : materials.PaletteMaterial002} scale={0.01} />
      <mesh geometry={nodes.MrMmlCAsAxJpYqQ_0.geometry} material={lightFrame ? silverFrameMat : materials.dxCVrUCvYhjVxqy} scale={0.01} />
      <mesh geometry={nodes.wqbHSzWaUxBCwxY_0.geometry} material={lightFrame ? silverFrameMat : materials.MHFGNLrDQbTNima} scale={0.01} />
      <mesh geometry={nodes.QvGDcbDApaGssma.geometry} material={lightFrame ? silverFrameMat : materials.kUhjpatHUvkBwfM} scale={0.01} />
      <mesh geometry={nodes.vFwJFNASGvEHWhs.geometry} material={lightFrame ? silverFrameMat : materials.RJoymvEsaIItifI} scale={0.01} />
      <mesh geometry={nodes.evAxFwhaQUwXuua.geometry} material={lightFrame ? silverFrameMat : materials.KSIxMqttXxxmOYl} scale={0.01} />
      <mesh geometry={nodes.USxQiqZgxHbRvqB.geometry} material={lightFrame ? silverButtonMat : materials.mcPrzcBUcdqUybC} scale={0.01} />
      <mesh geometry={nodes.TvgBVmqNmSrFVfW.geometry} material={lightFrame ? silverFrameMat : materials.pIhYLPqiSQOZTjn} scale={0.01} />
      <mesh geometry={nodes.GuYJryuYunhpphO.geometry} material={lightFrame ? silverFrameMat : materials.eShKpuMNVJTRrgg} scale={0.01} />
      <mesh geometry={nodes.pvdHknDTGDzVpwc.geometry} material={lightFrame ? silverFrameMat : materials.xdyiJLYTYRfJffH} scale={0.01} />
      <mesh geometry={nodes.CfghdUoyzvwzIum.geometry} material={lightFrame ? silverButtonMat : materials.jpGaQNgTtEGkTfo} scale={0.01} />
      <mesh geometry={nodes.DjdhycfQYjKMDyn.geometry} material={lightFrame ? thinBlackBezelMat : materials.ujsvqBWRMnqdwPx} scale={0.01} />
      <mesh geometry={nodes.usFLmqcyrnltBUr.geometry} material={lightFrame ? silverFrameMat : materials.sxNzrmuTqVeaXdg} scale={0.01} />

      <mesh geometry={nodes.xXDHkMplTIDAXLN.geometry} scale={0.01}>
        {lightFrame ? (
          <meshPhysicalMaterial
            color="#000000"
            emissiveMap={texture}
            emissive="#ffffff"
            emissiveIntensity={1.0}
            roughness={screenGloss ? 0.09 : 0.22}
            metalness={screenGloss ? 0.05 : 0.04}
            clearcoat={screenGloss ? 0.95 : 0.48}
            clearcoatRoughness={screenGloss ? 0.06 : 0.22}
            reflectivity={screenGloss ? 0.92 : 0.5}
            envMapIntensity={screenGloss ? 0.95 : 0.30}
            toneMapped={false}
          />
        ) : (
          <meshPhysicalMaterial
            map={texture}
            emissiveMap={texture}
            emissive="#ffffff"
            emissiveIntensity={0.68}
            roughness={0.14}
            metalness={0.04}
            clearcoat={1}
            clearcoatRoughness={0.06}
            toneMapped={false}
          />
        )}
      </mesh>

      <mesh geometry={nodes.vELORlCJixqPHsZ.geometry} material={lightFrame ? thinBlackBezelMat : materials.zFdeDaGNRwzccye} scale={0.01} />
      <mesh geometry={nodes.EbQGKrWAqhBHiMv.geometry} material={lightFrame ? silverFrameMat : materials.TBLSREBUyLMVtJa} scale={0.01} />
      <mesh geometry={nodes.EddVrWkqZTlvmci.geometry} material={lightFrame ? thinBlackBezelMat : materials.xNrofRCqOXXHVZt} scale={0.01} />
      <mesh geometry={nodes.KSWlaxBcnPDpFCs.geometry} material={lightFrame ? silverFrameMat : materials.yQQySPTfbEJufve} scale={0.01} />
      <mesh geometry={nodes.TakBsdEjEytCAMK.geometry} material={lightFrame ? silverFrameMat : materials.PaletteMaterial003} scale={0.01} />
      <mesh geometry={nodes.IykfmVvLplTsTEW.geometry} material={lightFrame ? silverFrameMat : materials.PaletteMaterial004} scale={0.01} />
      <mesh geometry={nodes.wLfSXtbwRlBrwof.geometry} material={lightFrame ? silverFrameMat : materials.oZRkkORNzkufnGD} scale={0.01} />
      <mesh geometry={nodes.WJwwVjsahIXbJpU.geometry} material={lightFrame ? silverFrameMat : materials.yhcAXNGcJWCqtIS} scale={0.01} />
      <mesh geometry={nodes.YfrJNXgMvGOAfzz.geometry} material={lightFrame ? silverFrameMat : materials.bCgzXjHOanGdTFV} scale={0.01} />
      <mesh geometry={nodes.DCLCbjzqejuvsqH.geometry} material={lightFrame ? silverFrameMat : materials.vhaEJjZoqGtyLdo} scale={0.01} />
      <mesh geometry={nodes.CdalkzDVnwgdEhS.geometry} material={lightFrame ? thinBlackBezelMat : materials.jlzuBkUzuJqgiAK} scale={0.01} />
      <mesh geometry={nodes.NtjcIgolNGgYlCg.geometry} material={lightFrame ? silverFrameMat : materials.PpwUTnTFZJXxCoE} scale={0.01} />
      <mesh geometry={nodes.pXBNoLiaMwsDHRF.geometry} material={lightFrame ? silverFrameMat : materials.yiDkEwDSyEhavuP} scale={0.01} />
      <mesh geometry={nodes.IkoiNqATMVoZFKD.geometry} material={lightFrame ? silverFrameMat : materials.hiVunnLeAHkwGEo} scale={0.01} />
      <mesh geometry={nodes.rqgRAGHOwnuBypi.geometry} material={lightFrame ? silverButtonMat : materials.HGhEhpqSBZRnjHC} scale={0.01} />
      {lightFrame && softShadowTex && (
        <mesh position={shadowOffset} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.100, 0.190]} />
          <meshBasicMaterial
            map={softShadowTex}
            transparent
            opacity={shadowOpacity}
            depthWrite={false}
          />
        </mesh>
      )}
      {children}
    </group>
  );
};

useGLTF.preload('/models/iphone.glb', '/draco/');

export default IPhone15ProModel;
