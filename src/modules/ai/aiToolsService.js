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
  const profs = await prisma.professional.findMany({
    where: { tenantId, active: true },
    select: { id: true, name: true, role: true }
  });
  const norm = normalizeText(professionalName);
  return (
    profs.find((p) => normalizeText(p.name) === norm) ||
    profs.find((p) => norm && (normalizeText(p.name).includes(norm) || norm.includes(normalizeText(p.name)))) ||
    null
  );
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

  if (activeProspectLead?.id) {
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

  return declarations;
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
    activeProspectLead = null
  } = {}
) {
  if (!tenant?.id) {
    return { error: 'Tenant não identificado.' };
  }
  const safeArgs = args && typeof args === 'object' ? args : {};
  const tz = agendaService.getTenantTimeZone(tenant);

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
          const av = await agendaService.getDayAvailability(tenant, safeArgs.date, {
            durationMinutes: resolvedDuration,
            serviceId: matchedService?.id || null,
            professionalId: prof?.id || null
          });
          const nextAvailableDays =
            av.status === 'full' || av.status === 'closed'
              ? await agendaService.findNextAvailableDays(tenant, {
                  fromDate: av.date,
                  durationMinutes: resolvedDuration,
                  professionalId: prof?.id || null,
                  limit: 4
                })
              : [];
          return {
            created: false,
            reason: 'team_managed_agenda',
            message:
              'A agenda deste estabelecimento é confirmada pela equipe. Informe a disponibilidade real abaixo e colete endereço/preferência para passar à equipe.',
            dayAvailability: {
              date: av.date,
              status: av.status,
              statusLabel: av.statusLabel,
              occupancyPct: av.occupancyPct,
              holidayName: av.holidayName,
              reason: av.reason,
              availableTimes: av.availableTimes.slice(0, 10)
            },
            nextAvailableDays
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
          billingService.findCustomerBillingsDetailed(tenant, {
            customerPhone,
            pushName: customerName || '',
            documentDigits,
            includePaid,
            limit: 20
          }),
          salesService.findCustomerOwnedQuotes(tenant.id, customerPhone, {
            documentDigits,
            limit: 15
          })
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
