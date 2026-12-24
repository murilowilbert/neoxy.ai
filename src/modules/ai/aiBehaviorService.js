/**
 * Serviço Central de Comportamento da IA (Stage 2 — Admin Console)
 *
 * Responsável por normalizar, validar, sanitizar, aplicar rascunho em memória
 * e persistir configurações de comportamento por estabelecimento (`Tenant.settings.persona`,
 * `Tenant.settings.rules` e `Tenant.settings.businessHours` opcional), garantindo
 * preservação integral de chaves irmãs e registro em `AuditLog`.
 */
const tenantService = require('../tenants/tenantService');
const auditService = require('../audit/auditService');
const realtimeBus = require('../realtime/realtimeBus');

const VALID_AFTER_HOURS_BEHAVIORS = [
  'inform_and_triage',
  'handoff',
  'collect_only',
  'custom_message'
];

const DEFAULT_FORBIDDEN_WORDS = [
  'sistema',
  'robô',
  'planilha',
  'banco de dados',
  'inteligência artificial'
];

const DEFAULT_AI_BEHAVIOR = {
  attendantName: 'Atendente',
  tone: 'humano, prestativo, ágil e focado em resolver o problema do cliente',
  botIdentity: '',
  greeting: '',
  useEmojis: true,
  instructions: '',
  handoffRules: '',
  handoffTriggers: [],
  discountHandoffMessage: '',
  forbiddenWords: [...DEFAULT_FORBIDDEN_WORDS],
  deliveryPolicy: 'Atendimento presencial e digital.',
  paymentMethods: 'PIX, Cartão e Boleto.',
  serviceHoursNote: '',
  afterHoursBehavior: 'inform_and_triage',
  afterHoursMessage: ''
};

function createBadRequestError(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeText(raw, maxLen = 500, { allowNewlines = true } = {}) {
  if (raw === undefined || raw === null) return '';
  let str = String(raw);
  // Defense-in-depth contra XSS / tags HTML / javascript:
  str = str
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/javascript\s*:/gi, '');
  if (!allowNewlines) {
    str = str.replace(/[\r\n]+/g, ' ');
  } else {
    str = str.replace(/\r\n/g, '\n');
  }
  str = str.trim();
  if (str.length > maxLen) {
    str = str.slice(0, maxLen).trim();
  }
  return str;
}

function normalizeStringArray(raw, { maxItems = 25, maxItemLen = 120, fieldName = 'lista' } = {}) {
  let arr;
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string') {
    arr = raw.split(/[,\n]/);
  } else {
    throw createBadRequestError(`Campo "${fieldName}" deve ser uma lista de textos.`);
  }

  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = sanitizeText(item, maxItemLen, { allowNewlines: false });
    if (!clean) continue;
    const dedupKey = clean.toLowerCase();
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function isValidTimeHHmm(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm).trim().split(':').map(Number);
  return h * 60 + m;
}

function isValidRealIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function validateAndNormalizeBusinessHours(rawBh, currentBh = {}) {
  if (!isPlainObject(rawBh)) {
    throw createBadRequestError('Configuração de businessHours deve ser um objeto válido.');
  }

  const base = isPlainObject(currentBh) ? { ...currentBh } : {};
  const next = { ...base };

  if (rawBh.timezone !== undefined) {
    const tz = sanitizeText(rawBh.timezone, 80, { allowNewlines: false });
    if (!tz) {
      throw createBadRequestError('Fuso horário inválido.');
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      throw createBadRequestError(`Fuso horário IANA inválido: "${tz}".`);
    }
    next.timezone = tz;
  } else if (!next.timezone) {
    next.timezone = 'America/Sao_Paulo';
  }

  if (rawBh.autoNationalHolidays !== undefined) {
    if (typeof rawBh.autoNationalHolidays !== 'boolean') {
      throw createBadRequestError('autoNationalHolidays deve ser booleano.');
    }
    next.autoNationalHolidays = rawBh.autoNationalHolidays;
  }

  if (rawBh.schedule !== undefined) {
    if (!isPlainObject(rawBh.schedule)) {
      throw createBadRequestError('schedule deve ser um objeto indexado pelos dias da semana (0-6).');
    }
    const cleanSchedule = isPlainObject(base.schedule) ? { ...base.schedule } : {};
    for (const dayKey of Object.keys(rawBh.schedule)) {
      if (!['0', '1', '2', '3', '4', '5', '6'].includes(String(dayKey))) {
        throw createBadRequestError(`Dia da semana inválido em schedule: "${dayKey}".`);
      }
      const slots = rawBh.schedule[dayKey];
      if (!Array.isArray(slots)) {
        throw createBadRequestError(`Horários do dia "${dayKey}" devem ser um array.`);
      }
      const normalizedSlots = [];
      for (const slot of slots.slice(0, 4)) {
        if (!isPlainObject(slot)) {
          throw createBadRequestError(`Intervalo inválido no dia "${dayKey}".`);
        }
        const start = sanitizeText(slot.start || slot.open || '', 10, { allowNewlines: false });
        const end = sanitizeText(slot.end || slot.close || '', 10, { allowNewlines: false });
        if (!isValidTimeHHmm(start) || !isValidTimeHHmm(end)) {
          throw createBadRequestError(`Horário inválido (${start} - ${end}) no dia "${dayKey}". Use HH:mm.`);
        }
        if (timeToMinutes(end) <= timeToMinutes(start)) {
          throw createBadRequestError(`Horário final (${end}) deve ser maior que o inicial (${start}) no dia "${dayKey}".`);
        }
        normalizedSlots.push({ start, end });
      }
      cleanSchedule[String(dayKey)] = normalizedSlots;
    }
    next.schedule = cleanSchedule;
  }

  if (rawBh.exceptions !== undefined) {
    if (!Array.isArray(rawBh.exceptions)) {
      throw createBadRequestError('exceptions deve ser um array.');
    }
    const normalizedExceptions = [];
    for (const ex of rawBh.exceptions.slice(0, 100)) {
      if (!isPlainObject(ex)) {
        throw createBadRequestError('Exceção de calendário deve ser um objeto.');
      }
      const date = sanitizeText(ex.date || '', 12, { allowNewlines: false });
      if (!isValidRealIsoDate(date)) {
        throw createBadRequestError(`Data de exceção inválida: "${date}". Use uma data real YYYY-MM-DD.`);
      }
      const type = sanitizeText(ex.type || 'closed', 30, { allowNewlines: false }).toLowerCase();
      if (!['closed', 'fechado', 'horario_especial'].includes(type)) {
        throw createBadRequestError(`Tipo de exceção inválido: "${type}".`);
      }
      const normalizedType = type === 'fechado' ? 'closed' : type;
      const reason = sanitizeText(ex.reason || '', 160, { allowNewlines: false });
      if (!reason) {
        throw createBadRequestError(`Informe o motivo da exceção para a data ${date}.`);
      }
      const entry = {
        date,
        type: normalizedType,
        reason
      };
      if (ex.returnDate) {
        entry.returnDate = sanitizeText(ex.returnDate, 40, { allowNewlines: false });
      }
      if (normalizedType === 'horario_especial') {
        const sp = ex.specialHours;
        if (!isPlainObject(sp) || !isValidTimeHHmm(sp.open) || !isValidTimeHHmm(sp.close)) {
          throw createBadRequestError(`Horário especial inválido para a data ${date}. Informe open e close (HH:mm).`);
        }
        if (timeToMinutes(sp.close) <= timeToMinutes(sp.open)) {
          throw createBadRequestError(`Horário de fechamento deve ser maior que abertura na data ${date}.`);
        }
        entry.specialHours = { open: sp.open.trim(), close: sp.close.trim() };
      }
      normalizedExceptions.push(entry);
    }
    next.exceptions = normalizedExceptions;
  }

  return next;
}

/**
 * Lê e normaliza a configuração de comportamento da IA a partir de um tenant.
 */
function getTenantAiBehavior(tenant) {
  const settings = isPlainObject(tenant?.parsedSettings) ? tenant.parsedSettings : {};
  const persona = isPlainObject(settings.persona) ? settings.persona : {};
  const rules = isPlainObject(settings.rules) ? settings.rules : {};

  const attendantName =
    sanitizeText(persona.attendantName, 80, { allowNewlines: false }) || DEFAULT_AI_BEHAVIOR.attendantName;
  const tone =
    sanitizeText(persona.tone, 240, { allowNewlines: false }) || DEFAULT_AI_BEHAVIOR.tone;
  const botIdentity = sanitizeText(persona.botIdentity, 160, { allowNewlines: false });
  const greeting = sanitizeText(persona.greeting, 400, { allowNewlines: true });
  const useEmojis = persona.useEmojis === undefined ? DEFAULT_AI_BEHAVIOR.useEmojis : Boolean(persona.useEmojis);
  const instructions = sanitizeText(persona.instructions, 2500, { allowNewlines: true });
  const handoffRules = sanitizeText(persona.handoffRules, 1200, { allowNewlines: true });
  const handoffTriggers = Array.isArray(persona.handoffTriggers)
    ? normalizeStringArray(persona.handoffTriggers, { maxItems: 25, maxItemLen: 120, fieldName: 'handoffTriggers' })
    : [];
  const discountHandoffMessage = sanitizeText(persona.discountHandoffMessage, 300, { allowNewlines: false });
  const forbiddenWords = Array.isArray(persona.forbiddenWords)
    ? normalizeStringArray(persona.forbiddenWords, { maxItems: 50, maxItemLen: 60, fieldName: 'forbiddenWords' })
    : [...DEFAULT_FORBIDDEN_WORDS];

  const deliveryPolicy =
    sanitizeText(rules.deliveryPolicy, 500, { allowNewlines: true }) || DEFAULT_AI_BEHAVIOR.deliveryPolicy;
  const paymentMethods =
    sanitizeText(rules.paymentMethods, 300, { allowNewlines: false }) || DEFAULT_AI_BEHAVIOR.paymentMethods;
  const serviceHoursNote = sanitizeText(rules.serviceHoursNote, 400, { allowNewlines: true });
  const rawAfterHours = sanitizeText(rules.afterHoursBehavior, 40, { allowNewlines: false });
  const afterHoursBehavior = VALID_AFTER_HOURS_BEHAVIORS.includes(rawAfterHours)
    ? rawAfterHours
    : DEFAULT_AI_BEHAVIOR.afterHoursBehavior;
  const afterHoursMessage = sanitizeText(rules.afterHoursMessage, 500, { allowNewlines: true });

  return {
    attendantName,
    tone,
    botIdentity,
    greeting,
    useEmojis,
    instructions,
    handoffRules,
    handoffTriggers,
    discountHandoffMessage,
    forbiddenWords,
    deliveryPolicy,
    paymentMethods,
    serviceHoursNote,
    afterHoursBehavior,
    afterHoursMessage
  };
}

function getTenantBusinessHours(tenant) {
  const bh = isPlainObject(tenant?.parsedSettings?.businessHours)
    ? tenant.parsedSettings.businessHours
    : {};
  return {
    timezone: bh.timezone || 'America/Sao_Paulo',
    schedule: isPlainObject(bh.schedule) ? bh.schedule : {},
    exceptions: Array.isArray(bh.exceptions) ? bh.exceptions : [],
    autoNationalHolidays: bh.autoNationalHolidays !== false
  };
}

/**
 * Valida e normaliza um patch parcial de comportamento da IA, mesclando sobre
 * o estado atual sem apagar sub-chaves existentes em `persona` e `rules`.
 */
function buildMergedBehaviorSettings(currentSettings = {}, payload = {}) {
  if (!isPlainObject(payload)) {
    throw createBadRequestError('Payload de comportamento da IA deve ser um objeto JSON válido.');
  }

  const cleanSettings = isPlainObject(currentSettings) ? { ...currentSettings } : {};
  const nextPersona = isPlainObject(cleanSettings.persona) ? { ...cleanSettings.persona } : {};
  const nextRules = isPlainObject(cleanSettings.rules) ? { ...cleanSettings.rules } : {};

  if (payload.attendantName !== undefined) {
    const val = sanitizeText(payload.attendantName, 80, { allowNewlines: false });
    nextPersona.attendantName = val || DEFAULT_AI_BEHAVIOR.attendantName;
  }
  if (payload.tone !== undefined) {
    const val = sanitizeText(payload.tone, 240, { allowNewlines: false });
    nextPersona.tone = val || DEFAULT_AI_BEHAVIOR.tone;
  }
  if (payload.botIdentity !== undefined) {
    nextPersona.botIdentity = sanitizeText(payload.botIdentity, 160, { allowNewlines: false });
  }
  if (payload.greeting !== undefined) {
    nextPersona.greeting = sanitizeText(payload.greeting, 400, { allowNewlines: true });
  }
  if (payload.useEmojis !== undefined) {
    if (typeof payload.useEmojis !== 'boolean') {
      throw createBadRequestError('O campo "useEmojis" deve ser booleano (true ou false).');
    }
    nextPersona.useEmojis = payload.useEmojis;
  }
  if (payload.instructions !== undefined) {
    nextPersona.instructions = sanitizeText(payload.instructions, 2500, { allowNewlines: true });
  }
  if (payload.handoffRules !== undefined) {
    nextPersona.handoffRules = sanitizeText(payload.handoffRules, 1200, { allowNewlines: true });
  }
  if (payload.handoffTriggers !== undefined) {
    nextPersona.handoffTriggers = normalizeStringArray(payload.handoffTriggers, {
      maxItems: 25,
      maxItemLen: 120,
      fieldName: 'handoffTriggers'
    });
  }
  if (payload.discountHandoffMessage !== undefined) {
    nextPersona.discountHandoffMessage = sanitizeText(payload.discountHandoffMessage, 300, {
      allowNewlines: false
    });
  }
  if (payload.forbiddenWords !== undefined) {
    nextPersona.forbiddenWords = normalizeStringArray(payload.forbiddenWords, {
      maxItems: 50,
      maxItemLen: 60,
      fieldName: 'forbiddenWords'
    });
  }

  if (payload.deliveryPolicy !== undefined) {
    const val = sanitizeText(payload.deliveryPolicy, 500, { allowNewlines: true });
    nextRules.deliveryPolicy = val || DEFAULT_AI_BEHAVIOR.deliveryPolicy;
  }
  if (payload.paymentMethods !== undefined) {
    const val = sanitizeText(payload.paymentMethods, 300, { allowNewlines: false });
    nextRules.paymentMethods = val || DEFAULT_AI_BEHAVIOR.paymentMethods;
  }
  if (payload.serviceHoursNote !== undefined) {
    nextRules.serviceHoursNote = sanitizeText(payload.serviceHoursNote, 400, { allowNewlines: true });
  }
  if (payload.afterHoursBehavior !== undefined) {
    const val = sanitizeText(payload.afterHoursBehavior, 40, { allowNewlines: false });
    if (!VALID_AFTER_HOURS_BEHAVIORS.includes(val)) {
      throw createBadRequestError(
        `Comportamento fora do horário inválido: "${val}". Valores aceitos: ${VALID_AFTER_HOURS_BEHAVIORS.join(', ')}.`
      );
    }
    nextRules.afterHoursBehavior = val;
  }
  if (payload.afterHoursMessage !== undefined) {
    nextRules.afterHoursMessage = sanitizeText(payload.afterHoursMessage, 500, { allowNewlines: true });
  }

  const partialUpdate = {
    persona: nextPersona,
    rules: nextRules
  };

  if (payload.businessHours !== undefined) {
    partialUpdate.businessHours = validateAndNormalizeBusinessHours(
      payload.businessHours,
      cleanSettings.businessHours || {}
    );
  }

  return partialUpdate;
}

/**
 * Aplica um rascunho de comportamento estritamente em memória (nunca persiste no banco nem no cache).
 */
function applyDraftBehaviorOverlay(tenant, draftBehavior = {}) {
  if (!tenant) return tenant;
  if (draftBehavior === undefined || draftBehavior === null) return tenant;
  if (!isPlainObject(draftBehavior)) {
    throw createBadRequestError('Rascunho draftBehavior deve ser um objeto JSON válido.');
  }

  const baseSettings = isPlainObject(tenant.parsedSettings) ? tenant.parsedSettings : {};
  const mergedPartial = buildMergedBehaviorSettings(baseSettings, draftBehavior);
  const nextSettings = {
    ...baseSettings,
    ...mergedPartial
  };

  return {
    ...tenant,
    parsedSettings: nextSettings
  };
}

/**
 * Persiste alterações de comportamento da IA para um tenant específico,
 * preservando chaves irmãs e gravando AuditLog com diff before/after.
 */
async function updateTenantAiBehavior(slug, payload = {}, actor = null) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    const err = new Error('Estabelecimento não encontrado.');
    err.statusCode = 404;
    throw err;
  }

  const beforeBehavior = getTenantAiBehavior(tenant);
  const beforeBusinessHours = getTenantBusinessHours(tenant);
  const currentSettings = isPlainObject(tenant.parsedSettings) ? tenant.parsedSettings : {};
  const partialSettings = buildMergedBehaviorSettings(currentSettings, payload);

  const updatedTenant = await tenantService.updateTenantSettings(slug, partialSettings);
  const afterBehavior = getTenantAiBehavior(updatedTenant);
  const afterBusinessHours = getTenantBusinessHours(updatedTenant);

  const beforeLog = payload.businessHours !== undefined
    ? { ...beforeBehavior, businessHours: beforeBusinessHours }
    : beforeBehavior;
  const afterLog = payload.businessHours !== undefined
    ? { ...afterBehavior, businessHours: afterBusinessHours }
    : afterBehavior;

  await auditService.recordAuditLog({
    tenantId: updatedTenant.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_UPDATE_AI_BEHAVIOR',
    entityType: 'TenantSettings',
    entityId: updatedTenant.id,
    before: beforeLog,
    after: afterLog,
    metadata: {
      tenantSlug: slug,
      updatedBusinessHours: payload.businessHours !== undefined
    }
  });

  realtimeBus.emitTenantEvent(updatedTenant.id, 'data_updated', { aiBehaviorUpdated: true });

  return {
    tenant: updatedTenant,
    behavior: afterBehavior,
    businessHours: afterBusinessHours,
    before: beforeLog,
    after: afterLog
  };
}

module.exports = {
  VALID_AFTER_HOURS_BEHAVIORS,
  DEFAULT_FORBIDDEN_WORDS,
  DEFAULT_AI_BEHAVIOR,
  getTenantAiBehavior,
  getTenantBusinessHours,
  applyDraftBehaviorOverlay,
  updateTenantAiBehavior,
  validateAndNormalizeBusinessHours
};
