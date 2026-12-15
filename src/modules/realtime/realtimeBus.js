const { EventEmitter } = require('events');

class RealtimeBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(500);
  }

  emitTenantEvent(tenantId, type, payload = {}) {
    if (!tenantId || !type) return;
    this.emit(`tenant:${tenantId}`, {
      type: String(type),
      tenantId: String(tenantId),
      timestamp: Date.now(),
      ...payload
    });
  }

  subscribeTenantEvents(tenantId, listener) {
    if (!tenantId || typeof listener !== 'function') return () => {};
    const channel = `tenant:${tenantId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }
}

module.exports = new RealtimeBus();
