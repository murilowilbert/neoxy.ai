import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  X,
  LayoutDashboard,
  MessageSquare,
  Users,
  Zap,
  Radio,
  Package,
  Tag,
  TrendingUp,
  Lightbulb,
  Scissors,
  Calendar,
  Repeat,
  CircleDollarSign,
  QrCode,
  Sliders,
  Store,
  Radar,
  Layers,
  Building2,
  Lock,
  CornerDownLeft,
  ChevronRight
} from 'lucide-react';
import { motion, type PanInfo } from 'motion/react';

export interface SearchableItem {
  id: string;
  title: string;
  subtitle: string;
  group: 'Funções & Páginas' | 'Produtos' | 'Serviços' | 'Contatos' | 'Respostas Rápidas';
  keywords: string;
  tab: string;
  expandMenu?: 'whatsapp' | 'catalog' | 'services' | 'sales' | 'people' | 'profile';
  prefillSearch?: string;
  icon: React.FC<{ className?: string }>;
}

interface GlobalSearchPopoverProps {
  enabledModules: string[];
  isSuperAdmin: boolean;
  catalog: any[];
  services: any[];
  contacts: any[];
  quickReplies: any[];
  onSelectResult: (item: SearchableItem) => void;
  className?: string;
  variant?: 'default' | 'ghost';
}

function normalizeStr(v: string): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export const GlobalSearchPopover: React.FC<GlobalSearchPopoverProps> = ({
  enabledModules,
  isSuperAdmin,
  catalog,
  services,
  contacts,
  quickReplies,
  onSelectResult,
  className = '',
  variant = 'default'
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasStock = enabledModules.includes('stock');
  const hasServices = enabledModules.includes('services');
  const hasSales = enabledModules.includes('sales');
  const hasProspecting = enabledModules.includes('prospecting');
  const hasAppointments = enabledModules.includes('appointments');
  const hasDocuments = enabledModules.includes('documents');

  // Índice completo de funções e páginas do sistema com sinônimos naturais em português
  const baseFeatures = useMemo<SearchableItem[]>(() => {
    const list: SearchableItem[] = [
      {
        id: 'feat-overview',
        title: 'Resumo & Métricas',
        subtitle: 'Visão geral, gráficos de mensagens, automação IA vs Humano',
        group: 'Funções & Páginas',
        keywords: 'inicio home dashboard resumo metricas graficos analytics kpi indicadores relatorio',
        tab: 'overview',
        icon: LayoutDashboard
      },
      {
        id: 'feat-inbox',
        title: 'Conversas (WhatsApp)',
        subtitle: 'Acompanhar atendimentos, pausar IA (handoff), responder clientes e simulador',
        group: 'Funções & Páginas',
        keywords:
          'whatsapp conversas chat mensagens atendimento ao vivo handoff pausar retomar simulador testar bot',
        tab: 'inbox',
        expandMenu: 'whatsapp',
        icon: MessageSquare
      },
      {
        id: 'feat-contacts',
        title: 'Contatos (WhatsApp)',
        subtitle: 'Lista de contatos, etiquetas e escolher para quem a IA não responde',
        group: 'Funções & Páginas',
        keywords:
          'contatos bloquear ia filtro lista negra blacklist numeros telefone crm tags vip sincronizar agenda',
        tab: 'contacts',
        expandMenu: 'whatsapp',
        icon: Users
      },
      {
        id: 'feat-clients',
        title: 'Clientes (Pessoas)',
        subtitle: 'Cadastro de clientes, CPF/CNPJ, razão social, endereço e WhatsApp',
        group: 'Funções & Páginas',
        keywords: 'clientes pessoas cpf cnpj razao social nome fantasia representante cadastro crm',
        tab: 'clients',
        expandMenu: 'people',
        icon: Building2
      }
    ];

    if (hasStock) {
      list.push(
        {
          id: 'feat-catalog',
          title: 'Produtos & Estoque',
          subtitle: 'Cadastrar produtos, fotos, vídeos, importar planilha CSV/XLSX ou sincronizar PDV',
          group: 'Funções & Páginas',
          keywords:
            'produtos estoque catalogo preco sku ean codigo barras importar planilha excel csv xlsx pdv foto video',
          tab: 'catalog',
          expandMenu: 'catalog',
          icon: Package
        },
        {
          id: 'feat-catalog-popular',
          title: 'Produtos Mais Procurados',
          subtitle: 'Ranking dos itens que seus clientes mais pedem no WhatsApp',
          group: 'Funções & Páginas',
          keywords: 'mais procurados ranking demanda produtos populares top vendas inteligencia',
          tab: 'catalog_popular',
          expandMenu: 'catalog',
          icon: TrendingUp
        },
        {
          id: 'feat-catalog-opp',
          title: 'Oportunidades de Produtos',
          subtitle: 'Itens procurados pelos clientes que ainda não estão no seu catálogo',
          group: 'Funções & Páginas',
          keywords: 'oportunidades demanda perdida faltando sem estoque clientes pediram',
          tab: 'catalog_opportunities',
          expandMenu: 'catalog',
          icon: Lightbulb
        }
      );
    }

    if (hasServices) {
      list.push(
        {
          id: 'feat-services',
          title: 'Grade de Serviços',
          subtitle: 'Serviços, duração, variações por porte/complexidade e ciclo de retorno',
          group: 'Funções & Páginas',
          keywords: 'servicos procedimentos valores duracao variacoes porte banho tosa consulta',
          tab: 'services',
          expandMenu: 'services',
          icon: Scissors
        },
        {
          id: 'feat-services-popular',
          title: 'Serviços Mais Procurados',
          subtitle: 'Ranking dos serviços mais solicitados no WhatsApp',
          group: 'Funções & Páginas',
          keywords: 'servicos mais procurados ranking demanda populares',
          tab: 'services_popular',
          expandMenu: 'services',
          icon: TrendingUp
        },
        {
          id: 'feat-services-opp',
          title: 'Oportunidades de Serviços',
          subtitle: 'Serviços solicitados que você ainda não oferece no catálogo',
          group: 'Funções & Páginas',
          keywords: 'oportunidades servicos demanda perdida novos servicos',
          tab: 'services_opportunities',
          expandMenu: 'services',
          icon: Lightbulb
        },
        {
          id: 'feat-professionals',
          title: 'Equipe & Profissionais (Pessoas)',
          subtitle: 'Profissionais, técnicos e recursos vinculados aos atendimentos',
          group: 'Funções & Páginas',
          keywords: 'equipe pessoas profissionais funcionarios especialistas tecnicos',
          tab: 'professionals',
          expandMenu: 'people',
          icon: Users
        }
      );
    }

    if (hasStock || hasServices) {
      list.push({
        id: 'feat-promotions',
        title: 'Promoções & Ofertas',
        subtitle: 'Criar descontos em %, preço fixo promocional por categoria ou item',
        group: 'Funções & Páginas',
        keywords: 'promocoes ofertas descontos campanha liquidacao preco promocional porcentagem',
        tab: 'promotions',
        expandMenu: hasStock ? 'catalog' : 'services',
        icon: Tag
      });
    }

    if (hasSales) {
      list.push({
        id: 'feat-sales',
        title: 'Vendas & Orçamentos',
        subtitle: 'Criar orçamentos com assinatura, QR Code PIX, PDF e envio por WhatsApp/E-mail',
        group: 'Funções & Páginas',
        keywords: 'vendas orcamentos proposta pdf assinatura pix rascunho cnpj',
        tab: 'sales',
        expandMenu: 'sales',
        icon: Store
      });
    }

    if (hasProspecting) {
      list.push({
        id: 'feat-prospecting',
        title: 'Prospecção Regional',
        subtitle: 'Buscar empresas no mapa, curadoria, fila anti-ban e triagem IA',
        group: 'Funções & Páginas',
        keywords: 'prospeccao leads mapa google maps captacao clientes cold outreach',
        tab: 'prospecting',
        expandMenu: 'sales',
        icon: Radar
      });
    }

    if (hasAppointments) {
      list.push({
        id: 'feat-appointments',
        title: 'Agenda',
        subtitle: 'Marcar compromissos e acompanhar confirmações automáticas no WhatsApp',
        group: 'Funções & Páginas',
        keywords: 'agenda agendamentos horarios servicos confirmacao whatsapp',
        tab: 'appointments',
        icon: Calendar
      });
    }

    if (hasDocuments) {
      list.push({
        id: 'feat-documents',
        title: 'Cobranças, Notas Fiscais & Boletos',
        subtitle: 'Emissão de cobranças com extração de NF/Boleto, avisos de vencimento e PDFs',
        group: 'Funções & Páginas',
        keywords: 'cobrancas documentos boletos pix comprovantes notas fiscais xml pdf financeiro',
        tab: 'documents',
        icon: CircleDollarSign
      });
    }

    list.push(
      {
        id: 'feat-whatsapp-sync',
        title: 'Sincronização WhatsApp (QR Code)',
        subtitle: 'Conectar número por QR Code ou código de pareamento, status e reiniciar sessão',
        group: 'Funções & Páginas',
        keywords:
          'sincronizacao conectar whatsapp qr code qrcode pareamento parear celular desconectar resetar numero',
        tab: 'whatsapp_sync',
        expandMenu: 'profile',
        icon: QrCode
      },
      {
        id: 'feat-ai-settings',
        title: 'Ajustes da IA & Humanização',
        subtitle: 'Nome do atendente, tom de voz, palavras proibidas, áudio, PDF, pin de mapa e anti-ban',
        group: 'Funções & Páginas',
        keywords:
          'ajustes ia persona tom de voz humanizacao palavras proibidas audio pdf reacoes mapa localizacao antiban review avaliacao',
        tab: 'ai_settings',
        expandMenu: 'profile',
        icon: Sliders
      },
      {
        id: 'feat-modules',
        title: 'Módulos & Recursos do Painel',
        subtitle: 'Ativar ou desativar estoque, serviços, agenda, documentos e chave API',
        group: 'Funções & Páginas',
        keywords: 'modulos recursos ativar desativar configuracoes chave api gemini perfil empresa',
        tab: 'settings',
        expandMenu: 'profile',
        icon: Layers
      },
      {
        id: 'feat-company-hours',
        title: 'Dados Comerciais, Horários & Feriados',
        subtitle: 'Endereço, unidades, Google Maps, link de avaliação, estacionamento e feriados BR',
        group: 'Funções & Páginas',
        keywords:
          'dados comerciais empresa endereco unidades horarios funcionamento expediente feriados google maps avaliacao estacionamento delivery redes sociais instagram',
        tab: 'profile_hours',
        expandMenu: 'profile',
        icon: Building2
      }
    );

    if (isSuperAdmin) {
      list.push({
        id: 'feat-superadmin',
        title: 'Super Admin',
        subtitle: 'Gerenciar todas as empresas, feature flags e banners da tela de login',
        group: 'Funções & Páginas',
        keywords: 'super admin administrador global empresas tenants banners slides login',
        tab: 'superadmin',
        icon: Lock
      });
    }

    return list;
  }, [hasStock, hasServices, hasSales, hasProspecting, hasAppointments, hasDocuments, isSuperAdmin]);

  // Autocomplete combinado: funções do sistema + dados reais do tenant
  const results = useMemo<SearchableItem[]>(() => {
    const q = normalizeStr(query);
    if (!q) {
      return baseFeatures.slice(0, 8);
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const matchesTokens = (haystack: string) => {
      const norm = normalizeStr(haystack);
      return tokens.every((tk) => norm.includes(tk));
    };

    const matchedFeatures = baseFeatures
      .filter((f) => matchesTokens(`${f.title} ${f.subtitle} ${f.keywords}`))
      .sort((a, b) => {
        const aTitle = normalizeStr(a.title).includes(q) ? 0 : 1;
        const bTitle = normalizeStr(b.title).includes(q) ? 0 : 1;
        return aTitle - bTitle;
      });

    const dynamicItems: SearchableItem[] = [];

    if (q.length >= 2) {
      if (hasStock && Array.isArray(catalog)) {
        for (const item of catalog) {
          if (dynamicItems.length >= 14) break;
          if (matchesTokens(`${item.name || ''} ${item.code || ''} ${item.category || ''} ${item.brand || ''}`)) {
            dynamicItems.push({
              id: `prod-${item.id}`,
              title: item.name,
              subtitle: `SKU ${item.code || '—'} · R$ ${Number(item.price || 0).toFixed(2).replace('.', ',')}`,
              group: 'Produtos',
              keywords: '',
              tab: 'catalog',
              expandMenu: 'catalog',
              prefillSearch: item.name,
              icon: Package
            });
          }
        }
      }

      if (hasServices && Array.isArray(services)) {
        for (const srv of services) {
          if (dynamicItems.length >= 18) break;
          if (matchesTokens(`${srv.name || ''} ${srv.category || ''} ${srv.description || ''}`)) {
            dynamicItems.push({
              id: `srv-${srv.id}`,
              title: srv.name,
              subtitle: `${srv.category || 'Serviço'} · R$ ${Number(srv.price || 0).toFixed(2).replace('.', ',')}`,
              group: 'Serviços',
              keywords: '',
              tab: 'services',
              expandMenu: 'services',
              prefillSearch: srv.name,
              icon: Scissors
            });
          }
        }
      }

      if (Array.isArray(contacts)) {
        for (const c of contacts) {
          if (dynamicItems.length >= 22) break;
          if (matchesTokens(`${c.name || ''} ${c.pushName || ''} ${c.phone || ''}`)) {
            dynamicItems.push({
              id: `contact-${c.id}`,
              title: c.name || c.pushName || c.phone,
              subtitle: `WhatsApp: ${c.phone}${c.aiBlocked ? ' · IA bloqueada' : ''}`,
              group: 'Contatos',
              keywords: '',
              tab: 'contacts',
              expandMenu: 'whatsapp',
              icon: Users
            });
          }
        }
      }

      if (Array.isArray(quickReplies)) {
        for (const qr of quickReplies) {
          if (dynamicItems.length >= 25) break;
          if (matchesTokens(`${qr.shortcut || ''} ${qr.title || ''} ${qr.content || ''}`)) {
            dynamicItems.push({
              id: `qr-${qr.id}`,
              title: `${qr.shortcut} — ${qr.title}`,
              subtitle: String(qr.content || '').slice(0, 70),
              group: 'Respostas Rápidas',
              keywords: '',
              tab: 'quickreplies',
              expandMenu: 'whatsapp',
              icon: Zap
            });
          }
        }
      }
    }

    return [...matchedFeatures, ...dynamicItems].slice(0, 12);
  }, [query, baseFeatures, hasStock, hasServices, catalog, services, contacts, quickReplies]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  // Atalho global Ctrl+K / Cmd+K
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', onGlobalKeyDown);
    return () => document.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  const updatePosition = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const popW = Math.min(440, window.innerWidth - 24);
    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = window.innerWidth - popW - 12;
    }
    left = Math.max(12, left);
    const maxTop = Math.max(16, window.innerHeight - 440);
    const top = Math.min(maxTop, rect.bottom + 8);
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (open) {
      updatePosition();
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResizeOrScroll = () => updatePosition();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open]);

  function handleSelect(item: SearchableItem) {
    onSelectResult(item);
    setOpen(false);
    setQuery('');
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      btnRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length > 0 ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  }

  // Agrupa resultados mantendo ordem de índice global para seleção por teclado
  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: SearchableItem; idx: number }>>();
    results.forEach((item, idx) => {
      const arr = map.get(item.group) || [];
      arr.push({ item, idx });
      map.set(item.group, arr);
    });
    return Array.from(map.entries());
  }, [results]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid="sidebar-global-search-btn"
        onClick={() => setOpen((o) => !o)}
        className={`${
          variant === 'ghost'
            ? `h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors flex items-center justify-center shrink-0 ${
                open ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]' : ''
              }`
            : `h-9 w-9 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)]/80 text-[var(--nx-text)] hover:border-[var(--nx-volt)] hover:shadow-[0_0_0_3px_var(--nx-primary-ring)] transition-all flex items-center justify-center shrink-0 ${
                open ? 'border-[var(--nx-volt)] shadow-[0_0_0_3px_var(--nx-primary-ring)]' : ''
              }`
        } ${className}`}
        aria-label="Pesquisar funções e itens no painel (Ctrl+K)"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Pesquisar no painel (Ctrl+K)"
      >
        <Search className="w-4 h-4" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[9996] flex flex-col justify-end"
              data-testid="global-search-mobile-overlay"
            >
              <div
                onClick={() => setOpen(false)}
                className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
              />
              <motion.div
                ref={popRef}
                role="dialog"
                aria-modal="true"
                aria-label="Busca rápida no painel"
                data-testid="global-search-popover"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.08, bottom: 0.4 }}
                onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
                  if (info.offset.y > 80 || info.velocity.y > 320) setOpen(false);
                }}
                className="relative z-10 w-full h-[84svh] max-h-[84svh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden"
                style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
              >
                {/* Alça de arrasto + Cabeçalho limpo mobile */}
                <div className="pt-3 pb-2 px-4 shrink-0">
                  <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-base font-bold text-[var(--nx-text)] tracking-tight">
                      Buscar no painel
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Fechar busca"
                      className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center active:scale-95 transition-transform"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Campo de busca amplo (16px evita zoom automático no iOS Safari) */}
                  <div className="flex items-center gap-2.5 px-3.5 h-12 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] focus-within:border-[var(--nx-primary)] focus-within:ring-2 focus-within:ring-[var(--nx-primary-ring)] transition-all">
                    <Search className="w-4 h-4 text-[var(--nx-subtle)] shrink-0" />
                    <input
                      ref={inputRef}
                      type="text"
                      inputMode="search"
                      enterKeyHint="search"
                      data-testid="global-search-input"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={handleInputKeyDown}
                      placeholder="Buscar função, produto, contato..."
                      className="flex-1 min-w-0 bg-transparent text-[16px] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          inputRef.current?.focus();
                        }}
                        className="w-7 h-7 rounded-full bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] flex items-center justify-center shrink-0"
                        aria-label="Limpar busca"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Lista touch-first sem legendas de teclado desktop */}
                <div
                  className="flex-1 overflow-y-auto px-3 pb-6 pt-1"
                  data-testid="global-search-results"
                >
                  {results.length === 0 ? (
                    <div className="py-12 px-4 text-center space-y-2">
                      <div className="text-sm font-semibold text-[var(--nx-text)]">
                        Nada encontrado para "{query}"
                      </div>
                      <p className="text-xs text-[var(--nx-muted)] leading-relaxed">
                        Tente "horário", "QR Code", "promoção", "bloquear IA" ou o nome de um item.
                      </p>
                    </div>
                  ) : (
                    grouped.map(([groupLabel, entries]) => (
                      <div key={groupLabel} className="mb-3 last:mb-0">
                        <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                          {groupLabel}
                        </div>
                        <div className="space-y-1.5">
                          {entries.map(({ item }) => {
                            const Icon = item.icon;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleSelect(item)}
                                className="w-full min-h-[58px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl bg-[var(--nx-bg)]/70 active:bg-[var(--nx-volt-surface)] border border-[var(--nx-border)] text-left transition-colors"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-[var(--nx-surface)] text-[var(--nx-text)] border border-[var(--nx-border)] shadow-xs">
                                    <Icon className="w-4 h-4" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[13.5px] font-semibold text-[var(--nx-text)] truncate leading-snug">
                                      {item.title}
                                    </div>
                                    <div className="text-[12px] text-[var(--nx-muted)] truncate mt-0.5">
                                      {item.subtitle}
                                    </div>
                                  </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-[var(--nx-subtle)] shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </div>
          ) : (
            <div
              ref={popRef}
              role="dialog"
              aria-label="Busca rápida no painel"
              data-testid="global-search-popover"
              className="nx-lang-popover fixed z-[9996] w-[440px] max-w-[calc(100vw-24px)] overflow-hidden"
              style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
            >
              {/* Campo de Busca Desktop */}
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--nx-border)]">
                <Search className="w-4 h-4 text-[var(--nx-subtle)] shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  data-testid="global-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Buscar função, configuração, produto, contato..."
                  className="flex-1 min-w-0 bg-transparent text-[13px] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="p-1 rounded-full text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                    aria-label="Limpar busca"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--nx-surface-alt)] text-[var(--nx-subtle)] border border-[var(--nx-border)]">
                  ESC
                </kbd>
              </div>

              {/* Autocomplete Desktop */}
              <div
                className="max-h-[340px] overflow-y-auto p-1.5"
                data-testid="global-search-results"
              >
                {results.length === 0 ? (
                  <div className="py-8 px-4 text-center space-y-1.5">
                    <div className="text-xs font-semibold text-[var(--nx-text)]">
                      Nada encontrado para "{query}"
                    </div>
                    <p className="text-[11px] text-[var(--nx-muted)]">
                      Tente termos como "horário", "QR Code", "promoção", "bloquear IA" ou o nome de um produto.
                    </p>
                  </div>
                ) : (
                  grouped.map(([groupLabel, entries]) => (
                    <div key={groupLabel} className="mb-1.5 last:mb-0">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                        {groupLabel}
                      </div>
                      <div className="space-y-0.5">
                        {entries.map(({ item, idx }) => {
                          const Icon = item.icon;
                          const isActive = idx === activeIndex;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onMouseEnter={() => setActiveIndex(idx)}
                              onClick={() => handleSelect(item)}
                              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                                isActive
                                  ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-text)]'
                                  : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]/80'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                                    isActive
                                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                                      : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border-[var(--nx-border)]'
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-[12.5px] font-semibold truncate leading-tight">
                                    {item.title}
                                  </div>
                                  <div className="text-[11px] text-[var(--nx-muted)] truncate mt-0.5">
                                    {item.subtitle}
                                  </div>
                                </div>
                              </div>
                              {isActive && (
                                <CornerDownLeft className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Rodapé informativo apenas no Desktop */}
              <div className="px-3.5 py-2 border-t border-[var(--nx-border)] bg-[var(--nx-bg)]/60 flex items-center justify-between text-[10.5px] text-[var(--nx-subtle)]">
                <span>↑↓ navegar · Enter abrir</span>
                <span>Atalho: Ctrl + K</span>
              </div>
            </div>
          ),
          document.body
        )}
    </>
  );
};

export default GlobalSearchPopover;
