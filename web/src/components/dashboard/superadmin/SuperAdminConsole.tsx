import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
  XCircle
} from 'lucide-react';
import { apiFetch, getAdminToken, setAdminToken } from '../../../lib/api';
import { CustomSelect } from '../../CustomSelect';
import { AdminAiBehaviorTab } from './AdminAiBehaviorTab';
import { AdminModulesTab } from './AdminModulesTab';
import { AdminFieldsTab } from './AdminFieldsTab';
import { AdminAgendaTab } from './AdminAgendaTab';

interface SuperAdminConsoleProps {
  tenants: any[];
  defaultTenantSlug?: string;
  onNotify: (msg: string) => void;
  onRefreshSession: () => Promise<void> | void;
}

type AdminTabKey = 'tools' | 'behavior' | 'modules' | 'fields' | 'agenda';

interface ToolDetail {
  key: string;
  label: string;
  description: string;
  kind: 'action' | 'query' | 'locked';
  allowedModes: string[];
  storedMode: string;
  effectiveMode: string;
  blockedByModule: boolean;
  blockedReason: string | null;
  requiredModule: string | null;
  lockedOn: boolean;
}

interface PresetInfo {
  key: string;
  label: string;
  description: string;
  policies: Record<string, string>;
}

const MODE_LABELS: Record<string, string> = {
  OFF: 'Desligada',
  APPROVAL: 'Com aprovação',
  DIRECT: 'Direta',
  ON: 'Ligada'
};

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({
  tenants,
  defaultTenantSlug,
  onNotify,
  onRefreshSession
}) => {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminUser, setAdminUser] = useState<{ id: string; email: string; name: string } | null>(null);
  const [loginEmail, setLoginEmail] = useState('admin@neoxy.ai');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [selectedSlug, setSelectedSlug] = useState<string>(
    defaultTenantSlug || tenants[0]?.slug || ''
  );
  const [activeTab, setActiveTab] = useState<AdminTabKey>('tools');

  const [loadingTools, setLoadingTools] = useState(false);
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState<Record<string, ToolDetail>>({});
  const [presets, setPresets] = useState<Record<string, PresetInfo>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [busyApprovalId, setBusyApprovalId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSlug && tenants[0]?.slug) {
      setSelectedSlug(tenants[0].slug);
    }
  }, [tenants, selectedSlug]);

  const checkAdminSession = useCallback(async () => {
    setCheckingAuth(true);
    if (!getAdminToken()) {
      setAdminUser(null);
      setCheckingAuth(false);
      return;
    }
    try {
      const res = await apiFetch('/api/admin/auth/session');
      setAdminUser(res.admin || null);
    } catch {
      setAdminToken(null);
      setAdminUser(null);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void checkAdminSession();
  }, [checkAdminSession]);

  const loadTenantTools = useCallback(async () => {
    if (!adminUser || !selectedSlug) return;
    setLoadingTools(true);
    try {
      const [toolsRes, approvalsRes] = await Promise.all([
        apiFetch(`/api/admin/tenants/${selectedSlug}/ai-tools`),
        apiFetch(`/api/tenants/${selectedSlug}/ai-approvals?status=PENDING`).catch(() => ({ approvals: [] }))
      ]);
      setDetails(toolsRes.details || {});
      setPresets(toolsRes.presets || {});
      setAuditLogs(toolsRes.auditRecent || []);
      setApprovals(approvalsRes.approvals || []);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao carregar ferramentas da IA.');
    } finally {
      setLoadingTools(false);
    }
  }, [adminUser, selectedSlug, onNotify]);

  useEffect(() => {
    if (adminUser && selectedSlug && activeTab === 'tools') {
      void loadTenantTools();
    }
  }, [adminUser, selectedSlug, activeTab, loadTenantTools]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await apiFetch('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword })
      });
      if (res.token) {
        setAdminToken(res.token);
        setAdminUser(res.admin);
        setLoginPassword('');
        onNotify('Sessão exclusiva de administrador autenticada.');
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Credenciais administrativas inválidas.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleApplyPreset(presetKey: string) {
    if (!selectedSlug) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${selectedSlug}/ai-tools`, {
        method: 'PATCH',
        body: JSON.stringify({ preset: presetKey })
      });
      setDetails(res.details || {});
      onNotify(`Modelo "${presets[presetKey]?.label || presetKey}" aplicado apenas a esta empresa.`);
      await Promise.all([loadTenantTools(), onRefreshSession()]);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao aplicar modelo.');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangeToolMode(toolKey: string, mode: string) {
    if (!selectedSlug) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${selectedSlug}/ai-tools`, {
        method: 'PATCH',
        body: JSON.stringify({ policies: { [toolKey]: mode } })
      });
      setDetails(res.details || {});
      onNotify(`Regra atualizada para "${MODE_LABELS[mode] || mode}".`);
      await Promise.all([loadTenantTools(), onRefreshSession()]);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao atualizar regra.');
    } finally {
      setSaving(false);
    }
  }

  async function handleApprovalDecision(actionId: string, decision: 'approve' | 'reject') {
    if (!selectedSlug) return;
    setBusyApprovalId(actionId);
    try {
      await apiFetch(`/api/tenants/${selectedSlug}/ai-approvals/${actionId}/${decision}`, {
        method: 'POST',
        body: JSON.stringify(decision === 'reject' ? { reason: 'Recusado no painel admin' } : {})
      });
      onNotify(decision === 'approve' ? 'Pedido aprovado e executado.' : 'Pedido recusado.');
      await loadTenantTools();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao processar aprovação.');
      await loadTenantTools();
    } finally {
      setBusyApprovalId(null);
    }
  }

  if (checkingAuth) {
    return (
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-10 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Verificando credencial exclusiva de administrador...</span>
      </div>
    );
  }

  // Gate exclusivo do administrador autenticado no servidor
  if (!adminUser) {
    return (
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-6 max-w-md mx-auto">
        <div className="flex items-center gap-3 mb-4">
          <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--nx-text)]">Acesso Exclusivo do Administrador</h2>
            <p className="text-[11px] text-[var(--nx-muted)]">
              Autenticação separada validada diretamente no servidor.
            </p>
          </div>
        </div>

        <form onSubmit={handleAdminLogin} className="space-y-3">
          {loginError && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl border border-rose-300/70 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-500/10 text-[11.5px] text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[var(--nx-text)]">E-mail do Admin</label>
            <input
              type="email"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-text)]"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[var(--nx-text)]">Senha Administrativa</label>
            <input
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Digite a senha do servidor"
              className="w-full h-10 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-text)]"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loggingIn}
            data-testid="superadmin-unlock-btn"
            className="w-full h-10 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center justify-center gap-2 hover:brightness-95 transition-all disabled:opacity-60"
          >
            {loggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
            <span>Entrar no Painel Admin</span>
          </button>
        </form>
      </div>
    );
  }

  const selectedTenant = tenants.find((t) => t.slug === selectedSlug) || null;
  const tenantOptions = tenants.map((t) => ({ value: t.slug, label: `${t.name} (${t.slug})` }));
  const detailList = Object.values(details);
  const actionTools = detailList.filter((d) => d.kind === 'action');
  const queryTools = detailList.filter((d) => d.kind === 'query');
  const lockedTools = detailList.filter((d) => d.kind === 'locked');

  const tabs: Array<{ key: AdminTabKey; label: string; icon: any }> = [
    { key: 'tools', label: 'Ferramentas da IA', icon: Wrench },
    { key: 'behavior', label: 'Comportamento da IA', icon: Bot },
    { key: 'modules', label: 'Módulos', icon: Layers },
    { key: 'fields', label: 'Campos', icon: SlidersHorizontal },
    { key: 'agenda', label: 'Agenda', icon: Calendar }
  ];

  return (
    <div className="space-y-4">
      {/* Cabeçalho com Seletor de Empresa */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--nx-text)] tracking-tight">
              Governança por Empresa
            </h2>
            <p className="text-[11px] text-[var(--nx-muted)] truncate">
              Sessão admin: <strong className="text-[var(--nx-text)]">{adminUser.email}</strong> · Alterar uma empresa nunca afeta outra.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex-1 sm:w-64">
            <CustomSelect
              variant="compact"
              value={selectedSlug}
              onChange={setSelectedSlug}
              options={tenantOptions}
              placeholder="Escolher empresa"
              testId="admin-tenant-selector"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setAdminToken(null);
              setAdminUser(null);
            }}
            title="Encerrar sessão admin"
            className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Bloquear</span>
          </button>
        </div>
      </div>

      {/* Navegação das 5 Abas */}
      <div className="flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              data-testid={`admin-tab-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                  : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border)] hover:text-[var(--nx-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ABA 1: FERRAMENTAS DA IA */}
      {activeTab === 'tools' && (
        <div className="space-y-4">
          {/* Modelos Prontos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Object.values(presets).map((preset) => (
              <div
                key={preset.key}
                className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--nx-text)]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-[#D4FF00]" />
                    <span>{preset.label}</span>
                  </div>
                  <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed">
                    {preset.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving || loadingTools}
                  onClick={() => handleApplyPreset(preset.key)}
                  data-testid={`admin-preset-${preset.key}`}
                  className="self-start h-8 px-3.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-[11.5px] font-semibold text-[var(--nx-text)] transition-colors disabled:opacity-50"
                >
                  Aplicar modelo
                </button>
              </div>
            ))}
          </div>

          {/* Matriz de Permissões */}
          <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[var(--nx-text)]">
                Regras das Ferramentas da IA
              </div>
              {saving && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--nx-muted)]">
                  <Loader2 className="w-3 h-3 animate-spin" /> Salvando...
                </span>
              )}
            </div>

            {loadingTools ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando regras da empresa...</span>
              </div>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {[...actionTools, ...queryTools, ...lockedTools].map((tool) => (
                  <div
                    key={tool.key}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[var(--nx-text)]">{tool.label}</span>
                        {tool.lockedOn && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35">
                            <Lock className="w-2.5 h-2.5" /> Sempre ligada
                          </span>
                        )}
                        {tool.blockedByModule && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35">
                            {tool.blockedReason}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--nx-muted)] mt-0.5">{tool.description}</p>
                    </div>

                    <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] shrink-0">
                      {tool.allowedModes.map((mode) => {
                        const isActive = tool.effectiveMode === mode && !tool.blockedByModule;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={tool.lockedOn || tool.blockedByModule || saving}
                            onClick={() => handleChangeToolMode(tool.key, mode)}
                            data-testid={`tool-${tool.key}-${mode}`}
                            className={`h-7 px-3 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              isActive
                                ? mode === 'OFF'
                                  ? 'bg-rose-600 text-white'
                                  : mode === 'APPROVAL'
                                  ? 'bg-amber-500 text-[#0A0A0B]'
                                  : 'bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B]'
                                : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                            } disabled:opacity-60`}
                          >
                            {MODE_LABELS[mode] || mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Aprovações Pendentes + Trilha de Auditoria */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--nx-text)] inline-flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  Pedidos aguardando aprovação ({approvals.length})
                </span>
              </div>
              {approvals.length === 0 ? (
                <div className="p-6 text-center text-[11.5px] text-[var(--nx-muted)]">
                  Nenhum pedido pendente para esta empresa.
                </div>
              ) : (
                <div className="divide-y divide-[var(--nx-border)] max-h-72 overflow-y-auto">
                  {approvals.map((ap) => (
                    <div key={ap.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--nx-text)] truncate">{ap.actionTitle}</div>
                        <div className="text-[11px] text-[var(--nx-muted)] truncate">
                          {ap.customerName || ap.customerPhone} · {new Date(ap.createdAt).toLocaleString('pt-BR')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyApprovalId === ap.id}
                          onClick={() => handleApprovalDecision(ap.id, 'approve')}
                          className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Aprovar
                        </button>
                        <button
                          type="button"
                          disabled={busyApprovalId === ap.id}
                          onClick={() => handleApprovalDecision(ap.id, 'reject')}
                          className="h-7 px-2.5 rounded-lg border border-[var(--nx-border)] text-rose-600 text-[10.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <XCircle className="w-3 h-3" /> Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--nx-text)] inline-flex items-center gap-2">
                  <ClipboardList className="w-3.5 h-3.5" />
                  Registro de alterações e ações da IA
                </span>
              </div>
              {auditLogs.length === 0 ? (
                <div className="p-6 text-center text-[11.5px] text-[var(--nx-muted)]">
                  Nenhum evento registrado ainda para esta empresa.
                </div>
              ) : (
                <div className="divide-y divide-[var(--nx-border)] max-h-72 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="px-4 py-2.5 text-[11px] flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                          <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span className="truncate">{log.action}</span>
                        </div>
                        <div className="text-[var(--nx-muted)] truncate">
                          {log.actorEmail || log.actorType} · {log.entityId || log.entityType}
                        </div>
                      </div>
                      <span className="text-[10px] text-[var(--nx-subtle)] tabular-data shrink-0">
                        {new Date(log.createdAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: COMPORTAMENTO DA IA */}
      {activeTab === 'behavior' && (
        <AdminAiBehaviorTab
          tenantSlug={selectedSlug}
          tenantName={selectedTenant?.name}
          onNotify={onNotify}
          onRefreshSession={onRefreshSession}
        />
      )}

      {/* ABA 3: MÓDULOS & CAPACIDADES WHATSAPP */}
      {activeTab === 'modules' && (
        <AdminModulesTab
          tenantSlug={selectedSlug}
          tenantName={selectedTenant?.name}
          onNotify={onNotify}
          onUpdated={async () => {
            await Promise.all([loadTenantTools(), onRefreshSession()]);
          }}
        />
      )}

      {/* ABA 4: CAMPOS DO FORMULÁRIO DE ORÇAMENTO / VENDAS */}
      {activeTab === 'fields' && (
        <AdminFieldsTab
          tenantSlug={selectedSlug}
          tenantName={selectedTenant?.name}
          onNotify={onNotify}
          onRefreshSession={onRefreshSession}
        />
      )}

      {/* ABA 5: AGENDA, HORÁRIOS, SERVIÇOS & PROFISSIONAIS */}
      {activeTab === 'agenda' && (
        <AdminAgendaTab
          tenantSlug={selectedSlug}
          tenantName={selectedTenant?.name}
          onNotify={onNotify}
          onRefreshSession={onRefreshSession}
        />
      )}
    </div>
  );
};
