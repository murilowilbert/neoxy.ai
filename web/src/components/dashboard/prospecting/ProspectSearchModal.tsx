import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Loader2, MapPin, Radar, Search, X } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { UfSelectField } from '../../UfSelectField';
import { CustomSelect } from '../../CustomSelect';
import { ProspectMapPicker } from './ProspectMapPicker';
import { ProspectSearch, ProspectingUsage } from './types';

interface ProspectSearchModalProps {
  open: boolean;
  tenantSlug: string;
  usage?: ProspectingUsage | null;
  onClose: () => void;
  onCreated: (search: ProspectSearch) => void;
  onNotify: (msg: string) => void;
}

const NICHE_SUGGESTIONS = [
  'Restaurantes',
  'Condomínios',
  'Clínicas odontológicas',
  'Oficinas mecânicas',
  'Academias',
  'Padarias',
  'Mercados',
  'Hotéis e pousadas'
];

const MAX_RESULTS_OPTIONS = [
  { value: '20', label: 'Até 20 empresas (rápido)' },
  { value: '40', label: 'Até 40 empresas (recomendado)' },
  { value: '60', label: 'Até 60 empresas (completo)' }
];

export const ProspectSearchModal: React.FC<ProspectSearchModalProps> = ({
  open,
  tenantSlug,
  usage,
  onClose,
  onCreated,
  onNotify
}) => {
  const [niche, setNiche] = useState('');
  const [city, setCity] = useState('Porto Alegre');
  const [state, setState] = useState('RS');
  const [neighborhood, setNeighborhood] = useState('');
  const [radiusKm, setRadiusKm] = useState(5);
  const [maxResults, setMaxResults] = useState('40');
  const [lat, setLat] = useState(-30.0346);
  const [lng, setLng] = useState(-51.2177);
  const [geocoding, setGeocoding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !submitting) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  async function handleLocateOnMap() {
    if (!city.trim()) {
      setError('Informe a cidade para centralizar no mapa.');
      return;
    }
    setError('');
    setGeocoding(true);
    try {
      const params = new URLSearchParams({
        city: city.trim(),
        state: state.trim(),
        neighborhood: neighborhood.trim()
      });
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/geocode?${params.toString()}`
      );
      if (res.latitude && res.longitude) {
        setLat(res.latitude);
        setLng(res.longitude);
        onNotify(`Mapa centralizado em ${city.trim()}.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Não foi possível localizar essa região no mapa.');
    } finally {
      setGeocoding(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (niche.trim().length < 2) {
      setError('Informe o nicho ou tipo de estabelecimento.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/searches`,
        {
          method: 'POST',
          body: JSON.stringify({
            niche: niche.trim(),
            city: city.trim(),
            state: state.trim(),
            neighborhood: neighborhood.trim(),
            latitude: lat,
            longitude: lng,
            radiusKm,
            maxResults: Number(maxResults) || 40
          })
        }
      );
      onCreated(res.search);
      onNotify('Busca iniciada! Os resultados aparecerão aqui automaticamente.');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível iniciar a busca.');
    } finally {
      setSubmitting(false);
    }
  }

  const scraperOffline = usage?.scraper && !usage.scraper.online;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nova busca regional"
      className="fixed inset-0 z-[1200] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden">
        {/* Cabeçalho fixo */}
        <div className="shrink-0 z-20 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--nx-border)] bg-[var(--nx-surface)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Radar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--nx-text)]">Nova busca regional</h3>
              <p className="text-[11px] text-[var(--nx-muted)] truncate">
                Defina o nicho, a região no mapa e o raio de alcance.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo rolável */}
        <form id="prospect-search-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {scraperOffline && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-300/70 bg-amber-50/90 dark:border-amber-500/40 dark:bg-amber-500/10 text-[11.5px] text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Busca regional temporariamente indisponível</div>
                <p className="opacity-90 mt-0.5">
                  O serviço de coleta de mapas não respondeu agora. Tente novamente em instantes ou avise o suporte.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl border border-rose-300/70 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-500/10 text-[11.5px] text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-[var(--nx-text)]">
              Nicho ou tipo de estabelecimento *
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="Ex: Condomínios, restaurantes, clínicas..."
                className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[15px] sm:text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] transition-colors"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {NICHE_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setNiche(item)}
                  className={`h-8 sm:h-7 px-2.5 rounded-full text-[11px] font-medium border transition-colors ${
                    niche === item
                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                      : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-text)]/50'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-12 gap-2.5 sm:gap-3 items-end">
            <div className="col-span-8 sm:col-span-4 space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--nx-text)]">Cidade *</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex: Gramado"
                className="w-full h-11 sm:h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[15px] sm:text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)]"
              />
            </div>
            <div className="col-span-4 sm:col-span-3 space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--nx-text)]">UF</label>
              <UfSelectField
                value={state}
                onChange={setState}
                variant="compact"
                allowEmpty={false}
                buttonClassName="w-full h-11 sm:h-10 rounded-xl"
              />
            </div>
            <div className="col-span-12 sm:col-span-5 space-y-1.5">
              <label className="block text-[11px] font-semibold text-[var(--nx-text)]">
                Bairro (opcional)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder="Ex: Centro"
                  className="flex-1 min-w-0 h-11 sm:h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[15px] sm:text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)]"
                />
                <button
                  type="button"
                  onClick={handleLocateOnMap}
                  disabled={geocoding}
                  title="Centralizar mapa nesta região"
                  aria-label="Centralizar mapa nesta região"
                  className="h-11 w-11 sm:h-10 sm:w-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  {geocoding ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <ProspectMapPicker
              latitude={lat}
              longitude={lng}
              radiusKm={radiusKm}
              onChange={(nextLat, nextLng) => {
                setLat(nextLat);
                setLng(nextLng);
              }}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-2 pb-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--nx-text)]">Raio de busca</span>
                  <span className="font-bold text-[var(--nx-text)] tabular-data">{radiusKm} km</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={30}
                  step={1}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="w-full accent-[#84CC16] cursor-pointer"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[var(--nx-text)]">
                  Quantidade máxima
                </label>
                <CustomSelect
                  variant="compact"
                  value={maxResults}
                  onChange={setMaxResults}
                  options={MAX_RESULTS_OPTIONS}
                  buttonClassName="w-full h-11 sm:h-10 rounded-xl"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Rodapé fixo */}
        <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-11 sm:h-10 px-4 rounded-xl border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="prospect-search-form"
            disabled={submitting}
            className="h-11 sm:h-10 px-5 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-2 hover:brightness-95 transition-all disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Iniciando...</span>
              </>
            ) : (
              <>
                <Radar className="w-3.5 h-3.5" />
                <span>Buscar empresas</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
