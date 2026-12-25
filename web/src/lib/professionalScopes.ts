export type ProfessionalScopeKey = 'inbox' | 'sales' | 'agenda';

export const DEFAULT_PROFESSIONAL_SCOPES: ProfessionalScopeKey[] = [
  'inbox',
  'sales',
  'agenda'
];

export const PROFESSIONAL_SCOPE_OPTIONS: Array<{
  key: ProfessionalScopeKey;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: 'inbox',
    label: 'Conversas (Atendente / Operador)',
    shortLabel: 'Conversas',
    description: 'Aparece no seletor de operador para responder no WhatsApp.'
  },
  {
    key: 'sales',
    label: 'Vendas / Orçamentos',
    shortLabel: 'Orçamentos',
    description: 'Aparece no campo Profissional ao criar ou editar orçamentos.'
  },
  {
    key: 'agenda',
    label: 'Agenda (Agendamentos)',
    shortLabel: 'Agenda',
    description: 'Aparece na Equipe Responsável dos agendamentos e no filtro da agenda.'
  }
];

const VALID_SCOPES = new Set<ProfessionalScopeKey>(['inbox', 'sales', 'agenda']);

/**
 * Normaliza `availableScopes` vindos da API (array ou string JSON).
 * Valores ausentes/nulos preservam retrocompatibilidade (todas as 3 abas ativas).
 * Array vazio `[]` é preservado explicitamente (profissional oculto dos seletores).
 */
export function normalizeProfessionalScopes(raw?: unknown): ProfessionalScopeKey[] {
  if (raw === null || raw === undefined || raw === '') {
    return [...DEFAULT_PROFESSIONAL_SCOPES];
  }
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [...DEFAULT_PROFESSIONAL_SCOPES];
    }
  }
  if (!Array.isArray(list)) {
    return [...DEFAULT_PROFESSIONAL_SCOPES];
  }
  const seen = new Set<ProfessionalScopeKey>();
  const cleaned: ProfessionalScopeKey[] = [];
  for (const item of list) {
    const key = String(item || '').trim().toLowerCase() as ProfessionalScopeKey;
    if (VALID_SCOPES.has(key) && !seen.has(key)) {
      seen.add(key);
      cleaned.push(key);
    }
  }
  return cleaned;
}

export function hasProfessionalScope(
  prof: { availableScopes?: unknown } | null | undefined,
  scope: ProfessionalScopeKey
): boolean {
  if (!prof) return false;
  return normalizeProfessionalScopes(prof.availableScopes).includes(scope);
}
