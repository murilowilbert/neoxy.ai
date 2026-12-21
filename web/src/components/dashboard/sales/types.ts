export type QuoteStatusKey = 'IN_PROGRESS' | 'FINALIZED' | 'DRAFT';

export type PaymentMethodKey =
  | 'TO_DEFINE'
  | 'CASH'
  | 'PIX'
  | 'CREDIT_CARD'
  | 'DEBIT_CARD'
  | 'BOLETO';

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
}

export interface SalesCustomField {
  id: string;
  label: string;
  tab: 'client' | 'service' | 'payment';
  type: 'text' | 'number' | 'textarea' | 'select' | 'checkbox';
  placeholder?: string;
  options?: string[];
  required?: boolean;
  showInPdf?: boolean;
}

export interface SalesQuoteConfig {
  includePhotoAttachmentsInPdf: boolean;
  fields: {
    cpfCnpj: SalesFieldConfig;
    address: SalesFieldConfig;
    email: SalesFieldConfig;
    servicesChecklist: SalesFieldConfig;
    linearMeters: SalesFieldConfig;
    cubicMeters: SalesFieldConfig;
    equipment: SalesFieldConfig;
    notes: SalesFieldConfig;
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

export const DEFAULT_SALES_QUOTE_CONFIG: SalesQuoteConfig = {
  includePhotoAttachmentsInPdf: true,
  fields: {
    cpfCnpj: { enabled: true, required: false, label: 'CPF/CNPJ' },
    address: { enabled: true, required: false, label: 'Endereço completo' },
    email: { enabled: true, required: false, label: 'E-mail' },
    servicesChecklist: { enabled: true, required: false, label: 'Serviços' },
    linearMeters: { enabled: true, required: false, label: 'Total de metros lineares' },
    cubicMeters: { enabled: true, required: false, label: 'Total de metros cúbicos' },
    equipment: { enabled: true, required: false, label: 'Equipamentos utilizados' },
    notes: { enabled: true, required: false, label: 'Observações' },
    paymentMethod: { enabled: true, required: false, label: 'Forma de pagamento' },
    pixQrCode: { enabled: true, required: false, label: 'QR Code & Chave PIX' },
    professional: { enabled: true, required: false, label: 'Profissional' },
    clientSignature: { enabled: true, required: false, label: 'Assinatura do contratante' },
    referralSource: { enabled: true, required: false, label: 'Como você nos encontrou?' },
    attachments: { enabled: true, required: false, label: 'Anexos' }
  },
  customFields: []
};
