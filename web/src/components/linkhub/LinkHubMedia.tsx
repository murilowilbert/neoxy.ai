import React, { useEffect, useRef, useState } from 'react';

const VIDEO_URL_RE = /\.(mp4|webm|mov|m4v|ogv)(?:[?#].*)?$/i;
const VIDEO_DATA_RE = /^data:video\//i;

export function isVideoMediaUrl(url?: string | null, mediaType?: string | null): boolean {
  if (String(mediaType || '').toLowerCase() === 'video') return true;
  const clean = String(url || '').trim();
  if (!clean) return false;
  return VIDEO_DATA_RE.test(clean) || VIDEO_URL_RE.test(clean);
}

export function resolveItemMedia(item: any): {
  src: string;
  poster?: string;
  isVideo: boolean;
} {
  const explicitVideo = String(item?.videoUrl || '').trim();
  const imageUrl = String(item?.imageUrl || '').trim();

  if (explicitVideo) {
    return {
      src: explicitVideo,
      poster: imageUrl && !isVideoMediaUrl(imageUrl) ? imageUrl : undefined,
      isVideo: true
    };
  }

  return {
    src: imageUrl,
    poster: undefined,
    isVideo: isVideoMediaUrl(imageUrl, item?.mediaType)
  };
}

interface LinkHubMediaProps {
  src?: string;
  poster?: string;
  isVideo?: boolean;
  mediaType?: string;
  alt?: string;
  active?: boolean;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'eager' | 'lazy';
  draggable?: boolean;
}

/**
 * Componente reutilizável de mídia (foto ou vídeo) para todos os blocos do Agregador de Links.
 * - Para imagens: renderiza `<img>` exatamente como antes.
 * - Para vídeos: renderiza `<video>` mudo, inline e em loop, pausando automaticamente
 *   quando o slide/card não está ativo ou sai da tela (zero desperdício de CPU/bateria).
 */
export const LinkHubMedia: React.FC<LinkHubMediaProps> = ({
  src = '',
  poster,
  isVideo,
  mediaType,
  alt = '',
  active = true,
  className = '',
  style,
  loading,
  draggable
}) => {
  const shouldRenderVideo = isVideo !== undefined ? isVideo : isVideoMediaUrl(src, mediaType);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    if (!shouldRenderVideo) return;
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shouldRenderVideo]);

  useEffect(() => {
    if (!shouldRenderVideo) return;
    const el = videoRef.current;
    if (!el) return;

    if (active && inView) {
      el.play().catch(() => {
        // Navegadores podem adiar autoplay até interação do usuário; poster/primeiro frame segue visível.
      });
    } else {
      el.pause();
      if (!active && el.currentTime > 0) {
        try {
          el.currentTime = 0;
        } catch {
          // noop
        }
      }
    }
  }, [shouldRenderVideo, active, inView, src]);

  if (!shouldRenderVideo) {
    return (
      <img
        src={src}
        alt={alt}
        loading={loading}
        draggable={draggable}
        style={style}
        className={className}
      />
    );
  }

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster || undefined}
      muted
      loop
      playsInline
      autoPlay={active}
      preload={active ? 'auto' : 'metadata'}
      disablePictureInPicture
      controlsList="nodownload noplaybackrate"
      aria-label={alt || undefined}
      draggable={draggable}
      style={style}
      className={className}
    />
  );
};

export default LinkHubMedia;
