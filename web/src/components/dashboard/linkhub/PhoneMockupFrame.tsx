import React, { useEffect, useState } from 'react';
import { ExternalLink, Smartphone } from 'lucide-react';
import { LinkHubCanvas, LinkHubPageData } from '../../../pages/PublicLinkHubPage';

type PhoneModel = 'iphone16' | 'iphone16promax';

const DEVICE_SPECS: Record<PhoneModel, { label: string; width: number; height: number }> = {
  iphone16: { label: 'iPhone 16', width: 393, height: 852 },
  iphone16promax: { label: '16 Pro Max', width: 440, height: 956 }
};

interface PhoneMockupFrameProps {
  page: LinkHubPageData;
  publicUrl: string;
  activeBlockId?: string | null;
}

/**
 * Molde realista de smartphone com bordas ultrafinas (4-5px) e viewport 1:1 escalado
 * proporcionalmente para reproduzir com fidelidade exata a visualização em celular real.
 */
export const PhoneMockupFrame: React.FC<PhoneMockupFrameProps> = ({
  page,
  publicUrl,
  activeBlockId = null
}) => {
  const [device, setDevice] = useState<PhoneModel>('iphone16');
  const [scale, setScale] = useState(0.76);

  const spec = DEVICE_SPECS[device];

  useEffect(() => {
    function computeScale() {
      const availH = Math.max(520, window.innerHeight - 175);
      const maxFrameW = 356;
      const byH = availH / spec.height;
      const byW = maxFrameW / spec.width;
      setScale(Math.max(0.58, Math.min(0.84, Math.min(byH, byW))));
    }
    computeScale();
    window.addEventListener('resize', computeScale);
    return () => window.removeEventListener('resize', computeScale);
  }, [spec.width, spec.height]);

  const scaledW = Math.round(spec.width * scale);
  const scaledH = Math.round(spec.height * scale);
  const isLightPage = page.theme?.mode === 'light';

  return (
    <div className="flex flex-col items-center gap-3 w-full" data-testid="linkhub-phone-mockup">
      {/* Barra compacta de alternância de tela real + link ao vivo */}
      <div className="flex items-center justify-between gap-2 w-full max-w-[356px]">
        <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)]">
          {(Object.keys(DEVICE_SPECS) as PhoneModel[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setDevice(id)}
              className={`h-7 px-2.5 rounded-[9px] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                device === id
                  ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              <Smartphone className="w-3 h-3" />
              <span>{DEVICE_SPECS[id].label}</span>
            </button>
          ))}
        </div>

        <a
          href={publicUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="h-8 px-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors"
        >
          <span>Abrir</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Chassi fino realista do celular */}
      <div
        className="relative p-[5px] rounded-[40px] bg-gradient-to-b from-[#2B2B30] via-[#161619] to-[#232328] ring-1 ring-black/25 dark:ring-white/15 shadow-[0_24px_56px_rgba(0,0,0,0.34)]"
        style={{
          width: scaledW + 10,
          height: scaledH + 10
        }}
      >
        {/* Botões laterais sutis do chassi */}
        <span
          aria-hidden="true"
          className="absolute -left-[2.5px] top-[92px] w-[2.5px] h-7 rounded-l-sm bg-[#2E2E34]"
        />
        <span
          aria-hidden="true"
          className="absolute -left-[2.5px] top-[130px] w-[2.5px] h-11 rounded-l-sm bg-[#2E2E34]"
        />
        <span
          aria-hidden="true"
          className="absolute -right-[2.5px] top-[116px] w-[2.5px] h-14 rounded-r-sm bg-[#2E2E34]"
        />

        {/* Tela interna com proporção 1:1 escalada */}
        <div
          className="relative w-full h-full rounded-[35px] overflow-hidden"
          style={{ backgroundColor: page.theme?.bg || '#0E0C0B' }}
        >
          {/* Ilha dinâmica discreta flutuando no topo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-50 w-[72px] h-[18px] rounded-full bg-black/95 ring-1 ring-white/10"
          />

          {/* Viewport real (393x852 ou 440x956) escalado com fidelidade */}
          <div
            style={{
              width: spec.width,
              height: spec.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left'
            }}
            className="overflow-y-auto overflow-x-hidden nx-card-scroll"
          >
            <LinkHubCanvas page={page} previewMode activeBlockId={activeBlockId} />
          </div>

          {/* Barra home inferior estilo iOS */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 z-50 w-24 h-1 rounded-full ${
              isLightPage ? 'bg-black/25' : 'bg-white/30'
            }`}
          />
        </div>
      </div>

      <div className="text-[10.5px] text-[var(--nx-subtle)] tabular-data">
        Proporção fiel {spec.width} × {spec.height}px · Prévia ao vivo
      </div>
    </div>
  );
};

export default PhoneMockupFrame;
