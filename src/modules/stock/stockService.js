const googleSheetsAdapter = require('./adapters/googleSheetsAdapter');
const databaseAdapter = require('./adapters/databaseAdapter');
const { logger } = require('../../config');

const STOP_WORDS = new Set([
  'voces', 'vocês', 'voce', 'você', 'tem', 'temos', 'têm', 'algum', 'alguma',
  'de', 'da', 'do', 'dos', 'das', 'um', 'uma', 'uns', 'umas', 'quais', 'qual',
  'o', 'a', 'os', 'as', 'e', 'ou', 'quero', 'queria', 'gostaria', 'saber', 'se',
  'por', 'favor', 'como', 'funciona', 'para', 'pra', 'pro', 'que', 'serve',
  'marca', 'marcas', 'modelo', 'modelos', 'ola', 'olá', 'bom', 'boa', 'dia',
  'tarde', 'noite', 'tudo', 'bem', 'certo', 'preciso', 'vende', 'vendem',
  'teria', 'comprar', 'preço', 'preco', 'valor', 'quanto', 'custa'
]);

function cleanSearchQuery(query) {
  if (!query || typeof query !== 'string') return '';
  const tokens = query
    .toLowerCase()
    .replace(/[?,.!\n:;\-_/\\()]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1 && !STOP_WORDS.has(t));

  return tokens.join(' ');
}

function isBroadCatalogOverviewQuery(query) {
  const norm = String(query || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!norm) return false;
  return (
    /\b(quais|que|todos|lista|listar|tabela|catalogo|cardapio|menu|opcoes)\b[\s\S]{0,28}\b(servicos?|produtos?|itens|precos?|valores|atendimentos?|promocoes?|ofertas?)\b/.test(norm) ||
    /\b(o que|oque)\s+(?:voces|vcs|a empresa|a loja)\s+(?:fazem|faz|oferecem|oferece|vendem|vende|atendem|atende|tem)\b/.test(norm) ||
    /\b(quais|tem)\s+(?:promocoes?|ofertas?|descontos?)\b/.test(norm) ||
    /^(catalogo|cardapio|menu|servicos|produtos|tabela de precos|precos|promocoes)\??$/.test(norm)
  );
}

class StockService {
  getAdapter(tenant) {
    const type = tenant.parsedSettings?.catalogSource?.type || 'database';
    if (type === 'google_sheets_csv' && tenant.parsedSettings?.catalogSource?.url && tenant.slug !== 'ferragens-demo') {
      return googleSheetsAdapter;
    }
    return databaseAdapter;
  }

  async searchProduct(tenant, query) {
    try {
      const adapter = this.getAdapter(tenant);
      const cleanedQuery = cleanSearchQuery(query);

      // 0. Pergunta ampla sobre serviços/catálogo/cardápio/promoções -> entrega visão real do cadastro
      if (isBroadCatalogOverviewQuery(query) && typeof adapter.listOverview === 'function') {
        const overview = await adapter.listOverview(tenant, 20);
        if (overview && overview.length > 0) {
          return overview;
        }
      }

      // 1. Busca com query limpa
      let results = [];
      if (cleanedQuery) {
        results = await adapter.search(tenant, cleanedQuery);
      }

      // 2. Fallback: se não achar nada, tenta a query bruta
      if ((!results || results.length === 0) && query) {
        results = await adapter.search(tenant, query);
      }

      // 3. Fallback inteligente: busca individual por palavras-chave principais
      if ((!results || results.length === 0) && cleanedQuery) {
        const keywords = cleanedQuery.split(/\s+/).filter(k => k.length >= 3);
        for (const kw of keywords) {
          const kwResults = await adapter.search(tenant, kw);
          if (kwResults && kwResults.length > 0) {
            results = kwResults;
            break;
          }
        }
      }

      return results || [];
    } catch (err) {
      logger.error({ err: err.message, tenantId: tenant.id, query }, 'Erro ao buscar produto no catálogo');
      return [];
    }
  }

  async refreshCache(tenant) {
    const adapter = this.getAdapter(tenant);
    return adapter.refreshCache(tenant);
  }
}

module.exports = new StockService();
