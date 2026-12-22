import React from 'react';
import { CheckCircle2, AlertCircle, X, FileText } from 'lucide-react';
import { getStatusToneClass } from '../../utils/format.ts';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-6 border-b border-[#E7E9ED]">
      <div className="min-w-0">
        <h1 className="text-[24px] font-semibold tracking-tight text-[#202A36] leading-tight">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 text-[14px] text-[#5B6472] leading-relaxed max-w-2xl">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function StatusText({ status, className = '' }: { status: string; className?: string }) {
  return (
    <span className={`font-medium whitespace-nowrap ${getStatusToneClass(status)} ${className}`}>
      {status}
    </span>
  );
}

export function SampleMarker() {
  return (
    <span
      className="text-[11px] font-medium text-[#8F5B14] tracking-normal"
      title="Clearly labeled demonstration record separate from your real user data"
    >
      Demonstration data
    </span>
  );
}

export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [failed, setFailed] = React.useState(false);
  const dims =
    size === 'sm'
      ? 'w-7 h-7 text-[11px]'
      : size === 'lg'
      ? 'w-12 h-12 text-[15px]'
      : size === 'xl'
      ? 'w-20 h-20 text-[22px]'
      : 'w-9 h-9 text-[12px]';

  const initials = name
    .split(/\s+/)
    .filter((part) => !part.endsWith('.'))
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'RH';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} rounded-full object-cover object-top border border-[#E7E9ED] bg-[#EEF2F7] shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full border border-[#D4D8DF] bg-[#EEF2F7] text-[#334E70] font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center border border-[#E7E9ED] bg-white rounded-md">
      <div className="mx-auto mb-3 w-9 h-9 rounded-md border border-[#E7E9ED] bg-[#F8F9FA] flex items-center justify-center text-[#737B87]">
        <FileText className="w-4 h-4" />
      </div>
      <h3 className="text-[15px] font-semibold text-[#202A36]">{title}</h3>
      <p className="mt-1 text-[13px] text-[#5B6472] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function ToastNotice({
  notice,
  onDismiss,
}: {
  notice: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  if (!notice) return null;
  const isError = notice.type === 'error';
  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-md border shadow-sm max-w-md text-[13px] font-medium ${
        isError
          ? 'bg-[#FAF0F0] border-[#E6C7C7] text-[#993838]'
          : 'bg-[#EEF6F2] border-[#C6DFD2] text-[#2E6F52]'
      }`}
    >
      {isError ? (
        <AlertCircle className="w-4 h-4 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span className="leading-snug">{notice.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="ml-1 p-1 rounded hover:bg-black/5 shrink-0"
        aria-label="Dismiss notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function LoadingPanel({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED] animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="px-5 py-4 flex items-center justify-between gap-6">
          <div className="space-y-2 flex-1">
            <div className="h-3.5 bg-[#E7E9ED] rounded w-2/5" />
            <div className="h-3 bg-[#F2F4F7] rounded w-3/5" />
          </div>
          <div className="h-3 bg-[#E7E9ED] rounded w-20 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#334E70] hover:bg-[#283F5B] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#202A36] bg-white hover:bg-[#F2F4F7] border border-[#D4D8DF] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const inputClass =
  'w-full px-3 py-2 text-[13.5px] text-[#202A36] bg-white border border-[#D4D8DF] rounded-md placeholder:text-[#8E96A2] focus:border-[#334E70] focus:outline-none transition-colors';

export const labelClass = 'block text-[12.5px] font-medium text-[#202A36] mb-1.5';

export const dangerBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#993838] hover:bg-[#7F2E2E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E7E9ED] rounded-md shadow-lg p-6 space-y-4">
        <div>
          <h2 id="confirm-modal-title" className="text-[16px] font-semibold text-[#202A36]">
            {title}
          </h2>
          <p className="mt-1.5 text-[13.5px] text-[#5B6472] leading-relaxed">{message}</p>
        </div>
        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={onCancel} disabled={busy} className={secondaryBtnClass}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={destructive ? dangerBtnClass : primaryBtnClass}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

