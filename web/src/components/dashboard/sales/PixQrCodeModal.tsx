import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Loader2, QrCode, X } from 'lucide-react';
import { apiFetch } from '../../../lib/api';

interface PixQrCodeModalProps {
  open: boolean;
  onClose: () => void;
  tenantSlug: string;
  amount?: number | null;
  code?: string;
  onNotify: (msg: string) => void;
}

export const PixQrCodeModal: React.FC<PixQrCodeModalProps> = ({
  open,
  onClose,
  tenantSlug,
  amount,
  code,
  onNotify
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{
    configured: boolean;
    pixKey: string;
    pixKeyType: string;
    merchantName: string;
    brCode: string;
    qrDataUrl: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    apiFetch(`/api/tenants/${tenantSlug}/sales/pix-qrcode`, {
      method: 'POST',
      body: JSON.stringify({ amount, code })
    })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) onNotify(err?.message || 'Não foi possível gerar o QR Code PIX.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, tenantSlug, amount, code]);

  if (!open) return null;

  function copyPixPayload(text: string, isBrCode: boolean) {
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
        onNotify(isBrCode ? 'Código PIX Copia e Cola copiado!' : 'Chave PIX copiada!');
      })
      .catch(() => onNotify('Não foi possível copiar automaticamente.'));
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[10040] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pagamento via PIX"
        data-testid="sales-pix-modal"
        className="w-full max-w-[400px] rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden animate-fade-up"
      >
        <div className="px-5 py-4 border-b border-[var(--nx-border)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--nx-text)]">Pagamento via PIX</h3>
              {data?.merchantName && (
                <p className="text-[11px] text-[var(--nx-muted)] truncate max-w-[200px]">
                  {data.merchantName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar PIX"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 text-center space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-xs text-[var(--nx-muted)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--nx-primary)]" />
              <span>Gerando QR Code PIX...</span>
            </div>
          ) : !data?.configured ? (
            <div className="py-6 space-y-2">
              <p className="text-xs font-semibold text-[var(--nx-text)]">
                Chave PIX ainda não cadastrada
              </p>
              <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed">
                Configure a Chave PIX da empresa em <strong>Configurações → Dados Comerciais</strong> para exibir o QR Code na tela e no PDF do orçamento.
              </p>
            </div>
          ) : (
            <>
              <div
                data-testid="sales-pix-qr-box"
                className="mx-auto w-[280px] h-[280px] sm:w-[296px] sm:h-[296px] max-w-full aspect-square p-2.5 rounded-2xl bg-white border border-zinc-200 shadow-sm flex items-center justify-center"
              >
                {data.qrDataUrl ? (
                  <img
                    src={data.qrDataUrl}
                    alt="QR Code PIX"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QrCode className="w-20 h-20 text-zinc-400" />
                )}
              </div>

              <div className="pt-0.5 text-center space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                  Chave PIX {data.pixKeyType ? `(${data.pixKeyType})` : ''}
                </div>
                <div
                  data-testid="sales-pix-key-text"
                  className="text-xl sm:text-[22px] font-bold text-[var(--nx-text)] tabular-data tracking-tight select-all break-all leading-snug"
                >
                  {data.pixKey}
                </div>
              </div>

              {(data.brCode || data.pixKey) && (
                <button
                  type="button"
                  data-testid="sales-pix-copy-btn"
                  onClick={() => copyPixPayload(data.brCode || data.pixKey, Boolean(data.brCode))}
                  className="nx-btn-primary w-full h-11 justify-center text-sm"
                >
                  {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedCode
                      ? data.brCode
                        ? 'PIX Copia e Cola copiado!'
                        : 'Chave PIX copiada!'
                      : data.brCode
                      ? 'Copiar PIX Copia e Cola'
                      : 'Copiar Chave PIX'}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
