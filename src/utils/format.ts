export const ALLOWED_PAPER_EXTENSIONS = new Set(['.pdf']);
export const ALLOWED_DATASET_EXTENSIONS = new Set(['.csv', '.json', '.tsv', '.txt', '.xlsx', '.zip', '.pdf']);
export const ALLOWED_SUPPORTING_DOC_EXTENSIONS = new Set(['.pdf', '.csv', '.json', '.txt', '.docx']);
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(input?: string | Date | null): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(input?: string | Date | null): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function safeCsvCell(value: string): string {
  return value.replace(/[<>]/g, '');
}

export function isSafeHttpOrRelativeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getStatusToneClass(status: string): string {
  switch (status) {
    case 'Published':
    case 'Approved':
    case 'Completed':
    case 'Accepted':
    case 'Public':
    case 'Confirmed':
      return 'text-[#2E6F52]';
    case 'Revision Required':
    case 'On Hold':
    case 'Pending':
    case 'Restricted':
      return 'text-[#8F5B14]';
    case 'Rejected':
    case 'Declined':
    case 'Archived':
      return 'text-[#993838]';
    case 'Under Peer Review':
    case 'Under Initial Review':
    case 'Under Review':
    case 'Resubmitted':
      return 'text-[#4B8B83]';
    case 'Active':
    case 'Submitted':
      return 'text-[#334E70]';
    default:
      return 'text-[#5B6472]';
  }
}
