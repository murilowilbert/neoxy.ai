const Fuse = require('fuse.js');
const prisma = require('../../../database/prisma');
const StockAdapterInterface = require('./stockAdapterInterface');
const crmExtensions = require('../../business/crmExtensionsService');
const { logger } = require('../../../config');

// Cache em memória de itens de banco por tenant
const tenantDbCaches = new Map();
const CACHE_TTL_MS = 30 * 1000;

class DatabaseStockAdapter extends StockAdapterInterface {
  async loadCatalog(tenant, forceRefresh = false) {
    const tenantId = tenant.id;
    const cached = tenantDbCaches.get(tenantId);
    if (!forceRefresh && cached && (Date.now() - cached.lastFetch < CACHE_TTL_MS)) {
      return cached;
    }

    const [items, services, activePromotions] = await Promise.all([
      prisma.catalogItem.findMany({ where: { tenantId } }),
      prisma.serviceItem.findMany({ where: { tenantId, active: true } }),
      crmExtensions.getActivePromotions(tenantId).catch(() => [])
    ]);

    const annotatedProducts = crmExtensions.annotateCatalogWithPromotions(items, activePromotions);
    const annotatedServices = crmExtensions.annotateServicesWithPromotions(services, activePromotions);

    const tenantLocations = Array.isArray(tenant?.parsedSettings?.storeInfo?.locations)
      ? tenant.parsedSettings.storeInfo.locations
      : [];
    const locNameById = new Map(tenantLocations.map((l) => [l.id, l.name || l.city || 'Unidade']));

    const resolveLocationNames = (rawIds) => {
      if (!rawIds || tenantLocations.length <= 1) return null;
      let ids = rawIds;
      if (typeof rawIds === 'string') {
        try {
          ids = JSON.parse(rawIds);
        } catch {
          ids = [];
        }
      }
      if (!Array.isArray(ids) || ids.length === 0) return null;
      const names = ids.map((id) => locNameById.get(id)).filter(Boolean);
      return names.length > 0 ? names : null;
    };

    const normalizedProducts = annotatedProducts.map((item) => {
      const unidades = resolveLocationNames(item.availableLocationIds);
      return {
        tipo: 'produto',
        código: item.code,
        'modelo/produto': item.name,
        ...(item.description ? { descrição: item.description } : {}),
        preço: item.price ? `R$${item.price.toFixed(2).replace('.', ',')}` : '',
        ...(item.activePromotion
          ? {
              preço_promocional: `R$${item.effectivePrice.toFixed(2).replace('.', ',')}`,
              promoção_ativa: `${item.activePromotion.name} (${item.discountPct}% OFF)`
            }
          : {}),
        ...(unidades ? { disponível_em: unidades.join(', ') } : {}),
        estoque: item.stockQty,
        categoria_geral: item.category || 'Geral',
        marca: item.brand || '',
        _temFoto: Boolean(item.hasPhoto || item.imageUrl)
      };
    });

    const normalizedServices = annotatedServices.map((srv) => {
      let parsedTiers = null;
      const rawTiers = srv.variants || srv.priceTiers;
      if (rawTiers) {
        try {
          const tiers = typeof rawTiers === 'string' ? JSON.parse(rawTiers) : rawTiers;
          if (Array.isArray(tiers) && tiers.length > 0) {
            parsedTiers = tiers.map((t) => ({
              porte: t.label || t.size || t.name,
              ...(t.durationMinutes ? { duração_min: Number(t.durationMinutes) } : {}),
              preço: Number.isFinite(Number(t.price)) ? `R$${Number(t.price).toFixed(2).replace('.', ',')}` : 'Sob orçamento'
            }));
          }
        } catch {}
      }
      const unidades = resolveLocationNames(srv.availableLocationIds);
      const basePriceLabel =
        srv.price && Number(srv.price) > 0
          ? `R$${Number(srv.price).toFixed(2).replace('.', ',')}`
          : parsedTiers
          ? 'Conforme porte/opção'
          : 'Sob orçamento';
      return {
        tipo: 'serviço',
        código: srv.sku || srv.id.slice(0, 8),
        'modelo/produto': srv.name,
        ...(srv.description ? { descrição: srv.description } : {}),
        preço: basePriceLabel,
        ...(parsedTiers ? { preços_por_porte: parsedTiers } : {}),
        ...(srv.activePromotion
          ? {
              preço_promocional: `R$${srv.effectivePrice.toFixed(2).replace('.', ',')}`,
              promoção_ativa: `${srv.activePromotion.name} (${srv.discountPct}% OFF)`
            }
          : {}),
        ...(unidades ? { disponível_em: unidades.join(', ') } : {}),
        duração_min: srv.durationMinutes,
        ...(srv.unit ? { unidade: srv.unit } : {}),
        categoria_geral: srv.category || 'Serviços',
        marca: srv.brand || '',
        _temFoto: Boolean(srv.imageUrl)
      };
    });

    const normalizedItems = [...normalizedProducts, ...normalizedServices];

    const fuse = new Fuse(normalizedItems, {
      keys: [
        { name: 'modelo/produto', weight: 0.7 },
        { name: 'código', weight: 0.9 },
        { name: 'categoria_geral', weight: 0.55 },
        { name: 'marca', weight: 0.5 },
        { name: 'descrição', weight: 0.35 }
      ],
      includeScore: true,
      minMatchCharLength: 3,
      threshold: 0.28
    });

    const entry = { data: normalizedItems, fuse, lastFetch: Date.now() };
    tenantDbCaches.set(tenantId, entry);
    return entry;
  }

  async search(tenant, query) {
    if (!query) return [];
    const { fuse } = await this.loadCatalog(tenant);
    if (!fuse) return [];

    const norm = (s) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const queryTokens = norm(query)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);

    const results = fuse.search(query, { limit: 15 });
    const filtered = results.filter((r) => {
      if (queryTokens.length === 0) return true;
      const itemText = norm(
        [
          r.item['modelo/produto'],
          r.item['código'],
          r.item['categoria_geral'],
          r.item['marca'],
          r.item['descrição']
        ]
          .filter(Boolean)
          .join(' ')
      );
      const itemWords = itemText.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
      // Exige que ao menos um token da busca tenha correspondência real de palavra/prefixo (evita "cimento" casar com sufixo de "desentupimento")
      return queryTokens.some((qt) => {
        if (itemText.includes(qt) && qt.length >= 3) {
          // Para evitar match apenas no meio de palavra longa, confere início de palavra ou código
          if (itemWords.some((w) => w.startsWith(qt) || qt.startsWith(w))) return true;
          if (norm(r.item['código']).includes(qt)) return true;
        }
        if (qt.length >= 4) {
          const pref = qt.slice(0, 3);
          return itemWords.some((w) => w.startsWith(pref) && Math.abs(w.length - qt.length) <= 4);
        }
        return itemWords.includes(qt);
      });
    });

    return filtered.map((r) => ({ ...r.item, _relevancia: r.score }));
  }

  async listOverview(tenant, limit = 20) {
    const { data } = await this.loadCatalog(tenant);
    if (!Array.isArray(data) || data.length === 0) return [];
    return data.slice(0, Math.max(1, Math.min(30, limit)));
  }

  async refreshCache(tenant) {
    return this.loadCatalog(tenant, true);
  }
}

module.exports = new DatabaseStockAdapter();
