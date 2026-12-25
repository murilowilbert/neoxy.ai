/**
 * Serviço de Ferramentas em Tempo Real (Gemini Function Calling) — NEO
 * Permite à IA consultar e operar com segurança sobre dados REAIS do tenant:
 *  - Disponibilidade, ocupação (disponível/quase cheio/cheio/fechado), feriados e horários especiais
 *  - Próximos dias disponíveis (considerando duração inteira e equipe)
 *  - Catálogo, estoque, serviços e durações padrão
 *  - Agendar, cancelar e remarcar compromissos (com lock anti-conflito e isolamento Anti-IDOR)
 *  - Consultar cobranças e orçamentos do próprio cliente
 */
const { SchemaType } = require('@google/generative-ai');
const prisma = require('../../database/prisma');
const agendaService = require('../business/agendaService');
const stockService = require('../stock/stockService');
const billingService = require('../business/billingService');
const salesService = require('../business/salesService');
const addressLookupService = require('../business/addressLookupService');
const toolGovernanceService = require('./toolGovernanceService');
const auditService = require('../audit/auditService');
const { logger } = require('../../config');

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatMoneyBr(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return 'R$ 0,00';
  return `R$ ${n.toFixed(2).replace('.', ',')}`;
}

async function resolveServiceAndDuration(tenantId, { serviceName, durationMinutes } = {}) {
  let matchedService = null;
  if (serviceName) {
    const services = await prisma.serviceItem.findMany({
      where: { tenantId, active: true }
    });
    const norm = normalizeText(serviceName);
    matchedService =
      services.find((s) => normalizeText(s.name) === norm) ||
      services.find((s) => norm && (normalizeText(s.name).includes(norm) || norm.includes(normalizeText(s.name)))) ||
      null;
  }

  let resolvedDuration = null;
  if (durationMinutes !== undefined && durationMinutes !== null && Number(durationMinutes) > 0) {
    resolvedDuration = Math.max(15, Math.min(480, Math.round(Number(durationMinutes))));
  } else if (matchedService?.durationMinutes) {
    resolvedDuration = Math.max(15, Math.min(480, Number(matchedService.durationMinutes)));
  } else {
    resolvedDuration = 60;
  }

  return { matchedService, resolvedDuration };
}

async function resolveProfessional(tenantId, professionalName) {
  if (!professionalName) return null;
  const rawProfs = await prisma.professional.findMany({
    where: { tenantId, active: true },
    select: { id: true, name: true, role: true, availableScopes: true }
  });
  const profs = rawProfs.filter((p) => {
    try {
      const scopes = p.availableScopes ? JSON.parse(p.availableScopes) : ['inbox', 'sales', 'agenda'];
      return !Array.isArray(scopes) || scopes.includes('agenda');
    } catch {
      return true;
    }
  });
  const norm = normalizeText(professionalName);
  return (
    profs.find((p) => normalizeText(p.name) === norm) ||
    profs.find((p) => norm && (normalizeText(p.name).includes(norm) || norm.includes(normalizeText(p.name)))) ||
    null
  );
}

function parseCustomFieldsArg(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * Declarações de ferramentas filtradas pelos módulos ativos do estabelecimento.
 */
function getToolDeclarations(tenant, { isAgendaStaff = false, activeProspectLead = null } = {}) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  const hasAppointments = mods.includes('appointments');
  const hasServices = mods.includes('services');
  const hasStock = mods.includes('stock');
  const hasBilling = mods.includes('documents');
  const hasSales = mods.includes('sales');
  const hasProspecting = mods.includes('prospecting');

  const declarations = [];

  if (hasAppointments) {
    declarations.push(
      {
        name: 'verificar_disponibilidade_dia',
        description:
          'Consulta a disponibilidade REAL de um dia específico na agenda (calcula expediente comercial, feriados, horários especiais, duração inteira do serviço, equipe e porcentagem de ocupação). Se o dia estiver cheio ou fechado, também retorna os próximos dias disponíveis.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            date: {
              type: SchemaType.STRING,
              description: 'Data no formato YYYY-MM-DD.'
            },
            serviceName: {
              type: SchemaType.STRING,
              description: 'Nome do serviço (opcional, usado para aplicar a duração padrão do serviço).'
            },
            durationMinutes: {
              type: SchemaType.INTEGER,
              description: 'Duração desejada em minutos (opcional, sobrescreve a duração padrão do serviço).'
            },
            professionalName: {
              type: SchemaType.STRING,
              description: 'Nome do profissional ou equipe desejada (opcional).'
            }
          },
          required: ['date']
        }
      },
      {
        name: 'buscar_proximos_dias_disponiveis',
        description:
          'Busca os próximos dias mais próximos com horários disponíveis que comportem a duração inteira do serviço. Ideal quando o dia desejado está cheio ou fechado (feriado/folga).',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            fromDate: {
              type: SchemaType.STRING,
              description: 'Data inicial de busca no formato YYYY-MM-DD (opcional; padrão hoje).'
            },
            serviceName: {
              type: SchemaType.STRING,
              description: 'Nome do serviço (opcional).'
            },
            durationMinutes: {
              type: SchemaType.INTEGER,
              description: 'Duração em minutos (opcional).'
            },
            professionalName: {
              type: SchemaType.STRING,
              description: 'Nome do profissional ou equipe (opcional).'
            },
            limit: {
              type: SchemaType.INTEGER,
              description: 'Quantidade máxima de dias para retornar (1 a 7, padrão 4).'
            }
          }
        }
      },
      {
        name: 'listar_agendamentos_cliente',
        description: isAgendaStaff
          ? 'Lista agendamentos ativos da agenda da empresa (pode filtrar por nome do cliente ou data).'
          : 'Lista os compromissos futuros ou recentes pertencentes ao próprio cliente desta conversa.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            customerQuery: {
              type: SchemaType.STRING,
              description: 'Nome do cliente para filtrar (somente para equipe interna).'
            },
            date: {
              type: SchemaType.STRING,
              description: 'Data YYYY-MM-DD para filtrar (opcional).'
            }
          }
        }
      },
      {
        name: 'agendar_servico',
        description:
          'Tenta gravar um agendamento na agenda com validação atômica anti-conflito, checagem de feriados/expediente e duração inteira. Só execute após confirmação explícita do cliente.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            customerName: { type: SchemaType.STRING, description: 'Nome do cliente.' },
            serviceName: { type: SchemaType.STRING, description: 'Nome do serviço.' },
            date: { type: SchemaType.STRING, description: 'Data no formato YYYY-MM-DD.' },
            time: { type: SchemaType.STRING, description: 'Horário no formato HH:mm.' },
            durationMinutes: {
              type: SchemaType.INTEGER,
              description: 'Duração em minutos (opcional; padrão duração do serviço).'
            },
            professionalName: { type: SchemaType.STRING, description: 'Profissional/equipe (opcional).' },
            address: { type: SchemaType.STRING, description: 'Endereço do atendimento (opcional).' }
          },
          required: ['serviceName', 'date', 'time']
        }
      },
      {
        name: 'confirmar_agendamento',
        description:
          'Confirma ou reconfirma um compromisso existente pertencente ao próprio cliente desta conversa.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            appointmentId: { type: SchemaType.STRING, description: 'ID do compromisso (opcional).' }
          }
        }
      },
      {
        name: 'cancelar_agendamento',
        description:
          'Cancela um compromisso existente na agenda e libera imediatamente o horário para novas marcações.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            appointmentId: { type: SchemaType.STRING, description: 'ID do compromisso (opcional).' },
            customerQuery: {
              type: SchemaType.STRING,
              description: 'Nome do cliente (somente equipe interna).'
            },
            reason: { type: SchemaType.STRING, description: 'Motivo do cancelamento.' }
          }
        }
      },
      {
        name: 'remarcar_agendamento',
        description:
          'Remarca um compromisso existente do cliente para nova data/horário (valida conflitos, feriados e duração inteira).',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            appointmentId: { type: SchemaType.STRING, description: 'ID do compromisso (opcional).' },
            newDate: { type: SchemaType.STRING, description: 'Nova data YYYY-MM-DD.' },
            newTime: { type: SchemaType.STRING, description: 'Novo horário HH:mm.' },
            reason: { type: SchemaType.STRING, description: 'Motivo ou observação.' }
          },
          required: ['newDate', 'newTime']
        }
      }
    );
  }

  if (hasServices || hasAppointments) {
    declarations.push({
      name: 'listar_servicos_e_duracoes',
      description: 'Lista os serviços ativos cadastrados com preço, variações e duração padrão em minutos.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          query: { type: SchemaType.STRING, description: 'Termo de filtro opcional.' }
        }
      }
    });
  }

  if (hasStock || hasServices) {
    declarations.push({
      name: 'consultar_catalogo_estoque',
      description: 'Consulta produtos e serviços REAIS cadastrados no estoque/catálogo da empresa (Zero-Invenção).',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          query: { type: SchemaType.STRING, description: 'Nome, código ou categoria pesquisada.' }
        },
        required: ['query']
      }
    });
  }

  if (hasBilling || hasSales) {
    declarations.push({
      name: 'consultar_cobrancas_e_orcamentos',
      description:
        'Consulta cobranças (em aberto, vencendo, atrasadas e histórico recente pago) e orçamentos/vendas pertencentes exclusivamente a este cliente, trazendo TODOS os detalhes reais: serviço, equipe/responsável, equipamentos, metragens, endereço, forma de pagamento, observações, anexos disponíveis (NF/Boleto) e vínculo entre cobrança e orçamento.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          query: {
            type: SchemaType.STRING,
            description: 'Filtro opcional por código do orçamento, serviço, título ou palavra-chave.'
          },
          amount: {
            type: SchemaType.NUMBER,
            description: 'Valor aproximado em reais (opcional, ex: 1230).'
          },
          includePaid: {
            type: SchemaType.BOOLEAN,
            description: 'Se deve incluir histórico recente de cobranças pagas (padrão true).'
          },
          cpfCnpj: {
            type: SchemaType.STRING,
            description:
              'CPF (11 dígitos) ou CNPJ (14 dígitos) informado pelo cliente para consultar cobranças/orçamentos no nome da empresa ou de outro documento.'
          }
        }
      }
    });
  }

  if (hasSales) {
    declarations.push({
      name: 'enviar_orcamento_pdf',
      description:
        'Envia diretamente o PDF oficial de um orçamento/venda pertencente exclusivamente a este cliente (via WhatsApp ou E-mail). Pode identificar o orçamento por quoteId, code (ex: Q2PH), amount (ex: 1230) ou cpfCnpj.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          quoteId: { type: SchemaType.STRING, description: 'ID exato do orçamento (opcional).' },
          code: { type: SchemaType.STRING, description: 'Código do orçamento sem ou com # (opcional, ex: Q2PH).' },
          amount: { type: SchemaType.NUMBER, description: 'Valor aproximado do orçamento em reais (opcional).' },
          cpfCnpj: { type: SchemaType.STRING, description: 'CPF ou CNPJ da empresa/cliente quando informado (opcional).' },
          channel: {
            type: SchemaType.STRING,
            description: 'Canal de envio: "whatsapp" (padrão) ou "email".'
          }
        }
      }
    });
  }

  if (hasBilling) {
    declarations.push({
      name: 'enviar_documentos_cobranca',
      description:
        'Envia os PDFs de Nota Fiscal e/ou Boleto de uma cobrança pertencente exclusivamente a este cliente (via WhatsApp ou E-mail). Se a cobrança não tiver PDF de NF/Boleto anexado, retorna o vínculo com o orçamento (linkedQuoteId / linkedQuoteCode) para envio via enviar_orcamento_pdf.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          billingId: { type: SchemaType.STRING, description: 'ID exato da cobrança (opcional).' },
          query: { type: SchemaType.STRING, description: 'Filtro por código, título ou serviço (opcional).' },
          amount: { type: SchemaType.NUMBER, description: 'Valor aproximado da cobrança em reais (opcional).' },
          cpfCnpj: { type: SchemaType.STRING, description: 'CPF ou CNPJ da empresa/cliente quando informado (opcional).' },
          channel: {
            type: SchemaType.STRING,
            description: 'Canal de envio: "whatsapp" (padrão) ou "email".'
          }
        }
      }
    });
  }

  if (hasProspecting && activeProspectLead?.id) {
    declarations.push({
      name: 'classificar_lead_prospeccao',
      description:
        'Classifica obrigatoriamente a resposta de um estabelecimento abordado pela Prospecção Regional. Chame OPT_OUT se pediu para parar de receber mensagens, REJECTED se recusou com educação ou já tem fornecedor, INTERESTED se demonstrou interesse/pediu detalhes/valores, ou HOT se pediu orçamento/agendamento imediatamente.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          stage: {
            type: SchemaType.STRING,
            description: 'Estágio: "OPT_OUT", "REJECTED", "INTERESTED" ou "HOT".'
          },
          summary: {
            type: SchemaType.STRING,
            description: 'Resumo curto (1 frase) do que o contato respondeu.'
          },
          reason: {
            type: SchemaType.STRING,
            description: 'Motivo objetivo da classificação.'
          }
        },
        required: ['stage', 'summary']
      }
    });
  }

  // Ferramentas adicionais governadas por política (Stage 1)
  if (hasAppointments) {
    declarations.push({
      name: 'enviar_confirmacao_agendamento',
      description: 'Envia ou dispara confirmação de agendamento existente para o cliente.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          appointmentId: { type: SchemaType.STRING, description: 'ID do compromisso.' }
        },
        required: ['appointmentId']
      }
    });
  }

  if (hasSales) {
    declarations.push(
      {
        name: 'criar_orcamento',
        description: 'Cria uma solicitação/registro de orçamento com os dados coletados do cliente.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            customerName: { type: SchemaType.STRING, description: 'Nome ou empresa do cliente.' },
            customerDocument: { type: SchemaType.STRING, description: 'CPF ou CNPJ (opcional).' },
            customerEmail: { type: SchemaType.STRING, description: 'E-mail (opcional).' },
            address: { type: SchemaType.STRING, description: 'Endereço completo do serviço (opcional).' },
            serviceDescription: { type: SchemaType.STRING, description: 'Descrição do serviço solicitado.' },
            paymentMethod: { type: SchemaType.STRING, description: 'Forma de pagamento preferida (opcional).' },
            referralSource: { type: SchemaType.STRING, description: 'Como o cliente nos encontrou (opcional).' },
            customFieldsData: { type: SchemaType.STRING, description: 'JSON opcional com respostas de campos personalizados do orçamento.' },
            notes: { type: SchemaType.STRING, description: 'Observações extras (opcional).' }
          },
          required: ['serviceDescription']
        }
      },
      {
        name: 'criar_venda',
        description: 'Registra/finaliza uma venda para o cliente a partir de um orçamento ou pedido.',
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            quoteId: { type: SchemaType.STRING, description: 'ID do orçamento existente (opcional).' },
            serviceDescription: { type: SchemaType.STRING, description: 'Descrição do item/serviço.' },
            amount: { type: SchemaType.NUMBER, description: 'Valor total em reais (opcional).' },
            paymentMethod: { type: SchemaType.STRING, description: 'Forma de pagamento (opcional).' }
          }
        }
      }
    );
  }

  if (hasBilling) {
    declarations.push({
      name: 'enviar_cobranca',
      description: 'Envia cobrança (boleto/NF/aviso) para o próprio cliente.',
      parameters: {
        type: SchemaType.OBJECT,
        properties: {
          billingId: { type: SchemaType.STRING, description: 'ID da cobrança (opcional).' },
          query: { type: SchemaType.STRING, description: 'Termo ou código da cobrança (opcional).' },
          channel: { type: SchemaType.STRING, description: '"whatsapp" ou "email".' }
        }
      }
    });
  }

  // Consulta regional de endereço por rua/número: auxiliar de triagem somente leitura (sempre disponível)
  declarations.push({
    name: 'buscar_endereco_regiao',
    description:
      'Busca automaticamente o bairro, cidade, UF e CEP na região de atuação da empresa quando o cliente informa apenas o nome da rua e o número (por texto ou áudio) sem dizer bairro ou cidade. Se existir mais de uma cidade/bairro na região com essa mesma rua, retorna status AMBIGUOUS com a lista de opções para você perguntar ao cliente.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        street: {
          type: SchemaType.STRING,
          description: 'Nome da rua/avenida informado pelo cliente (ex: "Rua Osvaldo Cruz").'
        },
        number: {
          type: SchemaType.STRING,
          description: 'Número do imóvel, se informado pelo cliente (ex: "417").'
        },
        hintCity: {
          type: SchemaType.STRING,
          description: 'Cidade, caso o cliente já tenha citado (opcional).'
        },
        hintState: {
          type: SchemaType.STRING,
          description: 'Sigla do estado/UF, se informada (opcional, ex: "RS").'
        }
      },
      required: ['street']
    }
  });

  // Transferir para humano: SEMPRE ligada (não pode ser desativada)
  declarations.push({
    name: 'transferir_para_humano',
    description:
      'Encaminha a conversa para um atendente humano da equipe. Use após concluir a triagem ou sempre que o cliente pedir para falar com alguém.',
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        reason: { type: SchemaType.STRING, description: 'Motivo resumido da transferência.' },
        summary: { type: SchemaType.STRING, description: 'Resumo curto dos dados já coletados.' }
      }
    }
  });

  // Filtro estrito pela matriz de governança (`aiToolPolicies` + cascata de módulos)
  return declarations.filter((decl) => {
    if (decl.name === 'transferir_para_humano' || decl.name === 'buscar_endereco_regiao') return true;
    // Operadores internos autorizados (!agenda) mantêm acesso independente às ferramentas de agenda somente se o módulo appointments estiver ativo
    if (isAgendaStaff && hasAppointments && ['verificar_disponibilidade_dia', 'buscar_proximos_dias_disponiveis', 'listar_agendamentos_cliente', 'agendar_servico', 'remarcar_agendamento', 'cancelar_agendamento'].includes(decl.name)) {
      return true;
    }
    const mode = toolGovernanceService.getEffectiveModeForGeminiTool(tenant, decl.name);
    return mode !== 'OFF';
  });
}

/**
 * Executa uma ferramenta chamada pela IA com isolamento estrito por tenantId e Anti-IDOR.
 */
async function executeToolCall(
  name,
  args = {},
  {
    tenant,
    customerPhone = '',
    customerName = '',
    isAgendaStaff = false,
    instanceName = null,
    overrideCfg = null,
    toolSideEffects = null,
    activeProspectLead = null,
    ephemeral = false,
    toolContext = null
  } = {}
) {
  if (!tenant?.id) {
    return { error: 'Tenant não identificado.' };
  }
  const isEphemeral = Boolean(ephemeral || toolContext?.ephemeral);
  const safeArgs = args && typeof args === 'object' ? args : {};
  const tz = agendaService.getTenantTimeZone(tenant);

  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  const hasAppointments = mods.includes('appointments');
  const hasServices = mods.includes('services');
  const hasStock = mods.includes('stock');
  const hasBilling = mods.includes('documents');
  const hasSales = mods.includes('sales');
  const hasProspecting = mods.includes('prospecting');

  // Guarda central de governança no servidor (impede execução mesmo se o modelo tentar chamar ferramenta desligada)
  const toolKey = toolGovernanceService.getToolKeyForGeminiTool(name);
  const staffExemptTools = new Set([
    'verificar_disponibilidade_dia',
    'buscar_proximos_dias_disponiveis',
    'listar_agendamentos_cliente',
    'agendar_servico',
    'remarcar_agendamento',
    'cancelar_agendamento'
  ]);
  const isStaffExempt = Boolean(isAgendaStaff && hasAppointments && staffExemptTools.has(name));

  const recordBlockedTool = async (reason, errorMsg) => {
    if (!isEphemeral) {
      await auditService.recordAuditLog({
        tenantId: tenant.id,
        actorType: 'AI_AGENT',
        action: 'AI_TOOL_BLOCKED',
        entityType: 'AiTool',
        entityId: name,
        metadata: { toolKey, customerPhone, args: safeArgs, reason }
      });
    }
    if (toolSideEffects) {
      if (!Array.isArray(toolSideEffects.blockedTools)) toolSideEffects.blockedTools = [];
      toolSideEffects.blockedTools.push(name);
    }
    return {
      blocked: true,
      ...(isEphemeral ? { simulated: true } : {}),
      tool: name,
      error: errorMsg
    };
  };

  const recordSimulatedAction = (extra = {}) => {
    if (toolSideEffects) {
      if (!Array.isArray(toolSideEffects.simulatedActions)) toolSideEffects.simulatedActions = [];
      toolSideEffects.simulatedActions.push({
        tool: name,
        args: safeArgs,
        simulated: true,
        ...extra
      });
    }
  };

  // Cascata estrita por módulo (inclui sub-ferramentas de query_catalog_prices, prospecting e override !agenda sem appointments)
  if (
    !hasAppointments &&
    [
      'verificar_disponibilidade_dia',
      'buscar_proximos_dias_disponiveis',
      'listar_agendamentos_cliente',
      'agendar_servico',
      'confirmar_agendamento',
      'cancelar_agendamento',
      'remarcar_agendamento',
      'enviar_confirmacao_agendamento'
    ].includes(name)
  ) {
    return recordBlockedTool(
      'module_appointments_disabled',
      'O módulo de agenda está desativado para esta empresa.'
    );
  }
  if (name === 'listar_servicos_e_duracoes' && !hasServices && !hasAppointments) {
    return recordBlockedTool(
      'module_services_disabled',
      'O módulo de serviços está desativado para esta empresa.'
    );
  }
  if (name === 'consultar_catalogo_estoque' && !hasStock && !hasServices) {
    return recordBlockedTool(
      'module_stock_services_disabled',
      'Os módulos de estoque e serviços estão desativados para esta empresa.'
    );
  }
  if (name === 'consultar_cobrancas_e_orcamentos' && !hasBilling && !hasSales) {
    return recordBlockedTool(
      'module_documents_sales_disabled',
      'Os módulos de cobranças e vendas estão desativados para esta empresa.'
    );
  }
  if (name === 'classificar_lead_prospeccao' && !hasProspecting) {
    return recordBlockedTool(
      'module_prospecting_disabled',
      'O módulo de prospecção está desativado para esta empresa.'
    );
  }

  if (toolKey && !isStaffExempt && toolKey !== 'human_handoff') {
    const effectiveMode = toolGovernanceService.getEffectiveModeForToolKey(tenant, toolKey);
    if (effectiveMode === 'OFF') {
      return recordBlockedTool(
        'policy_off_or_module_disabled',
        'Esta função está desligada para esta empresa. Não mencione agendamento, disponibilidade ou confirmação; apenas anote os dados de triagem do cliente e encaminhe para a equipe.'
      );
    }

    if (effectiveMode === 'APPROVAL') {
      let approvalPayload = { ...safeArgs, rawTool: name };
      let actionTitle = name;
      if (name === 'agendar_servico') {
        approvalPayload = { subAction: 'book', ...safeArgs };
        actionTitle = `Agendar ${safeArgs.serviceName || 'serviço'} (${safeArgs.date || ''} ${safeArgs.time || ''})`.trim();
      } else if (name === 'remarcar_agendamento') {
        approvalPayload = { subAction: 'reschedule', ...safeArgs };
        actionTitle = `Remarcar para ${safeArgs.newDate || safeArgs.date || ''} ${safeArgs.newTime || safeArgs.time || ''}`.trim();
      } else if (name === 'cancelar_agendamento') {
        approvalPayload = { subAction: 'cancel', ...safeArgs };
        actionTitle = 'Cancelar agendamento';
      } else if (name === 'enviar_confirmacao_agendamento' || name === 'confirmar_agendamento') {
        actionTitle = 'Enviar confirmação de agendamento';
      } else if (name === 'criar_orcamento' || name === 'enviar_orcamento_pdf') {
        actionTitle = name === 'criar_orcamento' ? 'Criar orçamento' : 'Enviar PDF de orçamento';
        const parsedCf = parseCustomFieldsArg(safeArgs.customFieldsData);
        approvalPayload = {
          customerName: safeArgs.customerName || customerName,
          customerPhone,
          customerDocument: safeArgs.customerDocument || '',
          customerEmail: safeArgs.customerEmail || '',
          address: safeArgs.address || '',
          services: safeArgs.serviceDescription ? [{ name: safeArgs.serviceDescription }] : [],
          notes: safeArgs.notes || '',
          ...safeArgs,
          customFieldsData: parsedCf
        };
      } else if (name === 'criar_venda') {
        actionTitle = 'Criar venda';
      } else if (name === 'enviar_cobranca' || name === 'enviar_documentos_cobranca') {
        actionTitle = 'Enviar cobrança';
      }

      if (isEphemeral) {
        if (toolSideEffects) {
          if (!Array.isArray(toolSideEffects.pendingApprovals)) toolSideEffects.pendingApprovals = [];
          if (!Array.isArray(toolSideEffects.simulatedActions)) toolSideEffects.simulatedActions = [];
          toolSideEffects.pendingApprovals.push({
            simulated: true,
            toolKey,
            actionTitle,
            payload: approvalPayload
          });
          toolSideEffects.simulatedActions.push({
            simulated: true,
            tool: name,
            toolKey,
            actionTitle,
            args: safeArgs,
            payload: approvalPayload
          });
        }
        return {
          pendingApproval: true,
          simulated: true,
          messageForAi:
            'Solicitação enviada para aprovação da equipe responsável. NÃO diga ao cliente que já está agendado, confirmado, emitido ou enviado; informe apenas que os dados foram registrados e encaminhados para análise da equipe.'
        };
      }

      const { action, deduplicated } = await toolGovernanceService.createPendingAiAction(tenant, {
        customerPhone,
        customerName,
        toolKey,
        actionTitle,
        payload: approvalPayload
      });

      if (toolSideEffects) {
        if (!Array.isArray(toolSideEffects.pendingApprovals)) toolSideEffects.pendingApprovals = [];
        toolSideEffects.pendingApprovals.push({ id: action.id, toolKey, actionTitle, deduplicated });
      }

      return {
        pendingApproval: true,
        approvalId: action.id,
        deduplicated,
        messageForAi:
          'Solicitação enviada para aprovação da equipe responsável. NÃO diga ao cliente que já está agendado, confirmado, emitido ou enviado; informe apenas que os dados foram registrados e encaminhados para análise da equipe.'
      };
    }
  }

  try {
    switch (name) {
      case 'verificar_disponibilidade_dia': {
        const { matchedService, resolvedDuration } = await resolveServiceAndDuration(tenant.id, safeArgs);
        const prof = await resolveProfessional(tenant.id, safeArgs.professionalName);
        const av = await agendaService.getDayAvailability(tenant, safeArgs.date, {
          durationMinutes: resolvedDuration,
          serviceId: matchedService?.id || null,
          professionalId: prof?.id || null
        });
        let nextAvailableDays = [];
        if (av.status === 'full' || av.status === 'closed') {
          nextAvailableDays = await agendaService.findNextAvailableDays(tenant, {
            fromDate: av.date,
            durationMinutes: resolvedDuration,
            serviceId: matchedService?.id || null,
            professionalId: prof?.id || null,
            limit: 4
          });
        }
        return {
          date: av.date,
          isOpen: av.isOpen,
          status: av.status,
          statusLabel: av.statusLabel,
          occupancyPct: av.occupancyPct,
          almostFullThresholdPct: av.almostFullThresholdPct,
          isHoliday: av.isHoliday,
          holidayName: av.holidayName,
          isSpecialHours: av.isSpecialHours,
          specialHoursReason: av.specialHoursReason,
          reason: av.reason,
          periods: av.periods,
          serviceMatched: matchedService?.name || null,
          professionalMatched: prof?.name || null,
          durationMinutes: av.durationMinutes,
          durationFormatted: agendaService.formatDurationBr(av.durationMinutes),
          availableTimes: av.availableTimes.slice(0, 16),
          totalFreeSlots: av.availableTimes.length,
          warningAlmostFull: av.status === 'almost_full',
          nextAvailableDays
        };
      }

      case 'buscar_proximos_dias_disponiveis': {
        const { matchedService, resolvedDuration } = await resolveServiceAndDuration(tenant.id, safeArgs);
        const prof = await resolveProfessional(tenant.id, safeArgs.professionalName);
        const days = await agendaService.findNextAvailableDays(tenant, {
          fromDate: safeArgs.fromDate || null,
          durationMinutes: resolvedDuration,
          serviceId: matchedService?.id || null,
          professionalId: prof?.id || null,
          limit: Math.min(7, Math.max(1, Number(safeArgs.limit) || 4))
        });
        return {
          durationMinutes: resolvedDuration,
          durationFormatted: agendaService.formatDurationBr(resolvedDuration),
          serviceMatched: matchedService?.name || null,
          professionalMatched: prof?.name || null,
          availableDays: days
        };
      }

      case 'listar_servicos_e_duracoes': {
        const list = await prisma.serviceItem.findMany({
          where: { tenantId: tenant.id, active: true },
          orderBy: { name: 'asc' },
          take: 30
        });
        const q = normalizeText(safeArgs.query || '');
        const filtered = q
          ? list.filter((s) => normalizeText(`${s.name} ${s.category || ''} ${s.description || ''}`).includes(q))
          : list;
        return {
          count: filtered.length,
          services: filtered.slice(0, 20).map((s) => {
            let variants = [];
            try {
              variants = s.variants ? JSON.parse(s.variants) : [];
            } catch {
              variants = [];
            }
            return {
              id: s.id,
              name: s.name,
              category: s.category,
              price: Number(s.price || 0) > 0 ? formatMoneyBr(s.price) : 'Sob orçamento',
              durationMinutes: Number(s.durationMinutes || 30),
              durationFormatted: agendaService.formatDurationBr(s.durationMinutes || 30),
              variants: Array.isArray(variants) ? variants : []
            };
          })
        };
      }

      case 'consultar_catalogo_estoque': {
        const query = String(safeArgs.query || '').trim();
        if (!query) return { count: 0, items: [] };
        const items = await stockService.searchProduct(tenant, query);
        return {
          query,
          count: items.length,
          items: items.slice(0, 12)
        };
      }

      case 'listar_agendamentos_cliente': {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        if (isAgendaStaff && (safeArgs.customerQuery || safeArgs.date)) {
          const all = await prisma.appointment.findMany({
            where: {
              tenantId: tenant.id,
              status: { not: 'CANCELLED' },
              scheduledAt: { gte: since }
            },
            include: { service: true, professional: true },
            orderBy: { scheduledAt: 'asc' },
            take: 30
          });
          const q = normalizeText(safeArgs.customerQuery || '');
          const filtered = all.filter((a) => {
            if (q && !normalizeText(a.customerName).includes(q)) return false;
            if (safeArgs.date && agendaService.formatDateIsoLocal(a.scheduledAt, tz) !== String(safeArgs.date)) {
              return false;
            }
            return true;
          });
          return {
            count: filtered.length,
            appointments: filtered.slice(0, 15).map((a) => ({
              id: a.id,
              customerName: a.customerName,
              title: a.title || a.service?.name || 'Serviço',
              date: agendaService.formatDateIsoLocal(a.scheduledAt, tz),
              time: agendaService.formatTimeBr(a.scheduledAt, tz),
              durationMinutes: Number(a.agreedDuration || a.service?.durationMinutes || 60),
              status: a.status,
              confirmationStatus: a.confirmationStatus,
              professional: a.professional?.name || null
            }))
          };
        }

        const allRecent = await prisma.appointment.findMany({
          where: {
            tenantId: tenant.id,
            scheduledAt: { gte: since }
          },
          include: { service: true, professional: true },
          orderBy: { scheduledAt: 'asc' },
          take: 60
        });
        const appts = allRecent
          .filter((a) => agendaService.phonesMatchByVariants(a.customerPhone, customerPhone))
          .slice(0, 10);
        return {
          count: appts.length,
          appointments: appts.map((a) => ({
            id: a.id,
            title: a.title || a.service?.name || 'Serviço',
            date: agendaService.formatDateIsoLocal(a.scheduledAt, tz),
            time: agendaService.formatTimeBr(a.scheduledAt, tz),
            durationMinutes: Number(a.agreedDuration || a.service?.durationMinutes || 60),
            status: a.status,
            confirmationStatus: a.confirmationStatus,
            address: a.address || null,
            professional: a.professional?.name || null
          }))
        };
      }

      case 'agendar_servico': {
        const agendaFeatures = agendaService.getAgendaFeatures(tenant);
        const { matchedService, resolvedDuration } = await resolveServiceAndDuration(tenant.id, safeArgs);
        const prof = await resolveProfessional(tenant.id, safeArgs.professionalName);

        if (!isAgendaStaff && !agendaFeatures.clientSelfBooking) {
          // Recusa estrita no servidor sem vazar disponibilidade nem incentivar pré-agendamento
          if (!isEphemeral) {
            await auditService.recordAuditLog({
              tenantId: tenant.id,
              actorType: 'AI_AGENT',
              action: 'AI_TOOL_BLOCKED',
              entityType: 'AiTool',
              entityId: 'agendar_servico',
              metadata: { customerPhone, reason: 'client_self_booking_disabled' }
            });
          }
          if (toolSideEffects) {
            if (!Array.isArray(toolSideEffects.blockedTools)) toolSideEffects.blockedTools = [];
            toolSideEffects.blockedTools.push('agendar_servico');
          }
          return {
            created: false,
            blocked: true,
            ...(isEphemeral ? { simulated: true } : {}),
            reason: 'team_managed_agenda',
            message:
              'O agendamento automático está desligado para esta empresa. NÃO mencione disponibilidade, horários ou pré-agendamento; apenas confirme os dados já informados pelo cliente e avise que encaminhou para a equipe continuar.'
          };
        }

        if (isEphemeral) {
          recordSimulatedAction({
            serviceMatched: matchedService?.name || safeArgs.serviceName || 'Atendimento',
            durationMinutes: resolvedDuration
          });
          return {
            created: true,
            simulated: true,
            reason: null,
            message: 'Agendamento simulado com sucesso (modo efêmero).',
            warningAlmostFull: false,
            appointment: {
              id: 'sim-appt',
              title: safeArgs.serviceName || matchedService?.name || 'Atendimento',
              date: safeArgs.date || '',
              time: safeArgs.time || '',
              durationMinutes: resolvedDuration
            }
          };
        }

        const res = await agendaService.createBotBookedAppointment({
          tenant,
          customerPhone,
          customerName: safeArgs.customerName || customerName,
          booking: {
            customerName: safeArgs.customerName || customerName,
            serviceName: safeArgs.serviceName || matchedService?.name || 'Atendimento',
            date: safeArgs.date,
            time: safeArgs.time,
            durationMinutes: resolvedDuration,
            professionalId: prof?.id || null,
            address: safeArgs.address || ''
          },
          allowStaffOverride: isAgendaStaff
        });

        return {
          created: Boolean(res.created),
          reason: res.reason || null,
          message: res.message || null,
          warningAlmostFull: Boolean(res.warningAlmostFull),
          appointment: res.appointment
            ? {
                id: res.appointment.id,
                title: res.appointment.title,
                date: agendaService.formatDateIsoLocal(res.appointment.scheduledAt, tz),
                time: agendaService.formatTimeBr(res.appointment.scheduledAt, tz),
                durationMinutes: res.appointment.agreedDuration
              }
            : null,
          availableTimes: res.availableTimes ? res.availableTimes.slice(0, 10) : [],
          nextAvailableDays: res.nextAvailableDays || [],
          dayAvailability: res.dayAvailability
            ? {
                date: res.dayAvailability.date,
                status: res.dayAvailability.status,
                statusLabel: res.dayAvailability.statusLabel,
                occupancyPct: res.dayAvailability.occupancyPct,
                holidayName: res.dayAvailability.holidayName
              }
            : null
        };
      }

      case 'confirmar_agendamento': {
        if (isEphemeral) {
          recordSimulatedAction();
          return {
            confirmed: true,
            simulated: true,
            appointmentId: safeArgs.appointmentId || 'sim-appt',
            confirmationStatus: 'CONFIRMED'
          };
        }
        const res = await agendaService.confirmAppointmentByCustomerAi({
          tenant,
          customerPhone,
          appointmentId: safeArgs.appointmentId || null
        });
        if (!res.updated) {
          return { confirmed: false, reason: res.reason || 'not_found' };
        }
        return {
          confirmed: true,
          appointmentId: res.appointment.id,
          date: agendaService.formatDateIsoLocal(res.appointment.scheduledAt, tz),
          time: agendaService.formatTimeBr(res.appointment.scheduledAt, tz),
          confirmationStatus: res.appointment.confirmationStatus
        };
      }

      case 'cancelar_agendamento': {
        if (isEphemeral) {
          recordSimulatedAction();
          return {
            cancelled: true,
            simulated: true,
            appointmentId: safeArgs.appointmentId || 'sim-appt'
          };
        }
        const res = isAgendaStaff && safeArgs.customerQuery
          ? await agendaService.cancelAppointmentByStaffAi({
              tenant,
              operatorPhone: customerPhone,
              appointmentId: safeArgs.appointmentId || '',
              customerQuery: safeArgs.customerQuery || '',
              reason: safeArgs.reason || 'Cancelado pela equipe via WhatsApp IA'
            })
          : await agendaService.cancelAppointmentByCustomerAi({
              tenant,
              customerPhone,
              appointmentId: safeArgs.appointmentId || null,
              reason: safeArgs.reason || 'Cancelado pelo cliente via WhatsApp IA'
            });

        if (!res.updated) {
          return { cancelled: false, reason: res.reason || 'not_found' };
        }

        const freedDate = agendaService.formatDateIsoLocal(res.appointment.scheduledAt, tz);
        const freedTime = agendaService.formatTimeBr(res.appointment.scheduledAt, tz);
        const updatedDayAvailability = await agendaService.getDayAvailability(tenant, freedDate, {
          durationMinutes: Number(res.appointment.agreedDuration || res.appointment.service?.durationMinutes || 60),
          professionalId: res.appointment.professionalId || null
        });

        return {
          cancelled: true,
          appointmentId: res.appointment.id,
          freedDate,
          freedTime,
          updatedDayStatus: updatedDayAvailability.statusLabel,
          updatedOccupancyPct: updatedDayAvailability.occupancyPct,
          updatedFreeTimes: updatedDayAvailability.availableTimes.slice(0, 10)
        };
      }

      case 'remarcar_agendamento': {
        if (isEphemeral) {
          recordSimulatedAction();
          return {
            rescheduled: true,
            simulated: true,
            newDate: safeArgs.newDate || '',
            newTime: safeArgs.newTime || ''
          };
        }
        const res = await agendaService.rescheduleAppointmentByCustomerAi({
          tenant,
          customerPhone,
          appointmentId: safeArgs.appointmentId || null,
          newDate: safeArgs.newDate,
          newTime: safeArgs.newTime,
          reason: safeArgs.reason || 'Remarcado via WhatsApp IA'
        });
        return {
          rescheduled: Boolean(res.updated),
          notifiedTeam: Boolean(res.notified),
          reason: res.reason || null,
          message: res.message || null,
          warningAlmostFull: Boolean(res.warningAlmostFull),
          availableTimes: res.availableTimes ? res.availableTimes.slice(0, 10) : [],
          nextAvailableDays: res.nextAvailableDays || []
        };
      }

      case 'consultar_cobrancas_e_orcamentos': {
        const includePaid = safeArgs.includePaid !== false;
        const normQuery = normalizeText(safeArgs.query || '');
        const parsedAmount =
          safeArgs.amount !== undefined && safeArgs.amount !== null && safeArgs.amount !== ''
            ? Number(safeArgs.amount)
            : null;
        const hasAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
        const rawDocDigits = String(safeArgs.cpfCnpj || '').replace(/\D/g, '');
        const documentDigits =
          rawDocDigits.length === 11 || rawDocDigits.length === 14 ? rawDocDigits : null;

        const [billingLookup, ownedQuotes] = await Promise.all([
          hasBilling
            ? billingService.findCustomerBillingsDetailed(tenant, {
                customerPhone,
                pushName: customerName || '',
                documentDigits,
                includePaid,
                limit: 20
              })
            : Promise.resolve({
                identified: false,
                searchedDocument: documentDigits || null,
                clientName: '',
                openBillings: [],
                paidBillings: [],
                billings: []
              }),
          hasSales
            ? salesService.findCustomerOwnedQuotes(tenant.id, customerPhone, {
                documentDigits,
                limit: 15
              })
            : Promise.resolve([])
        ]);

        const salesConfig = salesService.getSalesQuoteConfig(tenant);
        const profIds = Array.from(new Set(ownedQuotes.map((q) => q.professionalId).filter(Boolean)));
        const profs =
          profIds.length > 0
            ? await prisma.professional.findMany({
                where: { tenantId: tenant.id, id: { in: profIds } },
                select: { id: true, name: true }
              })
            : [];
        const profMap = new Map(profs.map((p) => [p.id, p.name]));

        const billingById = new Map(billingLookup.billings.map((b) => [b.id, b]));
        const serializedBillings = billingLookup.billings.map((b) => {
          const dueDateBr =
            b.dueDate && /^\d{4}-\d{2}-\d{2}/.test(b.dueDate)
              ? b.dueDate.replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$3/$2/$1')
              : null;
          return {
            id: b.id,
            title: b.title,
            amount: Number.isFinite(Number(b.amount)) ? Number(b.amount) : null,
            amountFormatted: formatMoneyBr(b.amount),
            dueDate: b.dueDate || null,
            dueDateBr,
            status: b.effectiveStatus || b.status,
            statusLabel: billingService.statusLabelPt(b.effectiveStatus || b.status),
            notes: b.notes ? String(b.notes).trim() : null,
            aiSummary: b.aiSummary ? String(b.aiSummary).trim() : null,
            hasNf: Boolean(b.nfFileUrl),
            hasBoleto: Boolean(b.boletoFileUrl),
            linkedQuote: b.linkedQuote || null
          };
        });

        const serializedQuotes = ownedQuotes
          .map((q) => {
            const linkedBilling =
              (q.billingDocumentId && billingById.get(q.billingDocumentId)) ||
              billingLookup.billings.find((b) => b.linkedQuote?.id === q.id) ||
              null;
            return salesService.serializeQuoteForAi(q, {
              linkedBilling,
              professionalMap: profMap,
              salesConfig
            });
          })
          .filter(Boolean);

        const scoreItem = (hay, amt) => {
          let score = 0;
          if (normQuery && normalizeText(hay).includes(normQuery)) score += 2;
          if (hasAmount && Number.isFinite(Number(amt)) && Math.abs(Number(amt) - parsedAmount) <= 0.05) {
            score += 3;
          }
          return score;
        };

        const sortedBillings = [...serializedBillings].sort((a, b) => {
          const sa = scoreItem(
            `${a.title || ''} ${a.notes || ''} ${a.aiSummary || ''} ${a.linkedQuote?.code || ''} ${a.linkedQuote?.servicesSummary || ''}`,
            a.amount
          );
          const sb = scoreItem(
            `${b.title || ''} ${b.notes || ''} ${b.aiSummary || ''} ${b.linkedQuote?.code || ''} ${b.linkedQuote?.servicesSummary || ''}`,
            b.amount
          );
          return sb - sa;
        });

        const sortedQuotes = [...serializedQuotes].sort((a, b) => {
          const sa = scoreItem(
            `${a.code || ''} ${a.servicesSummary || ''} ${a.notes || ''} ${a.professionalName || ''} ${a.address || ''}`,
            a.totalAmount
          );
          const sb = scoreItem(
            `${b.code || ''} ${b.servicesSummary || ''} ${b.notes || ''} ${b.professionalName || ''} ${b.address || ''}`,
            b.totalAmount
          );
          return sb - sa;
        });

        const openItems = sortedBillings.filter(
          (b) => !['PAID', 'REVIEWED'].includes(String(b.status || '').toUpperCase())
        );
        const openCount = openItems.length;
        const totalOpenAmount = Math.round(
          openItems.reduce((acc, b) => acc + (Number.isFinite(Number(b.amount)) ? Number(b.amount) : 0), 0) * 100
        ) / 100;

        const statusCounts = {
          emAberto: 0,
          vencendo: 0,
          atrasado: 0,
          informouPagamento: 0,
          pago: 0
        };
        for (const b of sortedBillings) {
          const st = String(b.status || '').toUpperCase();
          if (st === 'PAID' || st === 'REVIEWED') statusCounts.pago += 1;
          else if (st === 'PAYMENT_REPORTED') statusCounts.informouPagamento += 1;
          else if (st === 'OVERDUE') statusCounts.atrasado += 1;
          else if (st === 'PENDING' || st === 'DUE_SOON') statusCounts.vencendo += 1;
          else statusCounts.emAberto += 1;
        }

        const isIdentified = billingLookup.identified || sortedQuotes.length > 0;
        const notFoundMessage =
          documentDigits && !isIdentified
            ? 'Nenhum cadastro, cobrança ou orçamento encontrado para o CPF/CNPJ informado.'
            : null;

        return {
          identified: isIdentified,
          searchedDocument: documentDigits,
          clientName: billingLookup.clientName || null,
          openBillingsCount: openCount,
          totalOpenAmount,
          totalOpenAmountFormatted: formatMoneyBr(totalOpenAmount),
          statusCounts,
          allPaid: isIdentified ? openCount === 0 : null,
          ...(notFoundMessage ? { notFoundMessage } : {}),
          billings: sortedBillings,
          quotes: sortedQuotes
        };
      }

      case 'enviar_orcamento_pdf': {
        if (isEphemeral) {
          const simPdf = {
            sent: true,
            simulated: true,
            prepared: true,
            channel: safeArgs.channel || 'whatsapp',
            quoteId: safeArgs.quoteId || null,
            quoteCode: safeArgs.code || 'SIM1'
          };
          recordSimulatedAction();
          if (toolSideEffects) {
            toolSideEffects.quotePdfSent = simPdf;
          }
          return simPdf;
        }
        const res = await salesService.sendOwnedSalesQuotePdfForCustomer(tenant, customerPhone, {
          quoteId: safeArgs.quoteId || '',
          code: safeArgs.code || '',
          amount: safeArgs.amount ?? null,
          cpfCnpj: safeArgs.cpfCnpj || '',
          channel: safeArgs.channel || 'whatsapp',
          instanceName,
          overrideCfg
        });
        if (toolSideEffects) {
          toolSideEffects.quotePdfSent = res;
        }
        return res;
      }

      case 'enviar_documentos_cobranca': {
        if (isEphemeral) {
          recordSimulatedAction();
          if (toolSideEffects) {
            toolSideEffects.billingFilesSent = ['cobranca-simulada.pdf'];
          }
          return {
            sent: true,
            simulated: true,
            prepared: true,
            channel: safeArgs.channel || 'whatsapp',
            sentFiles: ['cobranca-simulada.pdf']
          };
        }
        const res = await billingService.sendOwnedBillingAttachmentsForCustomer(tenant, customerPhone, {
          billingId: safeArgs.billingId || '',
          query: safeArgs.query || '',
          amount: safeArgs.amount ?? null,
          cpfCnpj: safeArgs.cpfCnpj || '',
          channel: safeArgs.channel || 'whatsapp',
          pushName: customerName || '',
          instanceName,
          overrideCfg
        });
        if (toolSideEffects && Array.isArray(res?.sentFiles) && res.sentFiles.length > 0) {
          toolSideEffects.billingFilesSent = res.sentFiles;
        }
        return res;
      }

      case 'classificar_lead_prospeccao': {
        if (!activeProspectLead?.id) {
          return { error: 'Nenhum lead de prospecção ativo nesta conversa.' };
        }
        if (isEphemeral) {
          recordSimulatedAction();
          const simProspect = {
            classified: true,
            simulated: true,
            leadId: activeProspectLead.id,
            stage: safeArgs.stage || 'INTERESTED',
            summary: safeArgs.summary || ''
          };
          if (toolSideEffects) {
            toolSideEffects.prospectClassification = simProspect;
          }
          return simProspect;
        }
        const prospectingService = require('../prospecting/prospectingService');
        const res = await prospectingService.classifyLeadFromAi(tenant, activeProspectLead.id, {
          stage: safeArgs.stage,
          summary: safeArgs.summary || '',
          reason: safeArgs.reason || ''
        });
        if (toolSideEffects) {
          toolSideEffects.prospectClassification = res;
        }
        return res;
      }

      case 'transferir_para_humano': {
        if (toolSideEffects) {
          toolSideEffects.forceHandoff = {
            reason: String(safeArgs.reason || 'Transferência solicitada pela IA'),
            summary: String(safeArgs.summary || '')
          };
        }
        if (isEphemeral) {
          recordSimulatedAction();
          return { transferred: true, simulated: true, message: 'Conversa encaminhada para um atendente humano.' };
        }
        await auditService.recordAuditLog({
          tenantId: tenant.id,
          actorType: 'AI_AGENT',
          action: 'AI_TOOL_EXECUTED',
          entityType: 'AiTool',
          entityId: 'transferir_para_humano',
          metadata: { customerPhone, reason: safeArgs.reason || '', summary: safeArgs.summary || '' }
        });
        return { transferred: true, message: 'Conversa encaminhada para um atendente humano.' };
      }

      case 'enviar_confirmacao_agendamento': {
        if (isEphemeral) {
          recordSimulatedAction();
          return { sent: true, simulated: true, appointmentId: safeArgs.appointmentId || 'sim-appt' };
        }
        const res = await agendaService.sendAppointmentConfirmation(tenant, safeArgs.appointmentId, instanceName);
        await auditService.recordAuditLog({
          tenantId: tenant.id,
          actorType: 'AI_AGENT',
          action: 'AI_TOOL_EXECUTED',
          entityType: 'AiTool',
          entityId: 'enviar_confirmacao_agendamento',
          metadata: { customerPhone, appointmentId: safeArgs.appointmentId }
        });
        return res;
      }

      case 'criar_orcamento': {
        const customFieldsData = parseCustomFieldsArg(safeArgs.customFieldsData);
        if (isEphemeral) {
          const simQuote = {
            customerName: safeArgs.customerName || customerName || customerPhone,
            customerPhone,
            customerDocument: safeArgs.customerDocument || '',
            customerEmail: safeArgs.customerEmail || '',
            address: safeArgs.address || '',
            serviceDescription: safeArgs.serviceDescription || '',
            paymentMethod: safeArgs.paymentMethod || 'TO_DEFINE',
            referralSource: safeArgs.referralSource || '',
            customFieldsData,
            notes: safeArgs.notes || ''
          };
          recordSimulatedAction(simQuote);
          return {
            created: true,
            simulated: true,
            quoteId: 'sim-quote',
            code: 'SIM1',
            paymentMethod: simQuote.paymentMethod,
            referralSource: simQuote.referralSource,
            customFieldsData
          };
        }
        const created = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
          customerName: safeArgs.customerName || customerName || customerPhone,
          customerPhone,
          customerDocument: safeArgs.customerDocument || '',
          customerEmail: safeArgs.customerEmail || '',
          addressStreet: safeArgs.address || '',
          selectedServices: safeArgs.serviceDescription ? [{ name: safeArgs.serviceDescription }] : [],
          notes: safeArgs.notes || 'Orçamento registrado pela IA no WhatsApp.',
          status: 'IN_PROGRESS',
          ...(safeArgs.paymentMethod !== undefined ? { paymentMethod: safeArgs.paymentMethod } : {}),
          ...(safeArgs.referralSource !== undefined ? { referralSource: safeArgs.referralSource } : {}),
          ...(Object.keys(customFieldsData).length > 0 ? { customFieldsData } : {})
        });
        await auditService.recordAuditLog({
          tenantId: tenant.id,
          actorType: 'AI_AGENT',
          action: 'AI_TOOL_EXECUTED',
          entityType: 'SalesQuote',
          entityId: created?.id || null,
          metadata: { customerPhone, code: created?.code || null }
        });
        return { created: true, quoteId: created?.id, code: created?.code };
      }

      case 'criar_venda': {
        if (isEphemeral) {
          recordSimulatedAction();
          return { created: true, simulated: true, saleId: 'sim-sale', code: 'SIMV' };
        }
        let sale = null;
        if (safeArgs.quoteId) {
          sale = await salesService.updateSalesQuoteStatus(tenant.id, safeArgs.quoteId, 'FINALIZED');
        } else {
          sale = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
            customerName: customerName || customerPhone,
            customerPhone,
            selectedServices: safeArgs.serviceDescription ? [{ name: safeArgs.serviceDescription }] : [],
            totalAmount: safeArgs.amount ?? null,
            paymentMethod: safeArgs.paymentMethod || 'TO_DEFINE',
            notes: 'Venda registrada pela IA no WhatsApp.',
            status: 'FINALIZED'
          });
        }
        await auditService.recordAuditLog({
          tenantId: tenant.id,
          actorType: 'AI_AGENT',
          action: 'AI_TOOL_EXECUTED',
          entityType: 'SalesQuote',
          entityId: sale?.id || null,
          metadata: { customerPhone, code: sale?.code || null, finalized: true }
        });
        return { created: true, saleId: sale?.id, code: sale?.code };
      }

      case 'enviar_cobranca': {
        if (isEphemeral) {
          recordSimulatedAction();
          return {
            sent: true,
            simulated: true,
            prepared: true,
            channel: safeArgs.channel || 'whatsapp'
          };
        }
        const res = await billingService.sendOwnedBillingAttachmentsForCustomer(tenant, customerPhone, {
          billingId: safeArgs.billingId || '',
          query: safeArgs.query || '',
          channel: safeArgs.channel || 'whatsapp',
          pushName: customerName || '',
          instanceName,
          overrideCfg
        });
        await auditService.recordAuditLog({
          tenantId: tenant.id,
          actorType: 'AI_AGENT',
          action: 'AI_TOOL_EXECUTED',
          entityType: 'AiTool',
          entityId: 'enviar_cobranca',
          metadata: { customerPhone, billingId: safeArgs.billingId || null }
        });
        return res;
      }

      case 'buscar_endereco_regiao': {
        return addressLookupService.resolveRegionalStreetAddress({
          street: safeArgs.street || '',
          number: safeArgs.number || '',
          hintCity: safeArgs.hintCity || '',
          hintState: safeArgs.hintState || '',
          tenant
        });
      }

      default:
        return { error: `Ferramenta desconhecida: ${name}` };
    }
  } catch (err) {
    logger.warn({ err: err?.message, tool: name, tenantId: tenant.id }, 'Erro ao executar ferramenta IA');
    return { error: err?.message || 'Erro ao consultar dados do sistema.' };
  }
}

module.exports = {
  getToolDeclarations,
  executeToolCall
};
