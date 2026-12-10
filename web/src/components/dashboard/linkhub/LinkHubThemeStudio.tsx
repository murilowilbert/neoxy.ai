import React, { useEffect, useMemo, useState } from 'react';
import { Check, Palette, Plus, Search, Sliders, Trash2, Type } from 'lucide-react';
import {
  buildLinearGradient,
  ensureFontIdsLoaded,
  LINK_HUB_FONT_CATALOG,
  LINK_HUB_THEME_PRESETS,
  LINK_HUB_TYPOGRAPHY_SLOTS,
  parseLinearGradient,
  type LinkHubFontId,
  type LinkHubThemePreset,
  type LinkHubTypographyConfig,
  type LinkHubTypographySlot
} from '../../../lib/linkHubPresets';
import type { LinkHubTheme } from '../../../pages/PublicLinkHubPage';

interface LinkHubThemeStudioProps {
  theme: LinkHubTheme;
  hideNeoBranding: boolean;
  logoText: string;
  onChangeTheme: (nextTheme: LinkHubTheme) => void;
  onChangeHideBranding: (hide: boolean) => void;
  onChangeLogoText: (val: string) => void;
}

const ColorSwatchField: React.FC<{
  label: string;
  value: string;
  onChange: (hex: string) => void;
}> = ({ label, value, onChange }) => {
  const safeHex = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#0A0A0B';
  return (
    <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] cursor-pointer hover:border-[var(--nx-primary)] transition-colors">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-[var(--nx-text)] truncate">{label}</div>
        <div className="text-[10px] font-mono text-[var(--nx-subtle)] uppercase">{value || safeHex}</div>
      </div>
      <div className="relative w-7 h-7 rounded-lg overflow-hidden border border-black/15 dark:border-white/20 shrink-0">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="absolute -inset-2 w-12 h-12 cursor-pointer border-0 p-0 bg-transparent"
        />
      </div>
    </label>
  );
};

/**
 * Painel de Aparência do Editor Visual:
 * 1) 9 Paletas Curadas UI/UX em 1 clique
 * 2) Cores Globais & Modo Claro/Escuro
 * 3) Construtor Visual de Degradês (2-3 cores + ângulo)
 * 4) Barra Superior Flutuante & Rodapé
 * 5) Biblioteca Google Fonts (18 fontes + Recomendadas NEO) com prévia real por seção
 */
export const LinkHubThemeStudio: React.FC<LinkHubThemeStudioProps> = ({
  theme,
  hideNeoBranding,
  logoText,
  onChangeTheme,
  onChangeHideBranding,
  onChangeLogoText
}) => {
  const [fontSearch, setFontSearch] = useState('');
  const [activeFontSlot, setActiveFontSlot] = useState<LinkHubTypographySlot>('heroTitle');

  // Carrega as fontes do catálogo ao abrir a aba de Aparência para mostrar prévia real no seletor
  useEffect(() => {
    ensureFontIdsLoaded(LINK_HUB_FONT_CATALOG.map((f) => f.id));
  }, []);

  const parsedGradient = useMemo(
    () => parseLinearGradient(theme.couponGradient),
    [theme.couponGradient]
  );

  const filteredFonts = useMemo(() => {
    const q = fontSearch.trim().toLowerCase();
    if (!q) return LINK_HUB_FONT_CATALOG;
    return LINK_HUB_FONT_CATALOG.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q)
    );
  }, [fontSearch]);

  function applyPreset(preset: LinkHubThemePreset) {
    const p = preset.theme;
    onChangeTheme({
      ...theme,
      mode: p.mode,
      bg: p.bg,
      surface: p.surface,
      surfaceAlt: p.surfaceAlt,
      border: p.border,
      text: p.text,
      muted: p.muted,
      accent: p.accent,
      accentFg: p.accentFg,
      couponGradient: p.couponGradient,
      couponBottomGradient: p.couponBottomGradient,
      couponText: p.couponText,
      heroOverlay: p.heroOverlay,
      typography: { ...p.typography },
      navbar: {
        enabled: theme.navbar?.enabled ?? true,
        style: 'glass_pill',
        brandLabel: theme.navbar?.brandLabel || logoText,
        ctaLabel: theme.navbar?.ctaLabel || 'Falar agora',
        ctaUrl: theme.navbar?.ctaUrl || '',
        glassBg: p.navbarGlassBg,
        ctaBg: p.navbarCtaBg,
        ctaFg: p.navbarCtaFg
      }
    });
  }

  function updateGradient(angle: number, stops: string[]) {
    onChangeTheme({
      ...theme,
      couponGradient: buildLinearGradient(angle, stops)
    });
  }

  function updateFontSlot(slot: LinkHubTypographySlot, fontId: LinkHubFontId) {
    const nextTypo: LinkHubTypographyConfig = {
      ...(theme.typography || {}),
      [slot]: fontId
    };
    onChangeTheme({
      ...theme,
      typography: nextTypo
    });
  }

  const currentSlotFont: LinkHubFontId =
    (theme.typography?.[activeFontSlot] as LinkHubFontId) || 'ibm_plex_sans';

  return (
    <div className="space-y-4" data-testid="linkhub-theme-studio">
      {/* 1. PALETAS CURADAS UI/UX EM 1 CLIQUE */}
      <div className="nx-spotlight-card p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-[var(--nx-volt-ink)]" />
            Temas Prontos Curados
          </h3>
          <p className="text-[11px] text-[var(--nx-muted)] mt-0.5">
            Combinações de cores, degradês e tipografia prontas em 1 clique — depois ajuste o que quiser abaixo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {LINK_HUB_THEME_PRESETS.map((preset) => {
            const isActive =
              theme.bg?.toLowerCase() === preset.theme.bg.toLowerCase() &&
              theme.accent?.toLowerCase() === preset.theme.accent.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  isActive
                    ? 'border-[#0A0A0B] dark:border-[#D4FF00] bg-[var(--nx-surface-alt)] ring-1 ring-[#0A0A0B]/20 dark:ring-[#D4FF00]/30'
                    : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-text)]/30'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <div className="flex items-center -space-x-1">
                    {preset.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="w-4 h-4 rounded-full border border-white/80 dark:border-black/50 shadow-xs"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {isActive && <Check className="w-3.5 h-3.5 text-[var(--nx-text)] shrink-0" />}
                </div>
                <div className="text-[11.5px] font-bold text-[var(--nx-text)] truncate">
                  {preset.name}
                </div>
                <div className="text-[10px] text-[var(--nx-subtle)] truncate">
                  {preset.segment} · {preset.mode === 'light' ? 'Claro' : 'Escuro'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. CORES GLOBAIS PERSONALIZÁVEIS */}
      <div className="nx-spotlight-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-[var(--nx-volt-ink)]" />
            Cores da Página
          </h3>
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)]">
            {(['dark', 'light'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() =>
                  onChangeTheme({
                    ...theme,
                    mode: m,
                    border: m === 'light' ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.10)'
                  })
                }
                className={`h-7 px-2.5 rounded-[9px] text-[11px] font-semibold transition-colors ${
                  (theme.mode || 'dark') === m
                    ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                    : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                }`}
              >
                {m === 'light' ? 'Modo Claro' : 'Modo Escuro'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <ColorSwatchField
            label="Fundo da página"
            value={theme.bg || '#0E0C0B'}
            onChange={(bg) => onChangeTheme({ ...theme, bg })}
          />
          <ColorSwatchField
            label="Fundo dos cards"
            value={theme.surface || '#191513'}
            onChange={(surface) => onChangeTheme({ ...theme, surface })}
          />
          <ColorSwatchField
            label="Cor de destaque"
            value={theme.accent || '#F97316'}
            onChange={(accent) => onChangeTheme({ ...theme, accent })}
          />
          <ColorSwatchField
            label="Texto do destaque"
            value={theme.accentFg || '#09090B'}
            onChange={(accentFg) => onChangeTheme({ ...theme, accentFg })}
          />
          <ColorSwatchField
            label="Texto principal"
            value={theme.text || '#FAF8F5'}
            onChange={(text) => onChangeTheme({ ...theme, text })}
          />
          <ColorSwatchField
            label="Texto secundário"
            value={theme.muted || '#B5ABA2'}
            onChange={(muted) => onChangeTheme({ ...theme, muted })}
          />
        </div>

        {/* 3. CONSTRUTOR VISUAL DE DEGRADÊ (2 A 3 CORES + ÂNGULO) */}
        <div className="pt-3 border-t border-[var(--nx-border)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--nx-text)]">
              Degradê de Destaque (Cupom / Banners)
            </span>
            {parsedGradient.stops.length < 3 && (
              <button
                type="button"
                onClick={() =>
                  updateGradient(parsedGradient.angle, [
                    ...parsedGradient.stops,
                    theme.accent || '#259A5A'
                  ])
                }
                className="h-7 px-2.5 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 hover:bg-[var(--nx-surface-alt)]"
              >
                <Plus className="w-3 h-3" />
                <span>3ª cor</span>
              </button>
            )}
          </div>

          <div
            className="h-9 w-full rounded-xl border border-black/10 dark:border-white/15 shadow-inner"
            style={{ background: buildLinearGradient(parsedGradient.angle, parsedGradient.stops) }}
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {parsedGradient.stops.map((stopHex, idx) => (
              <div key={idx} className="relative">
                <ColorSwatchField
                  label={`Cor ${idx + 1}`}
                  value={stopHex}
                  onChange={(hex) => {
                    const next = [...parsedGradient.stops];
                    next[idx] = hex;
                    updateGradient(parsedGradient.angle, next);
                  }}
                />
                {parsedGradient.stops.length > 2 && idx === parsedGradient.stops.length - 1 && (
                  <button
                    type="button"
                    onClick={() => updateGradient(parsedGradient.angle, parsedGradient.stops.slice(0, 2))}
                    aria-label="Remover 3ª cor"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3 px-2.5 py-1.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)]">
            <span className="text-[11px] font-medium text-[var(--nx-muted)] shrink-0">Ângulo</span>
            <input
              type="range"
              min={0}
              max={360}
              step={5}
              value={parsedGradient.angle}
              onChange={(e) => updateGradient(Number(e.target.value), parsedGradient.stops)}
              className="w-full accent-[#0A0A0B] dark:accent-[#D4FF00] cursor-pointer"
            />
            <span className="text-[11px] font-bold text-[var(--nx-text)] tabular-data w-10 text-right">
              {parsedGradient.angle}°
            </span>
          </div>
        </div>
      </div>

      {/* 4. BARRA SUPERIOR FLUTUANTE & RODAPÉ */}
      <div className="nx-spotlight-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--nx-text)]">Barra Superior & Marca</h3>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--nx-text)] cursor-pointer">
            <span>Navbar ativa</span>
            <input
              type="checkbox"
              checked={Boolean(theme.navbar?.enabled)}
              onChange={(e) =>
                onChangeTheme({
                  ...theme,
                  navbar: {
                    ...(theme.navbar || { style: 'glass_pill' }),
                    enabled: e.target.checked,
                    brandLabel: theme.navbar?.brandLabel || logoText
                  }
                })
              }
              className="nx-checkbox"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="nx-field !mb-0">
            <input
              type="text"
              placeholder=" "
              value={theme.navbar?.brandLabel ?? logoText}
              onChange={(e) => {
                onChangeLogoText(e.target.value);
                onChangeTheme({
                  ...theme,
                  navbar: {
                    ...(theme.navbar || { enabled: true, style: 'glass_pill' }),
                    brandLabel: e.target.value
                  }
                });
              }}
            />
            <label>Nome exibido no topo</label>
          </div>

          <div className="nx-field !mb-0">
            <input
              type="text"
              placeholder=" "
              value={theme.navbar?.ctaLabel || ''}
              onChange={(e) =>
                onChangeTheme({
                  ...theme,
                  navbar: {
                    ...(theme.navbar || { enabled: true, style: 'glass_pill' }),
                    ctaLabel: e.target.value
                  }
                })
              }
            />
            <label>Botão CTA da Navbar</label>
          </div>
        </div>

        {theme.navbar?.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2 nx-field !mb-0">
              <input
                type="url"
                placeholder=" "
                value={theme.navbar?.ctaUrl || ''}
                onChange={(e) =>
                  onChangeTheme({
                    ...theme,
                    navbar: {
                      ...(theme.navbar || { enabled: true, style: 'glass_pill' }),
                      ctaUrl: e.target.value
                    }
                  })
                }
              />
              <label>Link do botão da Navbar</label>
            </div>
            <ColorSwatchField
              label="Cor do botão CTA"
              value={theme.navbar?.ctaBg || '#0A0A0B'}
              onChange={(ctaBg) =>
                onChangeTheme({
                  ...theme,
                  navbar: {
                    ...(theme.navbar || { enabled: true, style: 'glass_pill' }),
                    ctaBg
                  }
                })
              }
            />
          </div>
        )}

        <label className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--nx-border)] cursor-pointer text-xs">
          <span className="text-[var(--nx-text)] font-medium">
            Ocultar assinatura NEO no rodapé (White-label)
          </span>
          <input
            type="checkbox"
            checked={hideNeoBranding}
            onChange={(e) => onChangeHideBranding(e.target.checked)}
            className="nx-checkbox"
          />
        </label>
      </div>

      {/* 5. BIBLIOTECA DE FONTES POR SEÇÃO (GOOGLE FONTS + RECOMENDADAS NEO) */}
      <div className="nx-spotlight-card p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
            <Type className="w-4 h-4 text-[var(--nx-volt-ink)]" />
            Tipografia por Seção (Google Fonts)
          </h3>
          <p className="text-[11px] text-[var(--nx-muted)] mt-0.5">
            Selecione a parte da página e escolha qualquer fonte da biblioteca com visualização imediata.
          </p>
        </div>

        {/* Slots clicáveis */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {LINK_HUB_TYPOGRAPHY_SLOTS.map(({ slot, label }) => {
            const active = activeFontSlot === slot;
            const assigned = LINK_HUB_FONT_CATALOG.find(
              (f) => f.id === (theme.typography?.[slot] || 'ibm_plex_sans')
            );
            return (
              <button
                key={slot}
                type="button"
                onClick={() => setActiveFontSlot(slot)}
                className={`p-2 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                    : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border-strong)] hover:bg-[var(--nx-surface-alt)]'
                }`}
              >
                <div className="text-[10px] font-semibold opacity-80 truncate">{label}</div>
                <div className="text-[11.5px] font-bold truncate mt-0.5">
                  {assigned?.label || 'IBM Plex Sans'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Busca de fonte */}
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={fontSearch}
            onChange={(e) => setFontSearch(e.target.value)}
            placeholder="Buscar fonte (ex: Outfit, Playfair, Oswald, Sora)..."
            className="nx-search-input w-full"
          />
        </div>

        {/* Grade visual de fontes com preview real */}
        <div className="max-h-[240px] overflow-y-auto nx-card-scroll pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {filteredFonts.map((font) => {
            const selected = currentSlotFont === font.id;
            return (
              <button
                key={font.id}
                type="button"
                onClick={() => updateFontSlot(activeFontSlot, font.id)}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  selected
                    ? 'border-[#0A0A0B] dark:border-[#D4FF00] bg-[var(--nx-surface-alt)]'
                    : 'border-[var(--nx-border)] bg-[var(--nx-bg)] hover:border-[var(--nx-border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[14px] font-bold text-[var(--nx-text)] truncate"
                    style={{ fontFamily: font.cssFamily }}
                  >
                    {font.label}
                  </span>
                  {font.recommended ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] text-[9px] font-bold uppercase tracking-wider shrink-0">
                      NEO
                    </span>
                  ) : selected ? (
                    <Check className="w-3.5 h-3.5 text-[var(--nx-text)] shrink-0" />
                  ) : null}
                </div>
                <div className="text-[10px] text-[var(--nx-subtle)] mt-0.5 truncate">
                  {font.category} · {font.group}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default LinkHubThemeStudio;
