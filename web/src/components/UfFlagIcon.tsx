import React, { useId } from 'react';

export interface BrazilStateInfo {
  uf: string;
  name: string;
}

export const BRAZIL_STATES: BrazilStateInfo[] = [
  { uf: 'AC', name: 'Acre' },
  { uf: 'AL', name: 'Alagoas' },
  { uf: 'AP', name: 'Amapá' },
  { uf: 'AM', name: 'Amazonas' },
  { uf: 'BA', name: 'Bahia' },
  { uf: 'CE', name: 'Ceará' },
  { uf: 'DF', name: 'Distrito Federal' },
  { uf: 'ES', name: 'Espírito Santo' },
  { uf: 'GO', name: 'Goiás' },
  { uf: 'MA', name: 'Maranhão' },
  { uf: 'MT', name: 'Mato Grosso' },
  { uf: 'MS', name: 'Mato Grosso do Sul' },
  { uf: 'MG', name: 'Minas Gerais' },
  { uf: 'PA', name: 'Pará' },
  { uf: 'PB', name: 'Paraíba' },
  { uf: 'PR', name: 'Paraná' },
  { uf: 'PE', name: 'Pernambuco' },
  { uf: 'PI', name: 'Piauí' },
  { uf: 'RJ', name: 'Rio de Janeiro' },
  { uf: 'RN', name: 'Rio Grande do Norte' },
  { uf: 'RS', name: 'Rio Grande do Sul' },
  { uf: 'RO', name: 'Rondônia' },
  { uf: 'RR', name: 'Roraima' },
  { uf: 'SC', name: 'Santa Catarina' },
  { uf: 'SP', name: 'São Paulo' },
  { uf: 'SE', name: 'Sergipe' },
  { uf: 'TO', name: 'Tocantins' }
];

/**
 * Bandeira circular minimalista em SVG para cada uma das 27 unidades federativas do Brasil,
 * seguindo a mesma estética limpa do FlagCircleIcon (LanguageToggle).
 */
export const UfFlagIcon: React.FC<{ uf: string; className?: string }> = ({
  uf,
  className = 'w-4 h-4'
}) => {
  const code = String(uf || '').toUpperCase();
  const uid = useId().replace(/:/g, '');
  const clipId = `uf-flag-${code}-${uid}`;

  const renderFlagGraphic = () => {
    switch (code) {
      case 'RS': // Verde, vermelho e amarelo em diagonal
        return (
          <>
            <rect width="24" height="24" fill="#DC2626" />
            <polygon points="0,0 18,0 0,18" fill="#009B3A" />
            <polygon points="24,24 6,24 24,6" fill="#FACC15" />
            <circle cx="12" cy="12" r="3" fill="#FFFFFF" opacity="0.9" />
          </>
        );
      case 'SC': // Listras vermelho-branco-vermelho + losango verde
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <rect y="0" width="24" height="7" fill="#DC2626" />
            <rect y="17" width="24" height="7" fill="#DC2626" />
            <polygon points="12,5 19,12 12,19 5,12" fill="#16A34A" />
            <circle cx="12" cy="12" r="2.2" fill="#FACC15" />
          </>
        );
      case 'PR': // Verde com faixa diagonal branca e esfera azul
        return (
          <>
            <rect width="24" height="24" fill="#009B3A" />
            <polygon points="0,4 8,0 24,16 16,24" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="4.5" fill="#1D4ED8" />
          </>
        );
      case 'SP': // Listras preto/branco + cantão vermelho com disco branco
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            {[0, 4, 8, 12, 16, 20].map((y) => (
              <rect key={y} y={y} width="24" height="2" fill="#18181B" />
            ))}
            <rect width="12" height="11" fill="#DC2626" />
            <circle cx="6" cy="5.5" r="3" fill="#FFFFFF" />
          </>
        );
      case 'RJ': // Quartéis branco e azul celeste
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <rect x="12" y="0" width="12" height="12" fill="#38BDF8" />
            <rect x="0" y="12" width="12" height="12" fill="#38BDF8" />
            <circle cx="12" cy="12" r="2.5" fill="#1D4ED8" />
          </>
        );
      case 'MG': // Fundo branco + triângulo vermelho central
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <polygon points="12,5 19,18 5,18" fill="#DC2626" />
          </>
        );
      case 'ES': // Listras azul celeste, branco e rosa
        return (
          <>
            <rect y="0" width="24" height="8" fill="#38BDF8" />
            <rect y="8" width="24" height="8" fill="#FFFFFF" />
            <rect y="16" width="24" height="8" fill="#F472B6" />
          </>
        );
      case 'BA': // Listras branco/vermelho + cantão azul com triângulo branco
        return (
          <>
            <rect y="0" width="24" height="6" fill="#FFFFFF" />
            <rect y="6" width="24" height="6" fill="#DC2626" />
            <rect y="12" width="24" height="6" fill="#FFFFFF" />
            <rect y="18" width="24" height="6" fill="#DC2626" />
            <rect width="11" height="12" fill="#1D4ED8" />
            <polygon points="5.5,2.5 9.2,9.5 1.8,9.5" fill="#FFFFFF" />
          </>
        );
      case 'PE': // Azul superior + arco-íris + branco inferior com cruz vermelha
        return (
          <>
            <rect y="0" width="24" height="15" fill="#1D4ED8" />
            <rect y="15" width="24" height="9" fill="#FFFFFF" />
            <path d="M2,15 A10,10 0 0,1 22,15" fill="none" stroke="#DC2626" strokeWidth="2.2" />
            <path d="M5,15 A7,7 0 0,1 19,15" fill="none" stroke="#FACC15" strokeWidth="2" />
            <path d="M8,15 A4,4 0 0,1 16,15" fill="none" stroke="#16A34A" strokeWidth="1.8" />
            <rect x="11.2" y="17" width="1.6" height="5" fill="#DC2626" />
            <rect x="9.5" y="18.7" width="5" height="1.6" fill="#DC2626" />
          </>
        );
      case 'CE': // Verde com losango amarelo e brasão branco
        return (
          <>
            <rect width="24" height="24" fill="#009B3A" />
            <polygon points="12,3 21,12 12,21 3,12" fill="#FACC15" />
            <circle cx="12" cy="12" r="4" fill="#FFFFFF" />
          </>
        );
      case 'DF': // Branco com quadrado verde e cruz amarela
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <rect x="6" y="6" width="12" height="12" rx="1" fill="#009B3A" />
            <rect x="11" y="7.5" width="2" height="9" fill="#FACC15" />
            <rect x="7.5" y="11" width="9" height="2" fill="#FACC15" />
          </>
        );
      case 'GO': // Listras verde/amarelo + cantão azul
        return (
          <>
            <rect width="24" height="24" fill="#FACC15" />
            {[0, 6, 12, 18].map((y) => (
              <rect key={y} y={y} width="24" height="3" fill="#009B3A" />
            ))}
            <rect width="11" height="12" fill="#1D4ED8" />
            <circle cx="5.5" cy="6" r="1.4" fill="#FFFFFF" />
          </>
        );
      case 'MT': // Azul, losango branco, esfera verde e estrela amarela
        return (
          <>
            <rect width="24" height="24" fill="#1D4ED8" />
            <polygon points="12,3 21,12 12,21 3,12" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="4.2" fill="#009B3A" />
            <circle cx="12" cy="12" r="1.5" fill="#FACC15" />
          </>
        );
      case 'MS': // Verde + triângulo azul celeste + faixa branca + estrela amarela
        return (
          <>
            <rect width="24" height="24" fill="#0EA5E9" />
            <polygon points="0,0 16,0 0,16" fill="#009B3A" />
            <polygon points="16,0 20,0 0,20 0,16" fill="#FFFFFF" />
            <circle cx="17" cy="17" r="2.3" fill="#FACC15" />
          </>
        );
      case 'AM': // Listras branco/vermelho/branco + cantão azul
        return (
          <>
            <rect y="0" width="24" height="8" fill="#FFFFFF" />
            <rect y="8" width="24" height="8" fill="#DC2626" />
            <rect y="16" width="24" height="8" fill="#FFFFFF" />
            <rect width="11" height="12" fill="#1E3A8A" />
            <circle cx="5.5" cy="6" r="1.8" fill="#FFFFFF" />
          </>
        );
      case 'PA': // Vermelho + faixa diagonal branca + estrela azul
        return (
          <>
            <rect width="24" height="24" fill="#DC2626" />
            <polygon points="0,3 5,0 24,19 19,24" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="2.5" fill="#1D4ED8" />
          </>
        );
      case 'AC': // Diagonal amarelo e verde + estrela vermelha
        return (
          <>
            <rect width="24" height="24" fill="#009B3A" />
            <polygon points="0,0 24,0 0,24" fill="#FACC15" />
            <circle cx="6.5" cy="6.5" r="2.5" fill="#DC2626" />
          </>
        );
      case 'AL': // Verticais vermelho, branco, azul
        return (
          <>
            <rect x="0" width="8" height="24" fill="#DC2626" />
            <rect x="8" width="8" height="24" fill="#FFFFFF" />
            <rect x="16" width="8" height="24" fill="#1D4ED8" />
          </>
        );
      case 'AP': // Azul, verde, amarelo + triângulo verde-escuro à esquerda
        return (
          <>
            <rect y="0" width="24" height="8" fill="#1D4ED8" />
            <rect y="8" width="24" height="8" fill="#16A34A" />
            <rect y="16" width="24" height="8" fill="#FACC15" />
            <polygon points="0,0 10,12 0,24" fill="#0F172A" />
          </>
        );
      case 'MA': // Listras vermelho/branco/preto + cantão azul
        return (
          <>
            <rect y="0" width="24" height="6" fill="#DC2626" />
            <rect y="6" width="24" height="6" fill="#FFFFFF" />
            <rect y="12" width="24" height="6" fill="#18181B" />
            <rect y="18" width="24" height="6" fill="#DC2626" />
            <rect width="10" height="12" fill="#1D4ED8" />
            <circle cx="5" cy="6" r="1.8" fill="#FFFFFF" />
          </>
        );
      case 'PB': // 1/3 preto + 2/3 vermelho
        return (
          <>
            <rect x="0" width="8" height="24" fill="#18181B" />
            <rect x="8" width="16" height="24" fill="#DC2626" />
          </>
        );
      case 'PI': // Listras verde/amarelo + cantão azul com estrela branca
        return (
          <>
            <rect width="24" height="24" fill="#FACC15" />
            {[0, 4, 8, 12, 16, 20].map((y) => (
              <rect key={y} y={y} width="24" height="2" fill="#009B3A" />
            ))}
            <rect width="11" height="11" fill="#1E3A8A" />
            <circle cx="5.5" cy="5.5" r="2" fill="#FFFFFF" />
          </>
        );
      case 'RN': // Verde superior + branco inferior + brasão dourado
        return (
          <>
            <rect y="0" width="24" height="12" fill="#009B3A" />
            <rect y="12" width="24" height="12" fill="#FFFFFF" />
            <circle cx="12" cy="12" r="3" fill="#FACC15" />
          </>
        );
      case 'RO': // Azul superior + verde inferior + triângulo amarelo com estrela branca
        return (
          <>
            <rect y="0" width="24" height="12" fill="#1D4ED8" />
            <rect y="12" width="24" height="12" fill="#009B3A" />
            <polygon points="0,12 12,24 24,12" fill="#FACC15" />
            <circle cx="12" cy="11" r="2.6" fill="#FFFFFF" />
          </>
        );
      case 'RR': // Azul celeste, branco e verde em diagonal + linha vermelha + estrela amarela
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <polygon points="0,0 16,0 0,16" fill="#38BDF8" />
            <polygon points="24,24 8,24 24,8" fill="#16A34A" />
            <rect y="16" width="24" height="1.8" fill="#DC2626" />
            <circle cx="12" cy="10" r="2.2" fill="#FACC15" />
          </>
        );
      case 'SE': // Listras verde/amarelo + cantão azul estrelado
        return (
          <>
            <rect y="0" width="24" height="6" fill="#009B3A" />
            <rect y="6" width="24" height="6" fill="#FACC15" />
            <rect y="12" width="24" height="6" fill="#009B3A" />
            <rect y="18" width="24" height="6" fill="#FACC15" />
            <rect width="11" height="12" fill="#1D4ED8" />
            <circle cx="5.5" cy="6" r="2" fill="#FFFFFF" />
          </>
        );
      case 'TO': // Azul, faixa diagonal branca com sol dourado, amarelo
        return (
          <>
            <rect width="24" height="24" fill="#FFFFFF" />
            <polygon points="0,0 17,0 0,17" fill="#1D4ED8" />
            <polygon points="24,24 7,24 24,7" fill="#FACC15" />
            <circle cx="12" cy="12" r="3" fill="#F59E0B" />
          </>
        );
      default:
        return <rect width="24" height="24" fill="#E4E4E7" />;
    }
  };

  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} rounded-full shrink-0 ring-1 ring-black/10 dark:ring-white/15`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r="12" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{renderFlagGraphic()}</g>
    </svg>
  );
};

export default UfFlagIcon;
