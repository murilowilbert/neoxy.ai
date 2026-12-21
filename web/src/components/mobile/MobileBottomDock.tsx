import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import {
  LayoutDashboard,
  MessageSquare,
  Package,
  Scissors,
  Calendar,
  Users,
  Repeat,
  FileText,
  CircleDollarSign,
  Settings,
  LayoutGrid,
  X,
  Tag,
  TrendingUp,
  Lightbulb,
  Radar,
  Zap,
  Wifi,
  Sliders,
  Layers,
  Building2,
  Lock,
  LogOut,
  Globe,
  Store
} from 'lucide-react';
import ThemeToggle from '../ThemeToggle';
import LanguageToggle from '../LanguageToggle';

export interface MobileBottomDockProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  enabledModules: string[];
  isSuperAdmin: boolean;
  userName?: string;
  userEmail?: string;
  handoffCount?: number;
  dueReturnsCount?: number;
  whatsappConnected?: boolean;
  hasWhatsappStatus?: boolean;
  onLogout: () => void;
}

interface DockItem {
  id: string;
  tab: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchTabs: string[];
  badge?: number;
}

interface SheetTile {
  tab: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  statusDot?: 'ok' | 'warn';
  badge?: number;
}

/**
 * Barra de navegação inferior estilo App Nativo iOS + Aba expansível "Outros" (Bottom Sheet com física de arrastar).
 * Visível apenas no mobile (< md), mantendo a sidebar ERP intacta no desktop.
 */
export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  activeTab,
  onSelectTab,
  enabledModules,
  isSuperAdmin,
  userName,
  userEmail,
  handoffCount = 0,
  dueReturnsCount = 0,
  whatsappConnected = true,
  hasWhatsappStatus = false,
  onLogout
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const hasStock = enabledModules.includes('stock');
  const hasServices = enabledModules.includes('services');
  const hasSales = enabledModules.includes('sales');
  const hasAppointments = enabledModules.includes('appointments');
  const hasDocuments = enabledModules.includes('documents');
  const hasWebLinks = enabledModules.includes('web_links');

  // Fecha o drawer ao pressionar Escape ou ao trocar para desktop
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // 4 destinos principais na zona do polegar (regra de ouro: máximo 5 itens na dock: Resumo, Vendas, Agenda, Cobranças + Outros)
  const primaryItems: DockItem[] = [
    {
      id: 'overview',
      tab: 'overview',
      label: 'Resumo',
      icon: LayoutDashboard,
      matchTabs: ['overview']
    }
  ];

  const pushUnique = (item: DockItem) => {
    if (!primaryItems.some((p) => p.id === item.id || p.tab === item.tab)) {
      primaryItems.push(item);
    }
  };

  // Slot 2: Vendas (prioridade máxima) -> fallback Conversas / Catálogo / Serviços
  if (hasSales) {
    pushUnique({
      id: 'sales',
      tab: 'sales',
      label: 'Vendas',
      icon: Store,
      matchTabs: ['sales']
    });
  } else {
    pushUnique({
      id: 'whatsapp',
      tab: 'inbox',
      label: 'Conversas',
      icon: MessageSquare,
      matchTabs: ['inbox', 'contacts'],
      badge: handoffCount > 0 ? handoffCount : undefined
    });
  }

  // Slot 3: Agenda (prioridade máxima) -> fallback Catálogo / Serviços / Links / Conversas
  if (hasAppointments) {
    pushUnique({
      id: 'appointments',
      tab: 'appointments',
      label: 'Agenda',
      icon: Calendar,
      matchTabs: ['appointments']
    });
  } else if (hasStock) {
    pushUnique({
      id: 'catalog',
      tab: 'catalog',
      label: 'Catálogo',
      icon: Package,
      matchTabs: ['catalog', 'promotions', 'catalog_popular', 'catalog_opportunities']
    });
  } else if (hasServices) {
    pushUnique({
      id: 'services',
      tab: 'services',
      label: 'Serviços',
      icon: Scissors,
      matchTabs: ['services', 'promotions', 'services_popular', 'services_opportunities']
    });
  } else if (hasWebLinks) {
    pushUnique({
      id: 'web_links',
      tab: 'web_links',
      label: 'Links',
      icon: Globe,
      matchTabs: ['web_links']
    });
  }

  // Slot 4: Cobranças (prioridade máxima) -> fallbacks disponíveis até completar 4 itens principais
  if (hasDocuments) {
    pushUnique({
      id: 'documents',
      tab: 'documents',
      label: 'Cobranças',
      icon: CircleDollarSign,
      matchTabs: ['documents']
    });
  }

  // Preenche eventuais slots faltantes caso algum módulo acima esteja desativado no tenant
  const fallbackPool: DockItem[] = [
    {
      id: 'whatsapp',
      tab: 'inbox',
      label: 'Conversas',
      icon: MessageSquare,
      matchTabs: ['inbox', 'contacts'],
      badge: handoffCount > 0 ? handoffCount : undefined
    },
    ...(hasStock
      ? [
          {
            id: 'catalog',
            tab: 'catalog',
            label: 'Catálogo',
            icon: Package,
            matchTabs: ['catalog', 'promotions', 'catalog_popular', 'catalog_opportunities']
          }
        ]
      : []),
    ...(hasServices
      ? [
          {
            id: 'services',
            tab: 'services',
            label: 'Serviços',
            icon: Scissors,
            matchTabs: ['services', 'promotions', 'services_popular', 'services_opportunities']
          }
        ]
      : []),
    ...(hasWebLinks
      ? [
          {
            id: 'web_links',
            tab: 'web_links',
            label: 'Links',
            icon: Globe,
            matchTabs: ['web_links']
          }
        ]
      : []),
    {
      id: 'settings',
      tab: 'whatsapp_sync',
      label: 'Ajustes',
      icon: Settings,
      matchTabs: ['whatsapp_sync', 'ai_settings', 'settings', 'profile_hours']
    }
  ];

  for (const candidate of fallbackPool) {
    if (primaryItems.length >= 4) break;
    pushUnique(candidate);
  }

  const allPrimaryMatchedTabs = new Set(primaryItems.flatMap((i) => i.matchTabs));
  const isOthersActive = drawerOpen || !allPrimaryMatchedTabs.has(activeTab);
  const othersNeedsAttention =
    (hasWhatsappStatus && !whatsappConnected) ||
    (!allPrimaryMatchedTabs.has('inbox') && handoffCount > 0);

  const whatsappTiles: SheetTile[] = [
    { tab: 'inbox', label: 'Conversas', icon: MessageSquare, badge: handoffCount || undefined },
    { tab: 'contacts', label: 'Contatos', icon: Users }
  ];

  const opsTiles: SheetTile[] = [
    ...(hasStock
      ? [
          { tab: 'catalog', label: 'Produtos', icon: Package },
          { tab: 'catalog_popular', label: 'Procurados', icon: TrendingUp },
          { tab: 'catalog_opportunities', label: 'Oportunidades', icon: Lightbulb }
        ]
      : []),
    ...(hasServices
      ? [
          { tab: 'services', label: 'Serviços', icon: Scissors },
          { tab: 'professionals', label: 'Equipe', icon: Users }
        ]
      : []),
    { tab: 'clients', label: 'Clientes', icon: Building2 },
    ...(hasWebLinks ? [{ tab: 'web_links', label: 'Web · Links', icon: Globe }] : []),
    ...(hasStock || hasServices ? [{ tab: 'promotions', label: 'Promoções', icon: Tag }] : []),
    ...(hasSales ? [{ tab: 'sales', label: 'Vendas', icon: Store }] : []),
    ...(hasAppointments ? [{ tab: 'appointments', label: 'Agenda', icon: Calendar }] : []),
    ...(hasDocuments ? [{ tab: 'documents', label: 'Cobranças', icon: CircleDollarSign }] : [])
  ];

  const configTiles: SheetTile[] = [
    {
      tab: 'whatsapp_sync',
      label: 'Sincronizar',
      icon: Wifi,
      statusDot: hasWhatsappStatus ? (whatsappConnected ? 'ok' : 'warn') : undefined
    },
    { tab: 'ai_settings', label: 'Ajustes IA', icon: Sliders },
    { tab: 'settings', label: 'Módulos', icon: Layers },
    { tab: 'profile_hours', label: 'Comercial', icon: Building2 },
    ...(isSuperAdmin ? [{ tab: 'superadmin', label: 'Super Admin', icon: Lock }] : [])
  ];

  const handlePick = (tab: string) => {
    onSelectTab(tab);
    setDrawerOpen(false);
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 75 || info.velocity.y > 320) {
      setDrawerOpen(false);
    }
  };

  return (
    <>
      {/* ABA EXPANSÍVEL "OUTROS" (Bottom Sheet estilo Apple / Vaul com arrasto elástico) */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Mais opções do painel"
              data-testid="mobile-others-sheet"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.85 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.12, bottom: 0.45 }}
              onDragEnd={handleSheetDragEnd}
              className="relative z-10 max-h-[82vh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden"
            >
              {/* Alça de arrasto estilo iOS */}
              <div className="pt-3 pb-2 flex flex-col items-center shrink-0">
                <span className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
                <div className="w-full px-5 pt-2.5 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[var(--nx-text)] tracking-tight">
                      Todos os recursos
                    </h2>
                    <p className="text-[11px] text-[var(--nx-muted)]">
                      Toque para abrir ou arraste para baixo
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Fechar menu"
                    className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Conteúdo rolável com grupos de atalhos em grid 3 colunas (alvos >= 48px) */}
              <div className="overflow-y-auto px-5 pb-6 pt-2 space-y-5">
                {[
                  { title: 'WhatsApp & Atendimento', items: whatsappTiles },
                  { title: 'Operação & Ofertas', items: opsTiles },
                  { title: 'Configurações', items: configTiles }
                ]
                  .filter((g) => g.items.length > 0)
                  .map((group) => (
                    <div key={group.title} className="space-y-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                        {group.title}
                      </div>
                      <div className="grid grid-cols-3 gap-2.5">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeTab === item.tab;
                          return (
                            <button
                              key={item.tab}
                              type="button"
                              onClick={() => handlePick(item.tab)}
                              data-testid={`mobile-sheet-tab-${item.tab}`}
                              className={`relative min-h-[76px] px-2 py-3 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center transition-all active:scale-95 ${
                                isActive
                                  ? 'bg-[#0E0E10] text-[#D4FF00] border-[#D4FF00]/50 shadow-sm dark:bg-[#D4FF00] dark:text-[#09090B]'
                                  : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                              }`}
                            >
                              <span className="relative inline-flex">
                                <Icon className="w-5 h-5" />
                                {item.statusDot && (
                                  <span
                                    className={`nx-notif-dot absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ${
                                      item.statusDot === 'ok' ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                  />
                                )}
                                {item.badge && item.badge > 0 && (
                                  <span className="absolute -top-2 -right-3 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9.5px] font-bold tabular-data">
                                    {item.badge}
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] font-semibold leading-tight line-clamp-1">
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                {/* Rodapé da conta + Idioma + Tema + Sair */}
                <div className="pt-3 border-t border-[var(--nx-border)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--nx-text)] truncate">
                      {userName}
                    </div>
                    <div className="text-[11px] text-[var(--nx-subtle)] truncate tabular-data">
                      {userEmail}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <LanguageToggle variant="ghost" className="!h-9 !w-9" />
                    <ThemeToggle variant="ghost" className="!h-9 !w-9" />
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onLogout();
                      }}
                      aria-label="Sair da conta"
                      className="h-9 px-3 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sair</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Desfoque progressivo sutil no fundo ao redor da barra de navegação inferior (estilo iOS) */}
      <div
        aria-hidden="true"
        data-testid="mobile-dock-backdrop-blur"
        className="md:hidden pointer-events-none fixed inset-x-0 bottom-0 h-28 z-30"
        style={{
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          maskImage: 'linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.88) 46%, rgba(0, 0, 0, 0) 100%)',
          WebkitMaskImage:
            'linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.88) 46%, rgba(0, 0, 0, 0) 100%)'
        }}
      >
        <div className="w-full h-full bg-gradient-to-t from-[var(--nx-bg)]/85 via-[var(--nx-bg)]/40 to-transparent" />
      </div>

      {/* DOCK FLUTUANTE INFERIOR ESTILO APP NATIVO (Inspirado na Referência + NEO Carbono/Volt) */}
      <nav
        aria-label="Navegação principal mobile"
        data-testid="mobile-bottom-dock"
        className="md:hidden fixed bottom-3 left-3 right-3 z-40"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto max-w-md rounded-[26px] bg-[#0E0E10]/95 dark:bg-[#141418]/95 backdrop-blur-xl border border-white/12 shadow-[0_18px_42px_rgba(0,0,0,0.42)] px-2 py-2 grid grid-cols-5 items-center gap-1">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const isActive = !drawerOpen && item.matchTabs.includes(activeTab);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePick(item.tab)}
                data-testid={`mobile-dock-${item.id}`}
                aria-current={isActive ? 'page' : undefined}
                className="relative h-12 rounded-[18px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95"
              >
                {isActive && (
                  <motion.span
                    layoutId="neo-mobile-dock-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-[18px] bg-[#D4FF00]"
                  />
                )}
                <span
                  className={`relative z-10 inline-flex ${
                    isActive ? 'text-[#09090B]' : 'text-zinc-300'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  {item.badge && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center tabular-data ring-2 ring-[#0E0E10]">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`relative z-10 text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                    isActive ? 'text-[#09090B]' : 'text-zinc-400'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}

          {/* 5º item: "Outros" — expande o bottom sheet para cima */}
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            data-testid="mobile-dock-others"
            aria-expanded={drawerOpen}
            className="relative h-12 rounded-[18px] flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95"
          >
            {isOthersActive && (
              <motion.span
                layoutId="neo-mobile-dock-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-[18px] bg-[#D4FF00]"
              />
            )}
            <span
              className={`relative z-10 inline-flex ${
                isOthersActive ? 'text-[#09090B]' : 'text-zinc-300'
              }`}
            >
              {drawerOpen ? (
                <X className="w-[18px] h-[18px]" />
              ) : (
                <LayoutGrid className="w-[18px] h-[18px]" />
              )}
              {!drawerOpen && othersNeedsAttention && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#0E0E10]" />
              )}
            </span>
            <span
              className={`relative z-10 text-[10px] font-semibold leading-none tracking-tight ${
                isOthersActive ? 'text-[#09090B]' : 'text-zinc-400'
              }`}
            >
              Outros
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};

interface MobileSubTabStripProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  enabledModules: string[];
}

/**
 * Faixa contextual de sub-abas no topo do mobile para evitar múltiplos cliques dentro de grupos (WhatsApp, Catálogo, Serviços, Configurações).
 */
export const MobileSubTabStrip: React.FC<MobileSubTabStripProps> = ({
  activeTab,
  onSelectTab,
  enabledModules
}) => {
  let pills: Array<{ key: string; label: string }> = [];

  if (['inbox', 'contacts'].includes(activeTab)) {
    pills = [
      { key: 'inbox', label: 'Conversas' },
      { key: 'contacts', label: 'Contatos' }
    ];
  } else if (['professionals', 'clients'].includes(activeTab)) {
    pills = [
      ...(enabledModules.includes('services') ? [{ key: 'professionals', label: 'Equipe' }] : []),
      { key: 'clients', label: 'Clientes' }
    ];
  } else if (
    ['catalog', 'catalog_popular', 'catalog_opportunities'].includes(activeTab) ||
    (activeTab === 'promotions' && enabledModules.includes('stock'))
  ) {
    pills = [
      { key: 'catalog', label: 'Produtos' },
      { key: 'promotions', label: 'Promoções' },
      { key: 'catalog_popular', label: 'Procurados' },
      { key: 'catalog_opportunities', label: 'Oportunidades' }
    ];
  } else if (
    ['services', 'services_popular', 'services_opportunities'].includes(activeTab) ||
    (activeTab === 'promotions' && !enabledModules.includes('stock'))
  ) {
    pills = [
      { key: 'services', label: 'Serviços' },
      { key: 'promotions', label: 'Promoções' },
      { key: 'services_popular', label: 'Procurados' },
      { key: 'services_opportunities', label: 'Oportunidades' }
    ];
  } else if (['whatsapp_sync', 'ai_settings', 'settings', 'profile_hours'].includes(activeTab)) {
    pills = [
      { key: 'whatsapp_sync', label: 'Sincronização' },
      { key: 'ai_settings', label: 'Ajustes IA' },
      { key: 'settings', label: 'Módulos' },
      { key: 'profile_hours', label: 'Comercial' }
    ];
  }

  if (pills.length === 0) return null;

  return (
    <div
      data-testid="mobile-subtab-strip"
      className="md:hidden -mx-4 px-4 mb-4 overflow-x-auto no-scrollbar flex items-center gap-2 pb-1"
    >
      {pills.map((pill) => {
        const active = activeTab === pill.key;
        return (
          <button
            key={pill.key}
            type="button"
            onClick={() => onSelectTab(pill.key)}
            className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors ${
              active
                ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent shadow-sm'
                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
            }`}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );
};

export default MobileBottomDock;
