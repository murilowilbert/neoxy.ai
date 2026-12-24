export type QuoteStatusKey = 'IN_PROGRESS' | 'FINALIZED' | 'DRAFT';

export type PaymentMethodKey =
  | 'TO_DEFINE'
  | 'CASH'
  | 'PIX'
  | 'CREDIT_CARD'
  | 'DEBIT_CARD'
  | 'BOLETO'
  | (string & {});

export type SalesFieldWidth = 'full' | 'two_thirds' | 'half' | 'third';

export type SalesWizardStepKey = 'client' | 'service' | 'payment' | 'attachments';

export interface EquipmentItem {
  id: string;
  tenantId?: string;
  name: string;
  category?: string | null;
  identifier?: string | null;
  notes?: string | null;
  active: boolean;
  createdAt?: string;
}

export interface SalesAttachment {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  mediaType: 'image' | 'document';
  sizeBytes?: number;
  caption: string;
}

export interface SalesSelectedService {
  id?: string | null;
  name: string;
  price?: number | null;
}

export interface SalesSelectedEquipment {
  id?: string | null;
  name: string;
}

export interface SalesFieldConfig {
  enabled: boolean;
  required: boolean;
  label: string;
  order?: number;
  width?: SalesFieldWidth;
  options?: string[];
  aiQuestion?: string;
}

export interface SalesCustomField {
  id: string;
  label: string;
  tab: 'client' | 'service' | 'payment';
  type: 'text' | 'number' | 'textarea' | 'select' | 'checkbox';
  enabled?: boolean;
  order?: number;
  width?: SalesFieldWidth;
  placeholder?: string;
  options?: string[];
  required?: boolean;
  showInPdf?: boolean;
  aiQuestion?: string;
}

export interface SalesQuoteConfig {
  includePhotoAttachmentsInPdf: boolean;
  fields: {
    customerName: SalesFieldConfig;
    quoteDate: SalesFieldConfig;
    customerPhone: SalesFieldConfig;
    cpfCnpj: SalesFieldConfig;
    address: SalesFieldConfig;
    email: SalesFieldConfig;
    servicesChecklist: SalesFieldConfig;
    linearMeters: SalesFieldConfig;
    cubicMeters: SalesFieldConfig;
    equipment: SalesFieldConfig;
    notes: SalesFieldConfig;
    totalAmount: SalesFieldConfig;
    paymentMethod: SalesFieldConfig;
    pixQrCode: SalesFieldConfig;
    professional: SalesFieldConfig;
    clientSignature: SalesFieldConfig;
    referralSource: SalesFieldConfig;
    attachments: SalesFieldConfig;
  };
  customFields: SalesCustomField[];
}

export interface SalesQuoteItem {
  id: string;
  tenantId?: string;
  codeNumber: number;
  code: string;
  status: QuoteStatusKey;
  quoteDate: string;
  clientId?: string | null;
  customerName: string;
  customerDocument?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  addressCep?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressStreet?: string | null;
  addressNumber?: string | null;
  addressDistrict?: string | null;
  selectedServices: SalesSelectedService[];
  linearMeters?: number | null;
  cubicMeters?: number | null;
  selectedEquipment: SalesSelectedEquipment[];
  notes?: string | null;
  totalAmount?: number | null;
  paymentMethod: PaymentMethodKey;
  professionalId?: string | null;
  professionalName?: string | null;
  signatureUrl?: string | null;
  referralSource?: string | null;
  attachments: SalesAttachment[];
  customFieldsData: Record<string, any>;
  billingDocumentId?: string | null;
  sentWhatsAppAt?: string | null;
  sentEmailAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export const DEFAULT_PAYMENT_METHOD_OPTIONS: string[] = [
  'A definir',
  'Dinheiro',
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Boleto'
];

export const DEFAULT_REFERRAL_SOURCE_OPTIONS: string[] = [
  'Facebook',
  'Instagram',
  'Google',
  'Cartão/Panfleto',
  'Indicação'
];

export const DEFAULT_SALES_QUOTE_CONFIG: SalesQuoteConfig = {
  includePhotoAttachmentsInPdf: true,
  fields: {
    customerName: { enabled: true, required: true, label: 'Nome do cliente / empresa', order: 1, width: 'two_thirds' },
    quoteDate: { enabled: true, required: false, label: 'Data', order: 2, width: 'third' },
    customerPhone: { enabled: true, required: false, label: 'Telefone WhatsApp', order: 3, width: 'third' },
    cpfCnpj: { enabled: true, required: false, label: 'CPF/CNPJ', order: 10, width: 'third' },
    email: { enabled: true, required: false, label: 'E-mail', order: 20, width: 'third' },
    address: { enabled: true, required: false, label: 'Endereço completo', order: 30, width: 'full' },
    servicesChecklist: { enabled: true, required: false, label: 'Serviços', order: 10, width: 'full' },
    linearMeters: { enabled: true, required: false, label: 'Total de metros lineares', order: 20, width: 'half' },
    cubicMeters: { enabled: true, required: false, label: 'Total de metros cúbicos', order: 30, width: 'half' },
    equipment: { enabled: true, required: false, label: 'Equipamentos utilizados', order: 40, width: 'full' },
    notes: { enabled: true, required: false, label: 'Observações', order: 50, width: 'full' },
    totalAmount: { enabled: true, required: true, label: 'Valor Total (R$)', order: 1, width: 'half' },
    professional: { enabled: true, required: false, label: 'Profissional', order: 10, width: 'half' },
    paymentMethod: {
      enabled: true,
      required: false,
      label: 'Forma de pagamento',
      order: 20,
      width: 'full',
      options: [...DEFAULT_PAYMENT_METHOD_OPTIONS]
    },
    pixQrCode: { enabled: true, required: false, label: 'QR Code & Chave PIX', order: 30, width: 'full' },
    clientSignature: { enabled: true, required: false, label: 'Assinatura do contratante', order: 40, width: 'full' },
    referralSource: {
      enabled: true,
      required: false,
      label: 'Como você nos encontrou?',
      order: 50,
      width: 'full',
      options: [...DEFAULT_REFERRAL_SOURCE_OPTIONS]
    },
    attachments: { enabled: true, required: false, label: 'Anexos', order: 10, width: 'full' }
  },
  customFields: []
};

export type StandardSalesFieldKey = keyof SalesQuoteConfig['fields'];

export const STANDARD_FIELD_STEP_MAP: Record<StandardSalesFieldKey, SalesWizardStepKey> = {
  customerName: 'client',
  quoteDate: 'client',
  customerPhone: 'client',
  cpfCnpj: 'client',
  email: 'client',
  address: 'client',
  servicesChecklist: 'service',
  linearMeters: 'service',
  cubicMeters: 'service',
  equipment: 'service',
  notes: 'service',
  totalAmount: 'payment',
  professional: 'payment',
  paymentMethod: 'payment',
  pixQrCode: 'payment',
  clientSignature: 'payment',
  referralSource: 'payment',
  attachments: 'attachments'
};

export function widthToSpanNumber(width?: SalesFieldWidth): number {
  if (width === 'third') return 4;
  if (width === 'half') return 6;
  if (width === 'two_thirds') return 8;
  return 12;
}

const COL_SPAN_CLASS_MAP: Record<number, string> = {
  4: 'sm:col-span-4',
  5: 'sm:col-span-5',
  6: 'sm:col-span-6',
  7: 'sm:col-span-7',
  8: 'sm:col-span-8',
  12: 'sm:col-span-12'
};

export function spanNumberToColClass(span: number): string {
  return COL_SPAN_CLASS_MAP[span] || 'sm:col-span-12';
}

export function widthToColSpanClass(width?: SalesFieldWidth): string {
  return spanNumberToColClass(widthToSpanNumber(width));
}

/**
 * Balanceia automaticamente linhas incompletas na grade de 12 colunas para eliminar
 * espaços vazios à direita (ex: 1 item de 6 cols vira 12; 4+4 vira 6+6; 6+4 vira 7+5).
 */
export function computeBalancedColClasses<T extends { width?: SalesFieldWidth }>(items: T[]): string[] {
  const spans = items.map((it) => widthToSpanNumber(it.width));
  const result = [...spans];
  let idx = 0;

  while (idx < spans.length) {
    const rowIndices: number[] = [];
    let sum = 0;
    while (idx < spans.length && sum + spans[idx] <= 12) {
      rowIndices.push(idx);
      sum += spans[idx];
      idx += 1;
    }
    if (rowIndices.length === 0) {
      rowIndices.push(idx);
      sum = spans[idx];
      idx += 1;
    }
    if (sum < 12) {
      if (rowIndices.length === 1) {
        result[rowIndices[0]] = 12;
      } else if (rowIndices.length === 2) {
        const s0 = spans[rowIndices[0]];
        const s1 = spans[rowIndices[1]];
        if (s0 === s1) {
          result[rowIndices[0]] = 6;
          result[rowIndices[1]] = 6;
        } else if (s0 > s1) {
          result[rowIndices[0]] = 7;
          result[rowIndices[1]] = 5;
        } else {
          result[rowIndices[0]] = 5;
          result[rowIndices[1]] = 7;
        }
      }
    }
  }

  return result.map(spanNumberToColClass);
}

export const CANONICAL_PAYMENT_KEY_TO_LABEL: Record<string, string> = {
  TO_DEFINE: 'A definir',
  CASH: 'Dinheiro',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de Crédito',
  DEBIT_CARD: 'Cartão de Débito',
  BOLETO: 'Boleto'
};

function stripAccentsLower(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const CANONICAL_PAYMENT_MATCHERS: Array<{ key: PaymentMethodKey; tokens: string[] }> = [
  { key: 'TO_DEFINE', tokens: ['to_define', 'a definir', 'definir'] },
  { key: 'CASH', tokens: ['cash', 'dinheiro', 'especie'] },
  { key: 'PIX', tokens: ['pix'] },
  { key: 'CREDIT_CARD', tokens: ['credit_card', 'cartao de credito', 'credito'] },
  { key: 'DEBIT_CARD', tokens: ['debit_card', 'cartao de debito', 'debito'] },
  { key: 'BOLETO', tokens: ['boleto', 'boleto bancario'] }
];

export function resolveCanonicalPaymentKey(raw?: string | null): string | null {
  const s = stripAccentsLower(String(raw || ''));
  if (!s) return null;
  for (const m of CANONICAL_PAYMENT_MATCHERS) {
    if (m.tokens.includes(s)) return m.key;
  }
  return null;
}

export function normalizePaymentMethodValue(raw?: string | null): PaymentMethodKey {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'TO_DEFINE';
  const canonical = resolveCanonicalPaymentKey(trimmed);
  return canonical || trimmed;
}

export function normalizeSalesQuoteConfigClient(raw?: Partial<SalesQuoteConfig> | null): SalesQuoteConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawFields = (src.fields && typeof src.fields === 'object' ? src.fields : {}) as Partial<
    SalesQuoteConfig['fields']
  >;

  const coreLocked = new Set<StandardSalesFieldKey>(['customerName', 'totalAmount']);
  const fields = {} as SalesQuoteConfig['fields'];
  (Object.keys(DEFAULT_SALES_QUOTE_CONFIG.fields) as StandardSalesFieldKey[]).forEach((key) => {
    const def = DEFAULT_SALES_QUOTE_CONFIG.fields[key];
    const inc = rawFields[key] as Partial<SalesFieldConfig> | undefined;
    const validWidth: SalesFieldWidth =
      inc?.width === 'full' || inc?.width === 'two_thirds' || inc?.width === 'half' || inc?.width === 'third'
        ? inc.width
        : def.width || 'full';

    const cleanOptions =
      Array.isArray(inc?.options) && inc.options.length > 0
        ? inc.options.map((o) => String(o || '').trim()).filter(Boolean)
        : def.options
        ? [...def.options]
        : undefined;

    const locked = coreLocked.has(key);
    fields[key] = {
      enabled: locked ? true : inc?.enabled === undefined ? def.enabled : Boolean(inc.enabled),
      required: locked ? true : inc?.required === undefined ? def.required : Boolean(inc.required),
      label: String(inc?.label || def.label).trim() || def.label,
      order:
        typeof inc?.order === 'number' && Number.isFinite(inc.order) ? Math.round(inc.order) : def.order,
      width: validWidth,
      ...(cleanOptions ? { options: cleanOptions } : {}),
      aiQuestion: typeof inc?.aiQuestion === 'string' ? inc.aiQuestion : ''
    };
  });

  const customFields: SalesCustomField[] = Array.isArray(src.customFields)
    ? src.customFields
        .filter((f) => f && typeof f === 'object' && String(f.label || '').trim())
        .map((f, idx) => {
          const type: SalesCustomField['type'] =
            f.type === 'number' || f.type === 'textarea' || f.type === 'select' || f.type === 'checkbox'
              ? f.type
              : 'text';
          const defaultWidth: SalesFieldWidth =
            type === 'textarea' || type === 'checkbox' ? 'full' : 'half';
          const width: SalesFieldWidth =
            f.width === 'full' || f.width === 'two_thirds' || f.width === 'half' || f.width === 'third'
              ? f.width
              : defaultWidth;
          return {
            id: String(f.id || `cf_${idx + 1}`),
            label: String(f.label).trim(),
            tab: f.tab === 'client' || f.tab === 'payment' ? f.tab : 'service',
            type,
            enabled: f.enabled !== false,
            order: typeof f.order === 'number' && Number.isFinite(f.order) ? Math.round(f.order) : (idx + 1) * 10,
            width,
            placeholder: typeof f.placeholder === 'string' ? f.placeholder : '',
            options: Array.isArray(f.options)
              ? f.options.map((o) => String(o || '').trim()).filter(Boolean)
              : [],
            required: Boolean(f.required),
            showInPdf: f.showInPdf !== false,
            aiQuestion: typeof f.aiQuestion === 'string' ? f.aiQuestion : ''
          };
        })
    : [];

  return {
    includePhotoAttachmentsInPdf:
      src.includePhotoAttachmentsInPdf === undefined
        ? DEFAULT_SALES_QUOTE_CONFIG.includePhotoAttachmentsInPdf
        : Boolean(src.includePhotoAttachmentsInPdf),
    fields,
    customFields
  };
}
