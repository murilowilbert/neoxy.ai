/**
 * Teste Automatizado — Resolução Regional de Endereços pela IA (buscar_endereco_regiao)
 * Valida:
 *  - Separação automática de rua + número
 *  - Extração da região base da empresa (storeInfo / locations)
 *  - 1 resultado único -> RESOLVED (bairro, cidade, UF, CEP e endereço formatado)
 *  - Mesma rua em cidades diferentes da região -> AMBIGUOUS (lista ordenada por distância)
 *  - Desambiguação quando o cliente informa hintCity
 *  - Filtro regional (ignora resultados fora do estado/raio)
 *  - Rua inexistente -> NOT_FOUND
 *  - Disponível em Modo Triagem Estrita (ex: Desentupidora Guri com agenda OFF)
 */
const assert = require('assert');
const addressLookupService = require('../src/modules/business/addressLookupService');
const aiToolsService = require('../src/modules/ai/aiToolsService');
const promptFactory = require('../src/modules/ai/promptFactory');

async function run() {
  console.log('\n🗺️  Iniciando testes do Resolvedor Regional de Endereços (IA)...\n');

  // 1. splitStreetAndNumber
  const split1 = addressLookupService.splitStreetAndNumber('Rua Osvaldo Cruz, 417', '');
  assert.strictEqual(split1.street, 'Rua Osvaldo Cruz');
  assert.strictEqual(split1.number, '417');

  const split2 = addressLookupService.splitStreetAndNumber('Av. Presidente Castelo Branco nº 1020', '');
  assert.strictEqual(split2.street, 'Av. Presidente Castelo Branco');
  assert.strictEqual(split2.number, '1020');
  console.log('✅ [1/7] splitStreetAndNumber separa rua e número corretamente');

  // 2. extractTenantRegion
  const mockGuriTenant = {
    id: 'tenant-guri-test',
    name: 'Desentupidora Guri',
    parsedModules: ['services', 'appointments', 'sales'],
    parsedSettings: {
      storeInfo: {
        address: 'Av. Ildo Meneghetti, 500 - Centro, Igrejinha - RS',
        city: 'Igrejinha',
        state: 'RS',
        latitude: -29.5744,
        longitude: -50.7903
      },
      aiToolPolicies: {
        manage_appointments: 'OFF',
        query_availability: 'OFF',
        send_appointment_confirmation: 'OFF',
        create_quote: 'OFF',
        create_sale: 'OFF',
        send_billing: 'OFF',
        query_catalog_prices: 'ON',
        human_handoff: 'ON'
      }
    }
  };

  const region = addressLookupService.extractTenantRegion(mockGuriTenant);
  assert.strictEqual(region.city, 'Igrejinha');
  assert.strictEqual(region.state, 'RS');
  assert.strictEqual(region.latitude, -29.5744);
  assert.strictEqual(region.longitude, -50.7903);
  console.log('✅ [2/7] extractTenantRegion extrai cidade, UF e coordenadas da empresa');

  // 3. Caso RESOLVED (1 correspondência única na região)
  const resolved = await addressLookupService.resolveRegionalStreetAddress({
    street: 'Rua Osvaldo Cruz, 417',
    tenant: mockGuriTenant,
    fetcher: async () => [
      {
        lat: '-29.5750',
        lon: '-50.7910',
        address: {
          road: 'Rua Osvaldo Cruz',
          suburb: 'Centro',
          city: 'Igrejinha',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS',
          postcode: '95650-000'
        }
      }
    ]
  });
  assert.strictEqual(resolved.status, 'RESOLVED');
  assert.strictEqual(resolved.found, true);
  assert.strictEqual(resolved.ambiguous, false);
  assert.strictEqual(resolved.address.neighborhood, 'Centro');
  assert.strictEqual(resolved.address.city, 'Igrejinha');
  assert.strictEqual(resolved.address.state, 'RS');
  assert.strictEqual(resolved.address.number, '417');
  assert.ok(resolved.address.formatted.includes('Rua Osvaldo Cruz, 417, Centro, Igrejinha - RS'));
  console.log('✅ [3/7] Caso RESOLVED: preenche bairro, cidade, UF, CEP e endereço formatado');

  // 4. Caso AMBIGUOUS (mesma rua em cidades diferentes da região + filtro fora do RS)
  const ambiguous = await addressLookupService.resolveRegionalStreetAddress({
    street: 'Rua Independência',
    number: '250',
    tenant: mockGuriTenant,
    fetcher: async () => [
      // Cidade mais distante na região (Taquara, ~10km)
      {
        lat: '-29.6505',
        lon: '-50.7806',
        address: {
          road: 'Rua Independência',
          suburb: 'Centro',
          city: 'Taquara',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS'
        }
      },
      // Cidade-sede (Igrejinha, ~0.2km) -> deve vir primeiro na ordenação!
      {
        lat: '-29.5740',
        lon: '-50.7920',
        address: {
          road: 'Rua Independência',
          suburb: 'Viaduto',
          city: 'Igrejinha',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS'
        }
      },
      // Cidade vizinha (Três Coroas, ~6km)
      {
        lat: '-29.5169',
        lon: '-50.7782',
        address: {
          road: 'Rua Independência',
          suburb: 'Centro',
          city: 'Três Coroas',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS'
        }
      },
      // Resultado fora do estado (São Paulo) -> deve ser descartado!
      {
        lat: '-23.5505',
        lon: '-46.6333',
        address: {
          road: 'Rua Independência',
          suburb: 'Cambuci',
          city: 'São Paulo',
          state: 'São Paulo',
          'ISO3166-2-lvl4': 'BR-SP'
        }
      }
    ]
  });
  assert.strictEqual(ambiguous.status, 'AMBIGUOUS');
  assert.strictEqual(ambiguous.found, true);
  assert.strictEqual(ambiguous.ambiguous, true);
  assert.strictEqual(ambiguous.candidates.length, 3, 'Deve retornar 3 cidades da região e filtrar SP');
  assert.strictEqual(ambiguous.candidates[0].city, 'Igrejinha', 'Cidade mais próxima deve vir primeiro');
  assert.strictEqual(ambiguous.candidates[1].city, 'Três Coroas');
  assert.strictEqual(ambiguous.candidates[2].city, 'Taquara');
  assert.ok(ambiguous.candidates[0].formatted.includes('250'));
  console.log('✅ [4/7] Caso AMBIGUOUS: lista cidades da região ordenadas por proximidade e filtra outro estado');

  // 5. Desambiguação por hintCity
  const disambiguated = await addressLookupService.resolveRegionalStreetAddress({
    street: 'Rua Independência',
    number: '250',
    hintCity: 'Taquara',
    tenant: mockGuriTenant,
    fetcher: async () => [
      {
        lat: '-29.6505',
        lon: '-50.7806',
        address: {
          road: 'Rua Independência',
          suburb: 'Centro',
          city: 'Taquara',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS'
        }
      },
      {
        lat: '-29.5740',
        lon: '-50.7920',
        address: {
          road: 'Rua Independência',
          suburb: 'Viaduto',
          city: 'Igrejinha',
          state: 'Rio Grande do Sul',
          'ISO3166-2-lvl4': 'BR-RS'
        }
      }
    ]
  });
  assert.strictEqual(disambiguated.status, 'RESOLVED');
  assert.strictEqual(disambiguated.address.city, 'Taquara');
  console.log('✅ [5/7] Desambiguação por hintCity resolve para a cidade informada');

  // 6. Caso NOT_FOUND
  const notFound = await addressLookupService.resolveRegionalStreetAddress({
    street: 'Rua Inexistente XYZ 999',
    tenant: mockGuriTenant,
    fetcher: async () => []
  });
  assert.strictEqual(notFound.status, 'NOT_FOUND');
  assert.strictEqual(notFound.found, false);
  assert.strictEqual(notFound.ambiguous, false);
  console.log('✅ [6/7] Caso NOT_FOUND: orienta a IA a perguntar bairro e cidade');

  // 7. Governança e Prompt (disponível mesmo em Modo Triagem Estrita com agenda OFF)
  const decls = aiToolsService.getToolDeclarations(mockGuriTenant);
  const declNames = decls.map((d) => d.name);
  assert.ok(declNames.includes('buscar_endereco_regiao'), 'buscar_endereco_regiao deve estar ativa na triagem');
  assert.ok(!declNames.includes('agendar_servico'), 'agendar_servico continua bloqueada na Desentupidora Guri');
  assert.ok(!declNames.includes('verificar_disponibilidade_dia'), 'verificar_disponibilidade_dia continua bloqueada');

  const prompt = promptFactory.buildSystemPrompt(mockGuriTenant);
  assert.ok(prompt.includes('buscar_endereco_regiao'), 'Prompt deve instruir a IA sobre buscar_endereco_regiao');
  console.log('✅ [7/7] Ferramenta ativa no Modo Triagem Estrita (Guri) sem liberar agendamento');

  console.log('\n🎉 Todos os 7 testes do Resolvedor Regional de Endereços passaram!\n');
}

run().catch((err) => {
  console.error('❌ Falha nos testes de endereço regional:', err);
  process.exit(1);
});
