const prisma = require('../../database/prisma');
const { logger } = require('../../config');
const tenantService = require('../tenants/tenantService');
const chatSessionService = require('../chat/chatSessionService');
const evolutionClient = require('../whatsapp/evolutionClient');
const holidaysService = require('./holidaysService');
const realtimeBus = require('../realtime/realtimeBus');

const DEFAULT_AGENDA_FEATURES = {
  manualAgenda: true,
  autoConfirmation: true,
  clientSelfBooking: false,
  whatsappCommand: true,
  confirmationLeadHours: 24
};

const AGENDA_PRESETS = {
  team_only: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: false,
    whatsappCommand: true,
    confirmationLeadHours: 24
  },
  clinic_self_booking: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: true,
    whatsappCommand: true,
    confirmationLeadHours: 24
  }
};

function normalizeDigits(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function phoneVariants(phone) {
  const digits = normalizeDigits(phone);
  if (!digits) return [];
  const set = new Set([digits]);

  const add9thVariants = (localDigits) => {
    if (localDigits.length === 10) {
      const with9 = `${localDigits.slice(0, 2)}9${localDigits.slice(2)}`;
      set.add(localDigits);
      set.add(`55${localDigits}`);
      set.add(with9);
      set.add(`55${with9}`);
    } else if (localDigits.length === 11 && localDigits[2] === '9') {
      const without9 = `${localDigits.slice(0, 2)}${localDigits.slice(3)}`;
      set.add(localDigits);
      set.add(`55${localDigits}`);
      set.add(without9);
      set.add(`55${without9}`);
    } else {
      set.add(localDigits);
      set.add(`55${localDigits}`);
    }
  };

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    add9thVariants(digits.slice(2));
  } else if (digits.length === 10 || digits.length === 11) {
    add9thVariants(digits);
  }
  return Array.from(set);
}

async function isAuthorizedAgendaOperator(tenantId, customerPhone) {
  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;
  return prisma.whatsAppContact.findFirst({
    where: {
      tenantId,
      phone: { in: variants },
      canUseAgendaCommand: true
    }
  });
}

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatDateBr(date) {
  const d = new Date(date);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

function formatDateIsoLocal(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTimeBr(date) {
  const d = new Date(date);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getAgendaFeatures(tenant) {
  const raw = tenant?.parsedSettings?.agendaFeatures || {};
  const lead = Number(raw.confirmationLeadHours);
  return {
    manualAgenda: raw.manualAgenda !== false,
    autoConfirmation: raw.autoConfirmation !== false,
    clientSelfBooking: Boolean(raw.clientSelfBooking),
    whatsappCommand: raw.whatsappCommand !== false,
    confirmationLeadHours: Number.isFinite(lead) && lead >= 1 && lead <= 168 ? lead : 24
  };
}

async function updateTenantAgendaFeatures(slug, payload = {}) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }

  let nextFeatures;
  if (payload.preset && AGENDA_PRESETS[payload.preset]) {
    nextFeatures = { ...AGENDA_PRESETS[payload.preset] };
  } else {
    const current = getAgendaFeatures(tenant);
    const lead = Number(payload.confirmationLeadHours);
    nextFeatures = {
      manualAgenda:
        typeof payload.manualAgenda === 'boolean' ? payload.manualAgenda : current.manualAgenda,
      autoConfirmation:
        typeof payload.autoConfirmation === 'boolean'
          ? payload.autoConfirmation
          : current.autoConfirmation,
      clientSelfBooking:
        typeof payload.clientSelfBooking === 'boolean'
          ? payload.clientSelfBooking
          : current.clientSelfBooking,
      whatsappCommand:
        typeof payload.whatsappCommand === 'boolean'
          ? payload.whatsappCommand
          : current.whatsappCommand,
      confirmationLeadHours:
        Number.isFinite(lead) && lead >= 1 && lead <= 168
          ? Math.round(lead)
          : current.confirmationLeadHours
    };
  }

  // Garante módulo 'appointments' ativo se qualquer sub-função estiver ativada
  const currentModules = Array.isArray(tenant.parsedModules) ? [...tenant.parsedModules] : [];
  const metaUpdates = {};
  if (payload.enableModule && !currentModules.includes('appointments')) {
    metaUpdates.enabledModules = [...currentModules, 'appointments'];
  }

  const updated = await tenantService.updateTenantSettings(
    slug,
    { agendaFeatures: nextFeatures },
    metaUpdates
  );

  return {
    tenant: updated,
    agendaFeatures: getAgendaFeatures(updated)
  };
}

/**
 * Emite notificação direta no Sino do painel para o tenant proprietário.
 */
async function createAgendaBellNotification(tenantId, { title, message, category = 'NEWS' }) {
  try {
    const notif = await prisma.systemNotification.create({
      data: {
        title: String(title || 'Atualização na Agenda').slice(0, 120),
        message: String(message || '').slice(0, 1000),
        category,
        targetTenantId: tenantId,
        adminOnly: false,
        linkTab: 'appointments',
        createdByName: 'Agenda NEO',
        active: true
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'notifications_updated', { notificationId: notif.id });
    return notif;
  } catch (err) {
    logger.warn({ err: err.message, tenantId }, 'Falha ao criar notificação da agenda no sino');
    return null;
  }
}

/**
 * Calcula conflitos de horário na agenda de um tenant considerando duração real do serviço.
 */
async function checkSlotConflict(
  tenantId,
  scheduledAt,
  durationMinutes = 60,
  excludeId = null,
  professionalId = null
) {
  const start = new Date(scheduledAt);
  if (Number.isNaN(start.getTime())) return { hasConflict: false, conflicts: [] };
  const dur = Math.max(15, Number(durationMinutes) || 60);
  const end = new Date(start.getTime() + dur * 60 * 1000);

  const dayStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0);
  const dayEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);

  const where = {
    tenantId,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (excludeId) {
    where.id = { not: String(excludeId) };
  }
  if (professionalId) {
    where.professionalId = String(professionalId);
  }

  const sameDay = await prisma.appointment.findMany({
    where,
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' }
  });

  const conflicts = sameDay.filter((appt) => {
    const aStart = new Date(appt.scheduledAt).getTime();
    const aDur = Math.max(15, Number(appt.agreedDuration || appt.service?.durationMinutes || 60));
    const aEnd = aStart + aDur * 60 * 1000;
    return start.getTime() < aEnd && end.getTime() > aStart;
  });

  return {
    hasConflict: conflicts.length > 0,
    conflicts: conflicts.map((c) => ({
      id: c.id,
      title: c.title || c.service?.name || 'Compromisso',
      customerName: c.customerName,
      scheduledAt: c.scheduledAt,
      durationMinutes: Number(c.agreedDuration || c.service?.durationMinutes || 60)
    }))
  };
}

/**
 * Motor de disponibilidade de horários livres (espelhado na lógica do Cal.com).
 * Cruza expediente comercial, feriados/exceções e agendamentos ocupados com suas durações.
 */
async function getAvailableSlots(tenant, dateIso, durationMinutes = 60, professionalId = null) {
  const dur = Math.max(15, Math.min(480, Number(durationMinutes) || 60));
  const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const targetDate = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
    : new Date();
  const normalizedDateIso = formatDateIsoLocal(targetDate);

  const bh = tenant?.parsedSettings?.businessHours || {};
  const exceptions = Array.isArray(bh.exceptions) ? bh.exceptions : [];
  const customException = exceptions.find((ex) => ex.date === normalizedDateIso);

  if (customException && customException.type === 'fechado') {
    return {
      date: normalizedDateIso,
      isOpen: false,
      reason: customException.reason || 'Feriado / Folga cadastrada',
      durationMinutes: dur,
      slots: [],
      availableTimes: []
    };
  }

  // Checa feriados nacionais se ativado
  if (bh.autoNationalHolidays) {
    const national = holidaysService.buildLocalBrazilHolidays(targetDate.getFullYear()) || [];
    const hit = national.find((h) => h.date === normalizedDateIso);
    if (hit && !customException) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: `Feriado nacional: ${hit.name}`,
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
  }

  // Determina janelas de atendimento do dia da semana (suporta chaves numéricas '0'..'6' e nomes 'segunda'..'sabado')
  const dayKeys = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const dow = targetDate.getDay();
  const dayKey = dayKeys[dow];
  const numericKey = String(dow);
  let periods = [];

  if (customException && customException.type === 'horario_especial') {
    const spOpen = customException.specialHours?.open || customException.open || '08:00';
    const spClose = customException.specialHours?.close || customException.close || '18:00';
    periods = [{ open: spOpen, close: spClose }];
  } else if (bh.schedule && Array.isArray(bh.schedule[numericKey])) {
    const ranges = bh.schedule[numericKey];
    if (ranges.length === 0) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Estabelecimento fechado neste dia da semana',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    periods = ranges
      .map((r) => ({ open: r.start || r.open, close: r.end || r.close }))
      .filter((r) => r.open && r.close);
  } else if (bh.schedule && bh.schedule[dayKey]) {
    const dayCfg = bh.schedule[dayKey];
    if (dayCfg.closed) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Estabelecimento fechado neste dia da semana',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    if (Array.isArray(dayCfg.periods) && dayCfg.periods.length > 0) {
      periods = dayCfg.periods.map((p) => ({ open: p.open || p.start, close: p.close || p.end }));
    } else if (dayCfg.open && dayCfg.close) {
      periods = [{ open: dayCfg.open, close: dayCfg.close }];
    }
  } else {
    // Fallback comercial padrão (Seg-Sáb 08:00-18:00)
    if (dow === 0) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Fechado aos domingos',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    periods = [{ open: '08:00', close: '18:00' }];
  }

  const dayStart = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    0,
    0,
    0,
    0
  );
  const dayEnd = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    23,
    59,
    59,
    999
  );

  const where = {
    tenantId: tenant.id,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (professionalId) where.professionalId = String(professionalId);

  const existing = await prisma.appointment.findMany({
    where,
    include: { service: true },
    orderBy: { scheduledAt: 'asc' }
  });

  const busyIntervals = existing.map((a) => {
    const s = new Date(a.scheduledAt);
    const startMin = s.getHours() * 60 + s.getMinutes();
    const dMin = Math.max(15, Number(a.agreedDuration || a.service?.durationMinutes || 60));
    return { start: startMin, end: startMin + dMin };
  });

  const now = new Date();
  const isToday = formatDateIsoLocal(now) === normalizedDateIso;
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + 15;

  const stepMinutes = dur >= 60 ? 30 : 30;
  const slots = [];

  for (const period of periods) {
    const pStart = parseTimeToMinutes(period.open);
    const pEnd = parseTimeToMinutes(period.close);
    if (pStart === null || pEnd === null || pEnd <= pStart) continue;

    for (let cursor = pStart; cursor + dur <= pEnd; cursor += stepMinutes) {
      const slotEnd = cursor + dur;
      const isPast = isToday && cursor < nowMinutes;
      const overlaps = busyIntervals.some((b) => cursor < b.end && slotEnd > b.start);
      const timeStr = minutesToTime(cursor);
      const slotDate = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate(),
        Math.floor(cursor / 60),
        cursor % 60,
        0,
        0
      );
      slots.push({
        time: timeStr,
        iso: slotDate.toISOString(),
        available: !isPast && !overlaps
      });
    }
  }

  return {
    date: normalizedDateIso,
    isOpen: true,
    reason: null,
    durationMinutes: dur,
    slots,
    availableTimes: slots.filter((s) => s.available).map((s) => s.time),
    busyCount: existing.length
  };
}

/**
 * Monta resumo de disponibilidade dos próximos dias para o prompt da IA (quando clientSelfBooking=true).
 */
async function buildAvailabilityPromptContext(tenant) {
  const features = getAgendaFeatures(tenant);
  if (!features.clientSelfBooking) return '';

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true },
    orderBy: { name: 'asc' },
    take: 25
  });

  const lines = [];
  const today = new Date();
  for (let offset = 0; offset < 4; offset++) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const iso = formatDateIsoLocal(dt);
    const avail = await getAvailableSlots(tenant, iso, 60);
    if (!avail.isOpen) {
      lines.push(`- ${formatDateBr(dt)} (${iso}): FECHADO (${avail.reason})`);
    } else if (avail.availableTimes.length === 0) {
      lines.push(`- ${formatDateBr(dt)} (${iso}): Agenda lotada`);
    } else {
      const sample = avail.availableTimes.slice(0, 10).join(', ');
      lines.push(`- ${formatDateBr(dt)} (${iso}): horários livres -> ${sample}`);
    }
  }

  const servicesBlock =
    services.length > 0
      ? services
          .map(
            (s) =>
              `• ${s.name}: ${s.durationMinutes} min${s.price ? ` (R$ ${Number(s.price).toFixed(2).replace('.', ',')})` : ''}`
          )
          .join('\n')
      : '• Atendimento / Consulta padrão: 60 min';

  return [
    '=== MÓDULO DE AUTOAGENDAMENTO ATIVO ===',
    'O cliente PODE agendar horários diretamente por aqui.',
    'Serviços e durações disponíveis:',
    servicesBlock,
    '',
    'Disponibilidade real dos próximos dias (considerando duração e horários já ocupados):',
    lines.join('\n'),
    '',
    'REGRAS DE AGENDAMENTO:',
    '1. Antes de confirmar qualquer horário, verifique na lista acima se o dia/horário está livre considerando a duração do serviço.',
    '2. Se estiver ocupado ou fora do expediente, sugira 2 ou 3 horários livres próximos.',
    '3. Peça a confirmação explícita do cliente (nome, dia, horário e serviço) antes de gravar.',
    '4. SOMENTE quando o cliente confirmar que quer agendar, inclua no final da resposta a tag oculta:',
    '[BOOK_APPOINTMENT:{"customerName":"Nome","serviceName":"Serviço","date":"YYYY-MM-DD","time":"HH:mm","durationMinutes":60,"address":""}]'
  ].join('\n');
}

/**
 * Dispara a pergunta de confirmação no WhatsApp para um agendamento específico.
 */
async function sendAppointmentConfirmation(tenant, appointmentId, instanceName = null) {
  const appt = await prisma.appointment.findFirst({
    where: { id: String(appointmentId), tenantId: tenant.id },
    include: { service: true, professional: true }
  });
  if (!appt) {
    throw new Error('Compromisso não encontrado neste estabelecimento.');
  }
  const phone = normalizeDigits(appt.customerPhone);
  if (!phone) {
    throw new Error('Este compromisso não possui número de WhatsApp cadastrado.');
  }

  const serviceLabel = appt.title || appt.service?.name || 'serviço agendado';
  const dateBr = formatDateBr(appt.scheduledAt);
  const timeBr = formatTimeBr(appt.scheduledAt);
  const firstName = String(appt.customerName || 'cliente').trim().split(/\s+/)[0];
  const addressPart = appt.address ? ` no endereço *${appt.address}*` : '';

  const messageText =
    `Olá, ${firstName}! Tudo bem?\n\n` +
    `Passando para confirmar *${serviceLabel}* agendado para o dia *${dateBr}* às *${timeBr}*${addressPart}.\n\n` +
    `Está confirmado? Pode responder *Sim* ou *Não* por aqui.`;

  // Busca instância WhatsApp conectada do tenant (se não fornecida)
  let activeInstance = instanceName;
  if (!activeInstance) {
    const waAccount = await prisma.tenantWhatsAppSession.findFirst({
      where: { tenantId: tenant.id, status: 'CONNECTED' }
    });
    activeInstance = waAccount?.instanceName || null;
  }

  let deliveredViaWhatsApp = false;
  if (activeInstance) {
    try {
      await evolutionClient.sendTextMessage(activeInstance, phone, messageText);
      deliveredViaWhatsApp = true;
    } catch (err) {
      logger.warn(
        { err: err.message, tenantId: tenant.id, appointmentId: appt.id },
        'WhatsApp desconectado ao disparar confirmação; registrado no histórico local'
      );
    }
  }

  await chatSessionService.getOrCreateSession(tenant.id, phone, appt.customerName);
  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone: phone,
    role: 'model',
    content: messageText,
    metadata: {
      action: 'agenda_confirmation_request',
      appointmentId: appt.id
    }
  });

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      confirmationStatus: 'AWAITING_REPLY',
      confirmationSentAt: new Date()
    },
    include: { service: true, professional: true }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });

  return {
    appointment: updated,
    messageText,
    deliveredViaWhatsApp
  };
}

function classifyYesNo(rawText) {
  const norm = normalizeText(rawText).replace(/[!.,?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!norm) return null;

  const negativePatterns = [
    /^(nao|n|negativo|cancela|cancelar|desmarcar|desmarco|remarcar|adiar)\b/,
    /\b(nao vou|nao posso|nao consigo|nao vai dar|nao da|nao confirmo|prefiro remarcar|quero cancelar|preciso desmarcar|mudar o horario|outro dia)\b/
  ];
  for (const rx of negativePatterns) {
    if (rx.test(norm)) return 'NO';
  }

  const positivePatterns = [
    /^(sim|s|ss|sss|ok|okay|beleza|blz|certo|confirmado|confirmo|positivo|fechado|combinado|pode|claro|com certeza|show|top|perfeito|ta certo|tudo certo|tudo ok|estarei)\b/,
    /\b(pode vir|ta confirmado|esta confirmado|esta sim|tudo certo|pode confirmar|confirmo sim|confirmadissimo)\b/
  ];
  for (const rx of positivePatterns) {
    if (rx.test(norm)) return 'YES';
  }

  return null;
}

/**
 * Intercepta resposta Sim/Não de um cliente que possui agendamento aguardando confirmação.
 */
async function tryHandleConfirmationReply({ tenant, customerPhone, text, instanceName = null }) {
  const features = getAgendaFeatures(tenant);
  if (!features.autoConfirmation) return null;

  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;

  const pendingAppt = await prisma.appointment.findFirst({
    where: {
      tenantId: tenant.id,
      customerPhone: { in: variants },
      confirmationStatus: 'AWAITING_REPLY',
      status: { not: 'CANCELLED' }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' }
  });

  if (!pendingAppt) return null;

  const decision = classifyYesNo(text);
  if (!decision) return null;

  const serviceLabel = pendingAppt.title || pendingAppt.service?.name || 'serviço';
  const dateBr = formatDateBr(pendingAppt.scheduledAt);
  const timeBr = formatTimeBr(pendingAppt.scheduledAt);
  const firstName = String(pendingAppt.customerName || 'cliente').trim().split(/\s+/)[0];

  const isConfirmed = decision === 'YES';
  const nextConfStatus = isConfirmed ? 'CONFIRMED' : 'DECLINED';

  const updated = await prisma.appointment.update({
    where: { id: pendingAppt.id },
    data: {
      confirmationStatus: nextConfStatus,
      confirmedAt: new Date(),
      confirmationReplyText: String(text || '').trim().slice(0, 220),
      ...(isConfirmed ? {} : { status: 'CANCELLED' })
    },
    include: { service: true, professional: true }
  });

  const replyText = isConfirmed
    ? `Perfeito, ${firstName}! Já deixei *${serviceLabel}* confirmado na agenda para o dia *${dateBr}* às *${timeBr}*. Qualquer coisa é só chamar por aqui.`
    : `Entendido, ${firstName}! Marquei *${serviceLabel}* (${dateBr} às ${timeBr}) como desconfirmado aqui na agenda. Se quiser remarcar para outro dia ou horário, é só avisar.`;

  if (instanceName) {
    await evolutionClient.sendTextMessage(instanceName, customerPhone, replyText).catch(() => {});
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone,
    role: 'model',
    content: replyText,
    metadata: {
      action: isConfirmed ? 'agenda_confirmed_by_client' : 'agenda_declined_by_client',
      appointmentId: updated.id
    }
  });

  // Lança notificação imediata no Sino do painel da empresa
  await createAgendaBellNotification(tenant.id, {
    title: isConfirmed
      ? `Agenda confirmada: ${updated.customerName}`
      : `Serviço desconfirmado: ${updated.customerName}`,
    message: isConfirmed
      ? `${updated.customerName} confirmou "${serviceLabel}" para ${dateBr} às ${timeBr}. Resposta: "${String(text).trim().slice(0, 120)}".`
      : `${updated.customerName} desconfirmou "${serviceLabel}" (${dateBr} às ${timeBr}). Resposta: "${String(text).trim().slice(0, 120)}".`,
    category: isConfirmed ? 'TIP' : 'ALERT'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });

  return {
    handled: true,
    decision,
    appointment: updated,
    text: replyText
  };
}

/**
 * Parser inteligente para o comando `!agenda` via WhatsApp (aceita formato estruturado OU texto natural).
 */
function parseAgendaCommandText(rawText, services = []) {
  const body = String(rawText || '')
    .replace(/^(?:!|\/)?agend(?:a|ar)\b[:\s-]*/i, '')
    .trim();
  if (!body || /^ajuda|help|\?$/i.test(body)) {
    return { isHelp: true };
  }

  const now = new Date();
  let customerName = '';
  let serviceTitle = '';
  let address = '';
  let customerPhone = '';
  let dateIso = '';
  let timeStr = '';
  let durationMinutes = null;

  // 1. Tenta extrair campos rotulados (ex: "Cliente: João | Dia: 12/12 | Hora: 14:30 | Local: Rua X | Tel: ... | Serviço: ... | Duração: 90min")
  const extractLabeled = (patterns) => {
    for (const rx of patterns) {
      const m = body.match(rx);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };

  customerName = extractLabeled([
    /(?:^|[|\n,;])\s*(?:cliente|nome)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  serviceTitle = extractLabeled([
    /(?:^|[|\n,;])\s*(?:servi[çc]o|tipo|tarefa|compromisso)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  address = extractLabeled([
    /(?:^|[|\n,;])\s*(?:local|endere[çc]o|rua|av\.?)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  const rawPhoneLabeled = extractLabeled([
    /(?:^|[|\n,;])\s*(?:tel(?:efone)?|whatsapp|fone|cel(?:ular)?)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  if (rawPhoneLabeled) customerPhone = normalizeDigits(rawPhoneLabeled);

  // 2. Extrai telefone em qualquer posição (10 a 13 dígitos)
  if (!customerPhone) {
    const phoneMatch = body.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/);
    if (phoneMatch) {
      const d = normalizeDigits(phoneMatch[0]);
      if (d.length >= 10 && d.length <= 13) customerPhone = d;
    }
  }

  // 3. Extrai data (DD/MM/YYYY, DD/MM, hoje, amanhã)
  const normBody = normalizeText(body);
  const fullDateMatch = body.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (fullDateMatch) {
    const dd = Number(fullDateMatch[1]);
    const mm = Number(fullDateMatch[2]);
    let yyyy = fullDateMatch[3] ? Number(fullDateMatch[3]) : now.getFullYear();
    if (yyyy < 100) yyyy += 2000;
    const candidate = new Date(yyyy, mm - 1, dd);
    if (!fullDateMatch[3] && candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      candidate.setFullYear(yyyy + 1);
    }
    dateIso = formatDateIsoLocal(candidate);
  } else if (/\bamanha\b/.test(normBody)) {
    const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    dateIso = formatDateIsoLocal(tmr);
  } else if (/\bhoje\b/.test(normBody)) {
    dateIso = formatDateIsoLocal(now);
  } else {
    // Próximo dia da semana (segunda, terca, quarta, quinta, sexta, sabado)
    const weekdays = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
    for (let i = 0; i < weekdays.length; i++) {
      if (new RegExp(`\\b${weekdays[i]}\\b`).test(normBody)) {
        let diff = (i - now.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        const nextWd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
        dateIso = formatDateIsoLocal(nextWd);
        break;
      }
    }
  }

  // 4. Extrai duração (ex: "90min", "60 min", "1h30", "2 horas", "duração: 45")
  const durMinMatch = body.match(/\b(\d{2,3})\s*(?:min(?:utos?)?|m)\b/i);
  const durHrMinMatch = body.match(/\b(\d)\s*h\s*(\d{2})\b/i);
  const durHrOnlyMatch = body.match(/\b(\d)\s*(?:horas?|hrs?)\b/i);
  const durLabeled = extractLabeled([/(?:^|[|\n,;])\s*dura[çc][ãa]o\s*[:=-]\s*([^|\n,;]+)/i]);

  if (durLabeled) {
    const n = parseInt(durLabeled, 10);
    if (Number.isFinite(n)) {
      durationMinutes = /h/i.test(durLabeled) && n <= 8 ? n * 60 : n;
    }
  } else if (durMinMatch) {
    durationMinutes = Number(durMinMatch[1]);
  } else if (durHrOnlyMatch) {
    durationMinutes = Number(durHrOnlyMatch[1]) * 60;
  }

  // 5. Extrai horário (HH:mm ou HHhMM ou HHh — evitando confundir com duração)
  const timeColonMatch = body.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  const timeHMatch = body.match(/(?:[àa]s\s*|\b)([01]?\d|2[0-3])h([0-5]\d)?\b/i);
  if (timeColonMatch) {
    timeStr = `${String(Number(timeColonMatch[1])).padStart(2, '0')}:${timeColonMatch[2]}`;
  } else if (timeHMatch) {
    const h = Number(timeHMatch[1]);
    const min = timeHMatch[2] ? Number(timeHMatch[2]) : 0;
    // Se for algo tipo "1h" sem "às" e já sem duração, trata > 6 como horário
    if (h >= 6 || /[àa]s/i.test(timeHMatch[0]) || timeHMatch[2]) {
      timeStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }
  if (!durationMinutes && durHrMinMatch && !timeHMatch) {
    durationMinutes = Number(durHrMinMatch[1]) * 60 + Number(durHrMinMatch[2]);
  }

  // 6. Se não vieram rótulos explícitos, extrai partes separadas por vírgula / pipe / quebra de linha
  const segments = body
    .split(/[|\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !/^(?:cliente|nome|servi[çc]o|tipo|local|endere[çc]o|tel|whatsapp|dia|data|hora|hor[áa]rio|dura[çc][ãa]o)\s*[:=-]/i.test(s));

  const leftoverSegments = segments.filter((seg) => {
    const clean = seg
      .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, '')
      .replace(/\b(?:hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b/gi, '')
      .replace(/\b([01]?\d|2[0-3])[:h]([0-5]\d)?\b/gi, '')
      .replace(/\b\d{1,3}\s*(?:min(?:utos?)?|horas?|hrs?|h)\b/gi, '')
      .replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/g, '')
      .replace(/[àa]s/gi, '')
      .trim();
    return clean.length >= 2;
  });

  if (!customerName && leftoverSegments.length > 0) {
    customerName = leftoverSegments.shift();
  }
  if (!address) {
    const addrIdx = leftoverSegments.findIndex((s) =>
      /\b(rua|r\.|av\.?|avenida|travessa|estrada|rodovia|alameda|bairro|n[º°]|\d{2,4})\b/i.test(s)
    );
    if (addrIdx >= 0) {
      address = leftoverSegments.splice(addrIdx, 1)[0];
    }
  }
  if (!serviceTitle && leftoverSegments.length > 0) {
    serviceTitle = leftoverSegments.shift();
  }
  if (!address && leftoverSegments.length > 0) {
    address = leftoverSegments.shift();
  }

  // Tenta casar com ServiceItem cadastrado para puxar duração/preço padrão
  let matchedService = null;
  if (serviceTitle && Array.isArray(services) && services.length > 0) {
    const normTitle = normalizeText(serviceTitle);
    matchedService =
      services.find((s) => normalizeText(s.name) === normTitle) ||
      services.find(
        (s) => normalizeText(s.name).includes(normTitle) || normTitle.includes(normalizeText(s.name))
      ) ||
      null;
  }

  const finalDuration =
    durationMinutes || (matchedService ? Number(matchedService.durationMinutes) : 60);

  if (!dateIso) {
    dateIso = formatDateIsoLocal(now);
  }
  if (!timeStr) {
    timeStr = '09:00';
  }

  const [y, mo, d] = dateIso.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const scheduledDate = new Date(y, mo - 1, d, hh, mm, 0, 0);

  return {
    isHelp: false,
    customerName: customerName || 'Cliente',
    serviceTitle: serviceTitle || matchedService?.name || 'Atendimento agendado',
    serviceId: matchedService?.id || null,
    agreedPrice: matchedService ? Number(matchedService.price) : null,
    address: address || null,
    customerPhone: customerPhone || '',
    dateIso,
    timeStr,
    scheduledAt: scheduledDate.toISOString(),
    durationMinutes: Math.max(15, Number(finalDuration) || 60)
  };
}

/**
 * Processa o comando `!agenda` e sua confirmação em 2 etapas para contatos autorizados.
 */
async function tryHandleWhatsAppAgendaCommand({
  tenant,
  customerPhone,
  text,
  instanceName = null
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.whatsappCommand) return null;

  const trimmed = String(text || '').trim();
  if (!trimmed) return null;

  const contact = await isAuthorizedAgendaOperator(tenant.id, customerPhone);

  if (!contact) return null;

  const session = await chatSessionService.getOrCreateSession(tenant.id, customerPhone);
  const isAgendaCmdSyntax = /^(?:!|\/)?agend(?:a|ar)\b(?:\s*:|\s+|$)/i.test(trimmed);

  // Etapa 2: Contato autorizado respondendo SIM ou NÃO ao resumo do comando agenda
  if (session.state === 'AWAITING_AGENDA_CMD_CONFIRM' && !isAgendaCmdSyntax) {
    const decision = classifyYesNo(trimmed);
    if (!decision) return null;

    let draft = null;
    try {
      draft = session.stateData ? JSON.parse(session.stateData) : null;
    } catch {
      draft = null;
    }

    await chatSessionService.updateSessionState(tenant.id, customerPhone, 'IDLE', null);

    if (decision === 'NO' || !draft) {
      const cancelMsg = 'Combinado, cancelei o rascunho. Nada foi salvo na agenda.';
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'user',
        content: trimmed
      });
      if (instanceName) {
        await evolutionClient.sendTextMessage(instanceName, customerPhone, cancelMsg).catch(() => {});
      }
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: cancelMsg,
        metadata: { action: 'agenda_cmd_cancelled' }
      });
      return { handled: true, action: 'cancelled', text: cancelMsg };
    }

    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone,
      role: 'user',
      content: trimmed
    });

    const saved = await prisma.appointment.create({
      data: {
        tenantId: tenant.id,
        serviceId: draft.serviceId || null,
        title: draft.serviceTitle,
        address: draft.address || null,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone || '',
        scheduledAt: new Date(draft.scheduledAt),
        status: 'CONFIRMED',
        confirmationStatus: 'PENDING',
        source: 'WHATSAPP_CMD',
        agreedPrice: draft.agreedPrice ?? null,
        agreedDuration: draft.durationMinutes || 60,
        checkinChecklist: JSON.stringify([]),
        notes: `Criado via !agenda no WhatsApp por ${contact.name || contact.phone}`
      },
      include: { service: true, professional: true }
    });

    const dateBr = formatDateBr(saved.scheduledAt);
    const timeBr = formatTimeBr(saved.scheduledAt);
    const savedMsg =
      `Salvo na agenda! ✅\n\n` +
      `*${saved.title}* para *${saved.customerName}* em *${dateBr} às ${timeBr}*` +
      `${saved.address ? ` (${saved.address})` : ''}.` +
      `${saved.customerPhone ? ' O cliente receberá o pedido de confirmação automático no WhatsApp.' : ''}`;

    if (instanceName) {
      await evolutionClient.sendTextMessage(instanceName, customerPhone, savedMsg).catch(() => {});
    }
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone,
      role: 'model',
      content: savedMsg,
      metadata: { action: 'agenda_cmd_saved', appointmentId: saved.id }
    });

    await createAgendaBellNotification(tenant.id, {
      title: `Novo agendamento via !agenda: ${saved.customerName}`,
      message: `${contact.name || contact.phone} adicionou "${saved.title}" para ${dateBr} às ${timeBr}${saved.address ? ` em ${saved.address}` : ''}.`,
      category: 'NEWS'
    });

    realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: saved.id });

    return { handled: true, action: 'saved', appointment: saved, text: savedMsg };
  }

  // Etapa 1: Comando !agenda ou Agenda: recebido
  if (!isAgendaCmdSyntax) return null;

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone,
    role: 'user',
    content: trimmed
  });

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const parsed = parseAgendaCommandText(trimmed, services);

  if (parsed.isHelp) {
    const helpMsg =
      `Para adicionar um compromisso direto na agenda, envie assim:\n\n` +
      `*!agenda João Silva, 15/12 14:30, Rua das Flores 120, Desentupimento pia, 60min, 51999998888*\n\n` +
      `(O telefone é opcional — se o cliente já estiver nos contatos, preencho automaticamente.)`;
    if (instanceName) {
      await evolutionClient.sendTextMessage(instanceName, customerPhone, helpMsg).catch(() => {});
    }
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone,
      role: 'model',
      content: helpMsg,
      metadata: { action: 'agenda_cmd_help' }
    });
    return { handled: true, action: 'help', text: helpMsg };
  }

  // Se telefone não foi informado, tenta buscar contato salvo pelo nome
  if (!parsed.customerPhone && parsed.customerName && parsed.customerName !== 'Cliente') {
    const foundContact = await prisma.whatsAppContact.findFirst({
      where: {
        tenantId: tenant.id,
        OR: [
          { name: { contains: parsed.customerName } },
          { pushName: { contains: parsed.customerName } }
        ]
      }
    });
    if (foundContact?.phone) {
      parsed.customerPhone = normalizeDigits(foundContact.phone);
    }
  }

  const conflictInfo = await checkSlotConflict(
    tenant.id,
    parsed.scheduledAt,
    parsed.durationMinutes
  );

  await chatSessionService.updateSessionState(
    tenant.id,
    customerPhone,
    'AWAITING_AGENDA_CMD_CONFIRM',
    parsed
  );

  const dateBr = formatDateBr(parsed.scheduledAt);
  const timeBr = formatTimeBr(parsed.scheduledAt);
  const conflictWarning = conflictInfo.hasConflict
    ? `\n⚠️ *Atenção:* já existe "${conflictInfo.conflicts[0].title}" nesse horário.\n`
    : '';

  const confirmMsg =
    `Confirma incluir este serviço na agenda?\n\n` +
    `• *Cliente:* ${parsed.customerName}\n` +
    `• *Serviço:* ${parsed.serviceTitle}\n` +
    `• *Data e horário:* ${dateBr} às ${timeBr} (${parsed.durationMinutes} min)\n` +
    `• *Local:* ${parsed.address || 'Não informado'}\n` +
    `• *Telefone:* ${parsed.customerPhone || 'Não informado'}` +
    `${conflictWarning}\n` +
    `Responda *SIM* para confirmar ou *NÃO* para cancelar.`;

  if (instanceName) {
    await evolutionClient.sendTextMessage(instanceName, customerPhone, confirmMsg).catch(() => {});
  }
  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone,
    role: 'model',
    content: confirmMsg,
    metadata: { action: 'agenda_cmd_confirm_prompt', draft: parsed }
  });

  return { handled: true, action: 'awaiting_confirm', draft: parsed, text: confirmMsg };
}

/**
 * Grava agendamento solicitado diretamente pelo cliente via IA ([BOOK_APPOINTMENT:...]).
 */
async function createBotBookedAppointment({
  tenant,
  customerPhone,
  customerName,
  booking,
  allowStaffOverride = false
}) {
  const features = getAgendaFeatures(tenant);
  if (!allowStaffOverride && !features.clientSelfBooking) {
    return { created: false, reason: 'clientSelfBooking_disabled' };
  }

  const m = String(booking.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const normalizedTime = String(booking.time || '').trim() || '09:00';
  const tm = normalizedTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m || !tm) {
    return { created: false, reason: 'invalid_datetime' };
  }

  const scheduledAt = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(tm[1]),
    Number(tm[2]),
    0,
    0
  );

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const normSvc = normalizeText(booking.serviceName || '');
  const matchedService =
    services.find((s) => normalizeText(s.name) === normSvc) ||
    services.find((s) => normSvc && normalizeText(s.name).includes(normSvc)) ||
    null;

  const durationMinutes = Math.max(
    15,
    Number(booking.durationMinutes || matchedService?.durationMinutes || 60)
  );

  const conflict = await checkSlotConflict(tenant.id, scheduledAt, durationMinutes);
  if (conflict.hasConflict && !allowStaffOverride) {
    return { created: false, reason: 'slot_conflict', conflicts: conflict.conflicts };
  }

  const resolvedCustomerPhone = allowStaffOverride
    ? normalizeDigits(booking.customerPhone || '')
    : normalizeDigits(customerPhone);

  const overlapNote =
    allowStaffOverride && conflict.hasConflict
      ? ` (Observação: já havia "${conflict.conflicts[0]?.title || 'compromisso'}" próximo deste horário)`
      : '';

  const saved = await prisma.appointment.create({
    data: {
      tenantId: tenant.id,
      serviceId: matchedService?.id || null,
      title: booking.serviceName || matchedService?.name || 'Atendimento agendado',
      address: booking.address || null,
      customerName: booking.customerName || customerName || (resolvedCustomerPhone ? `Cliente ${resolvedCustomerPhone}` : 'Cliente'),
      customerPhone: resolvedCustomerPhone,
      scheduledAt,
      status: 'CONFIRMED',
      confirmationStatus: allowStaffOverride
        ? (resolvedCustomerPhone ? 'PENDING' : 'CONFIRMED')
        : 'CONFIRMED',
      confirmedAt: allowStaffOverride && resolvedCustomerPhone ? null : new Date(),
      source: allowStaffOverride ? 'WHATSAPP_CMD' : 'WHATSAPP_BOT',
      agreedPrice: matchedService ? Number(matchedService.price) : null,
      agreedDuration: durationMinutes,
      checkinChecklist: JSON.stringify([]),
      notes: allowStaffOverride
        ? `Agendado pela equipe via WhatsApp IA (${normalizeDigits(customerPhone)})${overlapNote}`
        : 'Agendado automaticamente pelo cliente via WhatsApp IA'
    },
    include: { service: true, professional: true }
  });

  await createAgendaBellNotification(tenant.id, {
    title: allowStaffOverride
      ? `Novo agendamento da equipe (WhatsApp): ${saved.customerName}`
      : `Novo agendamento pelo WhatsApp: ${saved.customerName}`,
    message: `${saved.customerName} — "${saved.title}" para ${formatDateBr(saved.scheduledAt)} às ${formatTimeBr(saved.scheduledAt)}${saved.address ? ` (${saved.address})` : ''}.`,
    category: 'NEWS'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: saved.id });

  return { created: true, appointment: saved };
}

let schedulerTimer = null;
let schedulerRunning = false;

/**
 * Scheduler de confirmação automática: verifica compromissos próximos e dispara confirmação no WhatsApp.
 */
async function runConfirmationScheduler() {
  if (schedulerRunning) return { skipped: true };
  schedulerRunning = true;
  const summary = { sent: 0, markedNoResponse: 0 };

  try {
    const tenants = await prisma.tenant.findMany({
      where: { active: true },
      include: { whatsappAccounts: true }
    });

    const now = Date.now();

    for (const rawTenant of tenants) {
      const tenant = tenantService.parseTenantSettings(rawTenant);
      if (!tenant.parsedModules.includes('appointments')) continue;
      const features = getAgendaFeatures(tenant);
      if (!features.autoConfirmation) continue;

      const leadMs = features.confirmationLeadHours * 3600 * 1000;
      const windowEnd = new Date(now + leadMs);
      const windowStart = new Date(now + 15 * 60 * 1000);

      // 1. Dispara confirmações pendentes dentro da janela configurada
      const pending = await prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          confirmationStatus: 'PENDING',
          status: { notIn: ['CANCELLED', 'COMPLETED'] },
          scheduledAt: { gte: windowStart, lte: windowEnd }
        },
        take: 10
      });

      const connectedWa = (rawTenant.whatsappAccounts || []).find((w) => w.status === 'CONNECTED');
      for (const appt of pending) {
        if (!normalizeDigits(appt.customerPhone)) continue;
        await sendAppointmentConfirmation(tenant, appt.id, connectedWa?.instanceName || null).catch(
          () => {}
        );
        summary.sent += 1;
      }

      // 2. Marca como NO_RESPONSE agendamentos que ficaram sem resposta faltando <= 45 min
      const noReplyCutoff = new Date(now + 45 * 60 * 1000);
      const stale = await prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          confirmationStatus: 'AWAITING_REPLY',
          status: { notIn: ['CANCELLED', 'COMPLETED'] },
          scheduledAt: { lte: noReplyCutoff, gte: new Date(now - 2 * 3600 * 1000) }
        },
        take: 10
      });

      for (const appt of stale) {
        await prisma.appointment.update({
          where: { id: appt.id },
          data: { confirmationStatus: 'NO_RESPONSE' }
        });
        await createAgendaBellNotification(tenant.id, {
          title: `Sem resposta na agenda: ${appt.customerName}`,
          message: `${appt.customerName} ainda não respondeu à confirmação de "${appt.title || 'serviço'}" (${formatDateBr(appt.scheduledAt)} às ${formatTimeBr(appt.scheduledAt)}).`,
          category: 'ALERT'
        });
        summary.markedNoResponse += 1;
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Erro no scheduler de confirmação da agenda');
  } finally {
    schedulerRunning = false;
  }

  return summary;
}

function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    runConfirmationScheduler().catch(() => {});
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  logger.info('Scheduler automático de confirmação da Agenda NEO iniciado (intervalo 60s).');
}

async function updateConfirmationStatus(tenantId, appointmentId, confirmationStatus, noteText = null) {
  const allowed = ['PENDING', 'AWAITING_REPLY', 'CONFIRMED', 'DECLINED', 'NO_RESPONSE'];
  const next = String(confirmationStatus || '').toUpperCase();
  if (!allowed.includes(next)) {
    throw new Error('Status de confirmação inválido.');
  }

  const owned = await prisma.appointment.findFirst({
    where: { id: String(appointmentId), tenantId },
    include: { service: true, professional: true }
  });
  if (!owned) {
    throw new Error('Compromisso não encontrado neste estabelecimento.');
  }

  const data = {
    confirmationStatus: next,
    ...(next === 'CONFIRMED' || next === 'DECLINED' ? { confirmedAt: new Date() } : {}),
    ...(next === 'DECLINED' ? { status: 'CANCELLED' } : {}),
    ...(next === 'CONFIRMED' && owned.status === 'CANCELLED' ? { status: 'CONFIRMED' } : {}),
    ...(noteText !== null ? { confirmationReplyText: String(noteText).slice(0, 220) } : {})
  };

  const updated = await prisma.appointment.update({
    where: { id: owned.id },
    data,
    include: { service: true, professional: true }
  });
  realtimeBus.emitTenantEvent(tenantId, 'appointments_updated', { appointmentId: updated.id });
  return updated;
}

module.exports = {
  DEFAULT_AGENDA_FEATURES,
  AGENDA_PRESETS,
  phoneVariants,
  isAuthorizedAgendaOperator,
  getAgendaFeatures,
  updateTenantAgendaFeatures,
  updateConfirmationStatus,
  checkSlotConflict,
  getAvailableSlots,
  buildAvailabilityPromptContext,
  sendAppointmentConfirmation,
  tryHandleConfirmationReply,
  parseAgendaCommandText,
  tryHandleWhatsAppAgendaCommand,
  createBotBookedAppointment,
  createAgendaBellNotification,
  runConfirmationScheduler,
  startScheduler
};
