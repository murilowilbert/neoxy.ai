const crypto = require('crypto');
let QRCode = null;
try {
  QRCode = require('qrcode');
} catch {
  QRCode = null;
}
const prisma = require('../../database/prisma');
const redis = require('../../database/redis');
const evolutionClient = require('./evolutionClient');
const tenantService = require('../tenants/tenantService');
const crmExtensions = require('../business/crmExtensionsService');
const { evolutionApi, logger } = require('../../config');
const realtimeBus = require('../realtime/realtimeBus');

const DEFAULT_SYNC_PREFERENCES = {
  autoReconnect: true,
  ignoreGroups: true,
  rejectCalls: true,
  alwaysOnline: false,
  readReceipts: true,
  typingIndicator: true,
  syncContactsOnConnect: true
};

const QR_TTL_SECONDS = 45;
const QR_TTL_MS = QR_TTL_SECONDS * 1000;

function generatePairingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
    if (i === 3) out += '-';
  }
  return out;
}

function qrCacheKey(tenantId) {
  return `wa:qr:${tenantId}`;
}

class WhatsAppSyncService {
  getSyncSettings(tenant) {
    const raw = tenant?.parsedSettings?.whatsappSync || {};
    return {
      gatewayUrl: String(raw.gatewayUrl || '').trim(),
      gatewayApiKey: String(raw.gatewayApiKey || '').trim(),
      webhookUrl: String(raw.webhookUrl || '').trim(),
      profileName: raw.profileName || null,
      connectedAt: raw.connectedAt || null,
      lastSyncAt: raw.lastSyncAt || null,
      preferences: {
        ...DEFAULT_SYNC_PREFERENCES,
        ...(raw.preferences || {}),
        typingIndicator: true // Indicador "digitando..." sempre ativo como padrão global do NEO
      }
    };
  }

  getOverrideCfg(tenant) {
    const cfg = this.getSyncSettings(tenant);
    if (!cfg.gatewayUrl && !cfg.gatewayApiKey) return null;
    return {
      baseUrl: cfg.gatewayUrl || evolutionApi.baseUrl,
      apiKey: cfg.gatewayApiKey || evolutionApi.apiKey
    };
  }

  resolveWebhookUrl(tenant, requestOrigin = '', sessionWebhookUrl = '') {
    const syncCfg = this.getSyncSettings(tenant);
    if (syncCfg.webhookUrl) return syncCfg.webhookUrl;
    if (process.env.PUBLIC_WEBHOOK_URL) return String(process.env.PUBLIC_WEBHOOK_URL).trim();
    if (requestOrigin) return `${requestOrigin}/api/webhooks/whatsapp`;
    if (sessionWebhookUrl) return sessionWebhookUrl;
    return null;
  }

  isLocalhostUrl(urlStr) {
    if (!urlStr) return false;
    try {
      const hostname = new URL(String(urlStr)).hostname.toLowerCase().replace(/^\[|\]$/g, '');
      return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '0.0.0.0';
    } catch {
      return /(^|\/\/)(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i.test(String(urlStr));
    }
  }

  canRegisterWebhook(webhookUrl, overrideCfg = null) {
    if (!webhookUrl) return false;
    const gatewayUrl = overrideCfg?.baseUrl || evolutionApi.baseUrl;
    if (this.isLocalhostUrl(webhookUrl) && !this.isLocalhostUrl(gatewayUrl)) {
      return false;
    }
    return true;
  }

  async ensureSessionRecord(tenant, customInstanceName = null) {
    const existing = await prisma.tenantWhatsAppSession.findFirst({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'asc' }
    });

    if (existing) {
      if (customInstanceName && customInstanceName !== existing.instanceName) {
        return prisma.tenantWhatsAppSession.update({
          where: { id: existing.id },
          data: { instanceName: customInstanceName }
        });
      }
      return existing;
    }

    const defaultInstance =
      customInstanceName || `neo-${String(tenant.slug || tenant.id.slice(0, 8)).replace(/[^a-z0-9-_]/gi, '')}`;

    return prisma.tenantWhatsAppSession.create({
      data: {
        tenantId: tenant.id,
        instanceName: defaultInstance,
        status: 'DISCONNECTED'
      }
    });
  }

  async renderQrDataUrl(rawCode) {
    if (!QRCode) {
      throw new Error('Pacote "qrcode" não instalado. Execute "npm install" (ou reinicie iniciar_plataforma.bat).');
    }
    return QRCode.toDataURL(String(rawCode), {
      width: 320,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#09090B',
        light: '#FFFFFF'
      }
    });
  }

  /**
   * Chamado pelo webhook quando a Evolution API envia CONNECTION_UPDATE ou QRCODE_UPDATED.
   */
  async handleWebhookConnectionUpdate(tenant, { instanceName, state, phoneNumber, profileName }) {
    const session = await this.ensureSessionRecord(tenant, instanceName);
    const normalized = String(state || '').toLowerCase();
    let nextStatus = session.status;
    if (normalized === 'open' || normalized === 'connected') nextStatus = 'CONNECTED';
    else if (normalized === 'connecting') nextStatus = 'CONNECTING';
    else if (normalized === 'close' || normalized === 'disconnected') nextStatus = 'DISCONNECTED';

    const updateData = { status: nextStatus };
    if (phoneNumber) updateData.phoneNumber = evolutionClient.cleanPhone(phoneNumber);

    await prisma.tenantWhatsAppSession.update({
      where: { id: session.id },
      data: updateData
    });

    if (nextStatus === 'CONNECTED') {
      await redis.del(qrCacheKey(tenant.id));
      const syncSettings = this.getSyncSettings(tenant);
      await tenantService.updateTenantSettings(tenant.slug, {
        whatsappSync: {
          ...syncSettings,
          profileName: profileName || syncSettings.profileName || tenant.name,
          connectedAt: syncSettings.connectedAt || new Date().toISOString(),
          lastSyncAt: new Date().toISOString()
        }
      });
    }

    tenantService.invalidateTenantCache(tenant.slug);
    tenantService.invalidateTenantCache(tenant.id);
    realtimeBus.emitTenantEvent(tenant.id, 'whatsapp_status_updated', { status: nextStatus });
    return nextStatus;
  }

  async handleWebhookQrUpdate(tenant, { qrBase64, qrCode }) {
    if (!qrBase64 && !qrCode) return;
    let base64 = qrBase64 || null;
    if (!base64 && qrCode) {
      base64 = await this.renderQrDataUrl(qrCode);
    }
    if (base64 && !base64.startsWith('data:image')) {
      base64 = `data:image/png;base64,${base64}`;
    }
    await redis.setJson(
      qrCacheKey(tenant.id),
      {
        base64,
        code: qrCode || null,
        pairingCode: null,
        mode: 'evolution',
        expiresAt: Date.now() + QR_TTL_MS
      },
      QR_TTL_SECONDS
    );
  }

  async getHealthMetrics(tenantId) {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [totalContacts, totalSessions, messagesLast24h] = await Promise.all([
      prisma.whatsAppContact.count({ where: { tenantId } }),
      prisma.chatSession.count({ where: { tenantId } }),
      prisma.chatMessage.count({ where: { tenantId, createdAt: { gte: since24h } } })
    ]);
    return { totalContacts, totalSessions, messagesLast24h };
  }

  /**
   * Retorna estado completo de sincronização, QR ativo, preferências e diagnóstico do gateway.
   */
  async getStatus(tenant, requestOrigin = '') {
    const session = await this.ensureSessionRecord(tenant);
    const syncCfg = this.getSyncSettings(tenant);
    const overrideCfg = this.getOverrideCfg(tenant);

    // Consulta estado real na Evolution API (rápido e tolerante a offline)
    const live = await evolutionClient.getConnectionState(session.instanceName, overrideCfg);
    let currentStatus = session.status || 'DISCONNECTED';
    let phoneNumber = session.phoneNumber || null;
    let profileName = syncCfg.profileName || null;

    if (live.reachable) {
      if (live.state === 'open') {
        currentStatus = 'CONNECTED';
        await redis.del(qrCacheKey(tenant.id));
        const info = await evolutionClient.fetchInstanceInfo(session.instanceName, overrideCfg);
        if (info?.phoneNumber) phoneNumber = info.phoneNumber;
        if (info?.profileName) profileName = info.profileName;
        if (session.status !== 'CONNECTED' || (phoneNumber && phoneNumber !== session.phoneNumber)) {
          await prisma.tenantWhatsAppSession.update({
            where: { id: session.id },
            data: { status: 'CONNECTED', phoneNumber }
          });
          tenantService.invalidateTenantCache(tenant.slug);
        }
      } else if (live.state === 'connecting') {
        currentStatus = 'QRCODE';
      } else if (live.state === 'close' || live.state === 'not_found') {
        if (session.status === 'CONNECTED') {
          currentStatus = 'DISCONNECTED';
          await prisma.tenantWhatsAppSession.update({
            where: { id: session.id },
            data: { status: 'DISCONNECTED' }
          });
          tenantService.invalidateTenantCache(tenant.slug);
        }
      }
    }

    // Verifica QR code em cache (expira em 45s)
    let qrPayload = null;
    let pairingPayload = null;
    const cachedQr = await redis.getJson(qrCacheKey(tenant.id));
    if (cachedQr && currentStatus !== 'CONNECTED') {
      const remainingMs = cachedQr.expiresAt - Date.now();
      if (remainingMs > 0) {
        if (cachedQr.base64) {
          qrPayload = {
            base64: cachedQr.base64,
            expiresAt: new Date(cachedQr.expiresAt).toISOString(),
            ttlSeconds: Math.ceil(remainingMs / 1000)
          };
        }
        if (cachedQr.pairingCode) {
          pairingPayload = {
            code: cachedQr.pairingCode,
            phone: cachedQr.pairingPhone || null,
            expiresAt: new Date(cachedQr.expiresAt).toISOString(),
            ttlSeconds: Math.ceil(remainingMs / 1000)
          };
        }
      } else {
        await redis.del(qrCacheKey(tenant.id));
        if (currentStatus === 'QRCODE') {
          currentStatus = 'DISCONNECTED';
          await prisma.tenantWhatsAppSession.update({
            where: { id: session.id },
            data: { status: 'DISCONNECTED' }
          });
        }
      }
    }

    const health = await this.getHealthMetrics(tenant.id);
    const defaultWebhook =
      this.resolveWebhookUrl(tenant, requestOrigin, session.webhookUrl) ||
      '/api/webhooks/whatsapp';

    return {
      status: currentStatus,
      isConnected: currentStatus === 'CONNECTED',
      instanceName: session.instanceName,
      phoneNumber,
      profileName,
      connectedAt: syncCfg.connectedAt,
      lastSyncAt: syncCfg.lastSyncAt || session.updatedAt,
      gateway: {
        mode: live.reachable ? 'evolution' : 'sandbox',
        reachable: live.reachable,
        authError: Boolean(live.authError),
        error: live.error || null,
        latencyMs: live.latencyMs,
        baseUrl: syncCfg.gatewayUrl || evolutionApi.baseUrl,
        hasCustomCredentials: Boolean(syncCfg.gatewayUrl || syncCfg.gatewayApiKey),
        webhookUrl: defaultWebhook
      },
      qr: qrPayload,
      pairingCode: pairingPayload,
      preferences: syncCfg.preferences,
      health: {
        ...health,
        antiBanActive: tenant?.parsedSettings?.botFeatures?.antiBanEnabled !== false
      }
    };
  }

  /**
   * Inicia a sincronização (gera QR Code ou Código de Pareamento de 8 dígitos).
   */
  async startSync(tenant, { mode = 'qr', phoneNumber = '', requestOrigin = '' } = {}) {
    const session = await this.ensureSessionRecord(tenant);
    const syncCfg = this.getSyncSettings(tenant);
    const overrideCfg = this.getOverrideCfg(tenant);
    const webhookUrl = this.resolveWebhookUrl(tenant, requestOrigin, session.webhookUrl);

    const live = await evolutionClient.getConnectionState(session.instanceName, overrideCfg);

    // 1. Caminho Real: Evolution API está online!
    if (live.reachable) {
      if (live.state === 'open') {
        if (this.canRegisterWebhook(webhookUrl, overrideCfg)) {
          await evolutionClient.setWebhook(session.instanceName, webhookUrl, overrideCfg);
        } else if (webhookUrl) {
          logger.info(
            { instanceName: session.instanceName, webhookUrl },
            'Webhook existente na Evolution API remota preservado por segurança (origem local).'
          );
        }
        return this.getStatus(tenant, requestOrigin);
      }

      let createdData = null;
      if (live.state === 'not_found') {
        createdData = await evolutionClient.createInstance(session.instanceName, overrideCfg);
      }

      if (this.canRegisterWebhook(webhookUrl, overrideCfg)) {
        await evolutionClient.setWebhook(session.instanceName, webhookUrl, overrideCfg);
      } else if (webhookUrl) {
        logger.info(
          { instanceName: session.instanceName, webhookUrl },
          'Webhook existente na Evolution API remota preservado por segurança (origem local).'
        );
      }
      await evolutionClient.setInstanceSettings(session.instanceName, syncCfg.preferences, overrideCfg);

      let base64 = createdData?.base64 || createdData?.qrcode?.base64 || null;
      let rawCode = createdData?.code || createdData?.qrcode?.code || null;
      let pairingCode = createdData?.pairingCode || createdData?.qrcode?.pairingCode || null;

      // Caso ainda não tenha QR/código (ou seja pareamento por número ou instância existente), tenta connectInstance com retry curto
      const needsConnectCall = mode === 'pairing' || (!base64 && !rawCode);
      if (needsConnectCall) {
        const maxAttempts = 3;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const connectData = await evolutionClient.connectInstance(
            session.instanceName,
            mode === 'pairing' && phoneNumber ? { number: phoneNumber } : {},
            overrideCfg
          );

          base64 = connectData?.base64 || connectData?.qrcode?.base64 || base64;
          rawCode = connectData?.code || connectData?.qrcode?.code || rawCode;
          pairingCode = connectData?.pairingCode || connectData?.qrcode?.pairingCode || pairingCode;

          if (base64 || rawCode || pairingCode) {
            break;
          }

          // Pode ter chegado via webhook QRCODE_UPDATED durante a tentativa
          const webhookQr = await redis.getJson(qrCacheKey(tenant.id));
          if (webhookQr?.base64 || webhookQr?.code) {
            base64 = webhookQr.base64 || base64;
            rawCode = webhookQr.code || rawCode;
            break;
          }

          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      }

      if (!base64 && rawCode) {
        base64 = await this.renderQrDataUrl(rawCode);
      }
      if (base64 && !base64.startsWith('data:image')) {
        base64 = `data:image/png;base64,${base64}`;
      }

      if (!base64 && !rawCode && !pairingCode) {
        throw new Error(
          'A Evolution API ainda está inicializando o QR Code para esta instância. Aguarde 3 segundos e tente novamente.'
        );
      }

      await redis.setJson(
        qrCacheKey(tenant.id),
        {
          base64,
          code: rawCode,
          pairingCode,
          pairingPhone: mode === 'pairing' ? evolutionClient.cleanPhone(phoneNumber) : null,
          mode: 'evolution',
          expiresAt: Date.now() + QR_TTL_MS
        },
        QR_TTL_SECONDS
      );

      await prisma.tenantWhatsAppSession.update({
        where: { id: session.id },
        data: { status: 'QRCODE', webhookUrl: webhookUrl || session.webhookUrl }
      });
      tenantService.invalidateTenantCache(tenant.slug);
      return this.getStatus(tenant, requestOrigin);
    }

    // Em produção, NÃO gera QR fake de sandbox que o celular não consegue escanear
    if (
      process.env.NODE_ENV === 'production' &&
      String(process.env.ALLOW_WHATSAPP_SANDBOX || '').toLowerCase() !== 'true'
    ) {
      const targetUrl = syncCfg.gatewayUrl || evolutionApi.baseUrl;
      if (live.authError) {
        throw new Error(
          live.error || 'Chave da Evolution API (EVOLUTION_API_KEY) rejeitada (401/403). Verifique as variáveis no Coolify.'
        );
      }
      throw new Error(
        `Não foi possível conectar à Evolution API em "${targetUrl}" (${live.error || 'offline'}). Verifique se o container Evolution API está rodando no Coolify.`
      );
    }

    // 2. Modo Sandbox Local (apenas dev/testes offline): gera QR Code local + pareamento simulado
    const token = crypto.randomBytes(16).toString('hex');
    const qrPayloadString = `neo-whatsapp-sync://pair?instance=${encodeURIComponent(
      session.instanceName
    )}&tenant=${encodeURIComponent(tenant.slug)}&token=${token}&ts=${Date.now()}`;
    const qrBase64 = await this.renderQrDataUrl(qrPayloadString);
    const pairingCode = mode === 'pairing' ? generatePairingCode() : null;

    await redis.setJson(
      qrCacheKey(tenant.id),
      {
        base64: qrBase64,
        code: qrPayloadString,
        pairingCode,
        pairingPhone: mode === 'pairing' ? evolutionClient.cleanPhone(phoneNumber) : null,
        mode: 'sandbox',
        expiresAt: Date.now() + QR_TTL_MS
      },
      QR_TTL_SECONDS
    );

    await prisma.tenantWhatsAppSession.update({
      where: { id: session.id },
      data: { status: 'QRCODE', webhookUrl: webhookUrl || session.webhookUrl }
    });
    tenantService.invalidateTenantCache(tenant.slug);
    realtimeBus.emitTenantEvent(tenant.id, 'whatsapp_status_updated', { status: 'DISCONNECTED' });
    return this.getStatus(tenant, requestOrigin);
  }

  /**
   * Permite testar o fluxo completo de pareamento localmente quando a Evolution API está offline.
   */
  async confirmSandboxConnection(tenant, { phoneNumber = '', profileName = '', requestOrigin = '' } = {}) {
    const session = await this.ensureSessionRecord(tenant);
    const syncCfg = this.getSyncSettings(tenant);
    const cleanPhone =
      evolutionClient.cleanPhone(phoneNumber) ||
      evolutionClient.cleanPhone(tenant?.parsedSettings?.storeInfo?.phone) ||
      '5551999990001';

    await redis.del(qrCacheKey(tenant.id));

    await prisma.tenantWhatsAppSession.update({
      where: { id: session.id },
      data: {
        status: 'CONNECTED',
        phoneNumber: cleanPhone
      }
    });

    await tenantService.updateTenantSettings(tenant.slug, {
      whatsappSync: {
        ...syncCfg,
        profileName: profileName || tenant.name,
        connectedAt: new Date().toISOString(),
        lastSyncAt: new Date().toISOString()
      }
    });

    if (syncCfg.preferences.syncContactsOnConnect) {
      await crmExtensions.syncContactsFromWhatsApp(tenant).catch(() => {});
    }

    const refreshed = await tenantService.getTenantBySlug(tenant.slug);
    realtimeBus.emitTenantEvent(tenant.id, 'whatsapp_status_updated', { status: 'CONNECTED' });
    return this.getStatus(refreshed, requestOrigin);
  }

  /**
   * Desconecta a sessão do WhatsApp preservando conversas, contatos e histórico local.
   */
  async disconnect(tenant, requestOrigin = '') {
    const session = await this.ensureSessionRecord(tenant);
    const overrideCfg = this.getOverrideCfg(tenant);

    await evolutionClient.logoutInstance(session.instanceName, overrideCfg);
    await redis.del(qrCacheKey(tenant.id));

    await prisma.tenantWhatsAppSession.update({
      where: { id: session.id },
      data: { status: 'DISCONNECTED' }
    });
    tenantService.invalidateTenantCache(tenant.slug);
    realtimeBus.emitTenantEvent(tenant.id, 'whatsapp_status_updated', { status: 'DISCONNECTED' });
    return this.getStatus(tenant, requestOrigin);
  }

  /**
   * Redefine a sincronização completamente (limpa credenciais da instância e gera um novo QR Code limpo).
   */
  async resetSync(tenant, requestOrigin = '') {
    const session = await this.ensureSessionRecord(tenant);
    const overrideCfg = this.getOverrideCfg(tenant);

    await evolutionClient.logoutInstance(session.instanceName, overrideCfg);
    await evolutionClient.deleteInstance(session.instanceName, overrideCfg);
    await redis.del(qrCacheKey(tenant.id));

    await prisma.tenantWhatsAppSession.update({
      where: { id: session.id },
      data: { status: 'DISCONNECTED', phoneNumber: null }
    });

    const syncCfg = this.getSyncSettings(tenant);
    await tenantService.updateTenantSettings(tenant.slug, {
      whatsappSync: {
        ...syncCfg,
        connectedAt: null,
        lastSyncAt: new Date().toISOString()
      }
    });

    const refreshed = await tenantService.getTenantBySlug(tenant.slug);
    return this.startSync(refreshed, { mode: 'qr', requestOrigin });
  }

  /**
   * Atualiza preferências de comportamento da sincronização e credenciais opcionais do gateway Evolution.
   */
  async updateConfig(tenant, payload = {}, requestOrigin = '') {
    const syncCfg = this.getSyncSettings(tenant);
    const nextPrefs = {
      ...syncCfg.preferences,
      ...(payload.preferences || {})
    };

    const nextSyncSettings = {
      ...syncCfg,
      gatewayUrl: payload.gatewayUrl !== undefined ? String(payload.gatewayUrl || '').trim() : syncCfg.gatewayUrl,
      gatewayApiKey:
        payload.gatewayApiKey !== undefined ? String(payload.gatewayApiKey || '').trim() : syncCfg.gatewayApiKey,
      webhookUrl: payload.webhookUrl !== undefined ? String(payload.webhookUrl || '').trim() : syncCfg.webhookUrl,
      preferences: nextPrefs,
      lastSyncAt: new Date().toISOString()
    };

    if (payload.instanceName) {
      const cleanName = String(payload.instanceName).trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (cleanName.length >= 3) {
        await this.ensureSessionRecord(tenant, cleanName);
      }
    }

    await tenantService.updateTenantSettings(tenant.slug, {
      whatsappSync: nextSyncSettings
    });

    const refreshed = await tenantService.getTenantBySlug(tenant.slug);
    const session = await this.ensureSessionRecord(refreshed);
    const overrideCfg = this.getOverrideCfg(refreshed);
    await evolutionClient.setInstanceSettings(session.instanceName, nextPrefs, overrideCfg);

    return this.getStatus(refreshed, requestOrigin);
  }

  /**
   * Envia mensagem de teste de entrega para confirmar comunicação ponta a ponta.
   */
  async sendTestMessage(tenant, { phone, text }) {
    const session = await this.ensureSessionRecord(tenant);
    if (session.status !== 'CONNECTED') {
      throw new Error('WhatsApp não está sincronizado. Escaneie o QR Code antes de enviar um teste.');
    }

    const cleanPhone = evolutionClient.cleanPhone(phone);
    if (!cleanPhone || cleanPhone.length < 10) {
      throw new Error('Informe um número de WhatsApp válido com DDD (ex: 5551999999999).');
    }

    const messageText =
      String(text || '').trim() ||
      `✅ Teste de sincronização NEO (${tenant.name}): seu WhatsApp está conectado e pronto para atender clientes!`;

    const overrideCfg = this.getOverrideCfg(tenant);
    const live = await evolutionClient.getConnectionState(session.instanceName, overrideCfg);

    if (live.reachable && live.state === 'open') {
      const res = await evolutionClient.sendTextMessage(
        session.instanceName,
        cleanPhone,
        messageText,
        null,
        overrideCfg
      );
      return {
        delivered: Boolean(res),
        mode: 'evolution',
        phone: cleanPhone,
        text: messageText,
        sentAt: new Date().toISOString()
      };
    }

    logger.info({ tenantId: tenant.id, phone: cleanPhone }, 'Mensagem de teste registrada em modo sandbox local');
    return {
      delivered: true,
      mode: 'sandbox',
      phone: cleanPhone,
      text: messageText,
      sentAt: new Date().toISOString()
    };
  }

  /**
   * Reconcilia sessões WhatsApp na inicialização do servidor (após redeploy),
   * mantendo chips conectados e re-aplicando webhooks sem desconectar ninguém.
   */
  async reconcileSessionsOnBoot() {
    try {
      const sessions = await prisma.tenantWhatsAppSession.findMany({
        include: { tenant: true }
      });
      if (!sessions.length) return { checked: 0, connected: 0 };

      let connected = 0;
      for (const s of sessions) {
        if (!s.tenant || !s.tenant.active) continue;
        const parsedTenant = tenantService.parseTenantSettings(s.tenant);
        const overrideCfg = this.getOverrideCfg(parsedTenant);
        const live = await evolutionClient.getConnectionState(s.instanceName, overrideCfg);
        if (!live.reachable) continue;

        if (live.state === 'open') {
          connected += 1;
          const info = await evolutionClient.fetchInstanceInfo(s.instanceName, overrideCfg);
          const nextPhone = info?.phoneNumber || s.phoneNumber || null;
          if (s.status !== 'CONNECTED' || (nextPhone && nextPhone !== s.phoneNumber)) {
            await prisma.tenantWhatsAppSession.update({
              where: { id: s.id },
              data: { status: 'CONNECTED', phoneNumber: nextPhone }
            });
          }
          const syncCfg = this.getSyncSettings(parsedTenant);
          const webhookUrl = this.resolveWebhookUrl(parsedTenant, '', s.webhookUrl);
          if (this.canRegisterWebhook(webhookUrl, overrideCfg)) {
            await evolutionClient.setWebhook(s.instanceName, webhookUrl, overrideCfg);
          } else if (webhookUrl) {
            logger.info(
              { instanceName: s.instanceName, webhookUrl },
              'Webhook existente na Evolution API remota preservado por segurança no boot (origem local).'
            );
          }
          await evolutionClient.setInstanceSettings(s.instanceName, syncCfg.preferences, overrideCfg);
          tenantService.invalidateTenantCache(parsedTenant.slug);
        } else if (s.status === 'CONNECTED' && (live.state === 'close' || live.state === 'not_found')) {
          await prisma.tenantWhatsAppSession.update({
            where: { id: s.id },
            data: { status: 'DISCONNECTED' }
          });
          tenantService.invalidateTenantCache(parsedTenant.slug);
        }
      }

      logger.info({ checked: sessions.length, connected }, 'Reconciliação de sessões WhatsApp pós-boot concluída.');
      return { checked: sessions.length, connected };
    } catch (err) {
      logger.warn({ err: err?.message || err }, 'Falha silenciosa na reconciliação de sessões WhatsApp no boot.');
      return { checked: 0, connected: 0 };
    }
  }
}

module.exports = new WhatsAppSyncService();
