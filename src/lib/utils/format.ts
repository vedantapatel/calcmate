export function formatDateTimeInTz(
  isoString: string,
  timezone: string = 'Asia/Kolkata'
): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(isoString));
  } catch {
    return new Date(isoString).toISOString();
  }
}

export function formatWeightG(grams: string | number, decimals = 1): string {
  const num = Number(grams);
  if (!Number.isFinite(num)) return '0 g';
  return `${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  })} g`;
}

export function formatLengthFt(feet: string | number, decimals = 2): string {
  const num = Number(feet);
  if (!Number.isFinite(num)) return '0.00 ft';
  return `${num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ft`;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}
