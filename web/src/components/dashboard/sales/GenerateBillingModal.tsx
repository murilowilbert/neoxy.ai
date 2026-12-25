import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Loader2,
  Receipt,
  Upload,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { openAttachmentUrl } from '../../../lib/openAttachment';
import { CustomDatePicker } from '../../CustomDatePicker';
import { formatCurrencyFromNumberBrl } from '../../NumberField';
import { SalesQuoteItem } from './types';

interface UploadedDocInfo {
  fileUrl: string;
  fileName: string;
  mimeType: string;
}

interface GenerateBillingModalProps {
  open: boolean;
  quote: SalesQuoteItem | null;
  tenantSlug: string;
  onClose: () => void;
  onCreated: (quote: SalesQuoteItem) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.readAsDataURL(file);
  });
}

export const GenerateBillingModal: React.FC<GenerateBillingModalProps> = ({
  open,
  quote,
  tenantSlug,
  onClose,
  onCreated,
  onNotify
}) => {
  const [dueDate, setDueDate] = useState('');
  const dueDateManualRef = useRef(false);

  const [nfDoc, setNfDoc] = useState<UploadedDocInfo | null>(null);
  const [boletoDoc, setBoletoDoc] = useState<UploadedDocInfo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDueDate('');
    dueDateManualRef.current = false;
    setNfDoc(null);
    setBoletoDoc(null);
    setUploading(false);
    setIsDragging(false);
    setSubmitting(false);
  }, [open, quote?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !uploading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, uploading, onClose]);

  if (!open || !quote || typeof document === 'undefined') return null;

  const formattedAmount =
    quote.totalAmount !== null && quote.totalAmount !== undefined && Number(quote.totalAmount) > 0
      ? `R$ ${formatCurrencyFromNumberBrl(quote.totalAmount)}`
      : 'Sem valor definido';

  const subtitle = [quote.code, quote.customerName, formattedAmount].filter(Boolean).join(' · ');

  async function processFiles(fileList: FileList | File[] | null) {
    const arr = Array.from(fileList || []);
    if (arr.length === 0) return;

    setUploading(true);
    try {
      let currentDue = dueDate;
      for (const file of arr) {
        const lower = file.name.toLowerCase();
        const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
        const isXml = lower.endsWith('.xml') || file.type.includes('xml');

        if (!isPdf && !isXml) {
          onNotify(`Arquivo "${file.name}" ignorado. Envie apenas PDF ou XML.`);
          continue;
        }

        const fileBase64 = await readFileAsBase64(file);
        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/upload-extract`, {
          method: 'POST',
          timeoutMs: 30000,
          body: JSON.stringify({
            fileBase64,
            mimeType: file.type,
            originalName: file.name
          })
        });

        const isNf = res.docRole === 'NF';
        const info: UploadedDocInfo = {
          fileUrl: res.fileUrl,
          fileName: res.fileName || file.name,
          mimeType: res.mimeType || file.type || (isXml ? 'application/xml' : 'application/pdf')
        };

        if (isNf) setNfDoc(info);
        else setBoletoDoc(info);

        const extractedDue = res?.extracted?.dueDate;
        if (extractedDue && /^\d{4}-\d{2}-\d{2}$/.test(extractedDue)) {
          if (!dueDateManualRef.current && (!currentDue.trim() || !isNf)) {
            currentDue = extractedDue;
            setDueDate(extractedDue);
          }
        }

        onNotify(`${isNf ? 'Nota Fiscal' : 'Boleto'} anexado(a).`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao processar arquivo.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleConfirm() {
    if (!quote) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/generate-billing`, {
        method: 'POST',
        body: JSON.stringify({
          dueDate: dueDate.trim() || null,
          nfFileUrl: nfDoc?.fileUrl || null,
          nfFileName: nfDoc?.fileName || null,
          nfMimeType: nfDoc?.mimeType || null,
          boletoFileUrl: boletoDoc?.fileUrl || null,
          boletoFileName: boletoDoc?.fileName || null,
          boletoMimeType: boletoDoc?.mimeType || null
        })
      });
      await onCreated(quote);
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao gerar cobrança.');
    } finally {
      setSubmitting(false);
    }
  }

  const hasAnyDoc = Boolean(nfDoc || boletoDoc);

  return createPortal(
    <div
      className="fixed inset-0 z-[10065] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={() => {
        if (!submitting && !uploading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gerar Cobrança"
        data-testid="generate-billing-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-[24px] sm:rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[90svh]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Alça mobile */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
        </div>

        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--nx-border)] shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-primary)] shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--nx-text)] tracking-tight leading-snug">
                Gerar Cobrança
              </h3>
              <p className="text-xs text-[var(--nx-muted)] truncate mt-0.5 tabular-data">
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting || uploading}
            onClick={onClose}
            aria-label="Fechar modal"
            className="w-8 h-8 rounded-full sm:rounded-lg bg-[var(--nx-surface-alt)] sm:bg-transparent flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {quote.billingDocumentId && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Este orçamento já gerou uma cobrança anteriormente. Ao confirmar, uma nova cobrança vinculada será criada.
              </span>
            </div>
          )}

          {/* Data de vencimento opcional */}
          <div className="space-y-1.5">
            <div
              data-testid="generate-billing-duedate-picker"
              className="relative h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all flex items-center"
            >
              <span className="absolute left-3 top-[6px] text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
                Data de vencimento (opcional)
              </span>
              <div className="flex-1 min-w-0 h-full">
                <CustomDatePicker
                  variant="embedded"
                  value={dueDate}
                  onChange={(nextDate) => {
                    dueDateManualRef.current = Boolean(nextDate);
                    setDueDate(nextDate);
                  }}
                  placeholder="Sem vencimento definido"
                  ariaLabel="Data de vencimento"
                />
              </div>
              {dueDate && (
                <button
                  type="button"
                  onClick={() => {
                    dueDateManualRef.current = false;
                    setDueDate('');
                  }}
                  title="Limpar data de vencimento"
                  aria-label="Limpar data de vencimento"
                  className="mr-2 w-6 h-6 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="text-[11px] text-[var(--nx-subtle)] px-0.5">
              Se anexar Nota Fiscal ou Boleto com data, o vencimento é preenchido automaticamente.
            </p>
          </div>

          {/* Campo único unificado: Nota Fiscal e/ou Boleto (opcional) */}
          <div className="rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--nx-text)]">
                Nota Fiscal / Boleto
              </span>
              <span className="text-[10px] font-medium text-[var(--nx-subtle)]">Opcional</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.xml,application/pdf,text/xml,application/xml"
              className="hidden"
              onChange={(e) => processFiles(e.target.files)}
            />

            <button
              type="button"
              disabled={uploading || submitting}
              data-testid="generate-billing-docs-btn"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!uploading && !submitting) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!uploading && !submitting) {
                  void processFiles(e.dataTransfer.files);
                }
              }}
              className={`w-full rounded-lg border-[1.5px] border-dashed px-4 py-4 flex flex-col items-center justify-center gap-1 text-center transition-colors disabled:opacity-60 ${
                isDragging
                  ? 'border-[var(--nx-primary)] bg-[var(--nx-primary-soft)] text-[var(--nx-text)]'
                  : 'border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] bg-[var(--nx-surface)] text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
              }`}
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--nx-primary)]" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span className="text-xs font-semibold">
                {uploading
                  ? 'Identificando arquivo...'
                  : hasAnyDoc
                  ? 'Adicionar ou substituir Nota Fiscal / Boleto'
                  : 'Clique ou arraste Nota Fiscal e/ou Boleto'}
              </span>
              <span className="text-[10.5px] font-normal text-[var(--nx-subtle)]">
                PDF ou XML · identificação automática de NF e Boleto
              </span>
            </button>

            {hasAnyDoc && (
              <div className="space-y-1.5">
                {nfDoc && (
                  <div
                    data-testid="generate-billing-nf-pill"
                    className="flex items-center rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] transition-colors overflow-hidden"
                  >
                    <button
                      type="button"
                      data-testid="generate-billing-nf-open-btn"
                      title="Clique para abrir o documento"
                      onClick={() => {
                        openAttachmentUrl(nfDoc.fileUrl, nfDoc.fileName, nfDoc.mimeType).catch((err: any) => {
                          onNotify(err?.message || 'Não foi possível abrir a Nota Fiscal.');
                        });
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 flex-1 min-w-0 text-left hover:bg-[var(--nx-surface-alt)] transition-colors cursor-pointer"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-bold shrink-0">
                        Nota Fiscal
                      </span>
                      <FileText className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                      <span className="text-xs text-[var(--nx-text)] truncate flex-1">{nfDoc.fileName}</span>
                      <ExternalLink className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setNfDoc(null)}
                      aria-label="Remover Nota Fiscal"
                      title="Remover Nota Fiscal"
                      className="w-8 self-stretch border-l border-[var(--nx-border)] text-[var(--nx-subtle)] hover:text-rose-500 hover:bg-[var(--nx-surface-alt)] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {boletoDoc && (
                  <div
                    data-testid="generate-billing-boleto-pill"
                    className="flex items-center rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] transition-colors overflow-hidden"
                  >
                    <button
                      type="button"
                      data-testid="generate-billing-boleto-open-btn"
                      title="Clique para abrir o documento"
                      onClick={() => {
                        openAttachmentUrl(boletoDoc.fileUrl, boletoDoc.fileName, boletoDoc.mimeType).catch((err: any) => {
                          onNotify(err?.message || 'Não foi possível abrir o Boleto.');
                        });
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 flex-1 min-w-0 text-left hover:bg-[var(--nx-surface-alt)] transition-colors cursor-pointer"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300 text-[10px] font-bold shrink-0">
                        Boleto
                      </span>
                      <FileText className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                      <span className="text-xs text-[var(--nx-text)] truncate flex-1">{boletoDoc.fileName}</span>
                      <ExternalLink className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoletoDoc(null)}
                      aria-label="Remover Boleto"
                      title="Remover Boleto"
                      className="w-8 self-stretch border-l border-[var(--nx-border)] text-[var(--nx-subtle)] hover:text-rose-500 hover:bg-[var(--nx-surface-alt)] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)] shrink-0">
          <button
            type="button"
            disabled={submitting || uploading}
            onClick={onClose}
            className="nx-btn-secondary h-10 px-4 text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting || uploading}
            data-testid="confirm-generate-billing-btn"
            onClick={handleConfirm}
            className="nx-btn-primary h-10 px-4 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5" />}
            <span>{submitting ? 'Gerando...' : 'Gerar Cobrança'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GenerateBillingModal;
