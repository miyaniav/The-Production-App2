/**
 * Utility to safely export structured data to RFC-4180 CSV format.
 * Includes UTF-8 BOM for Microsoft Excel and Google Sheets compatibility.
 */

export type CsvCellValue = string | number | boolean | undefined | null;

export function escapeCSVValue(val: CsvCellValue): string {
  if (val === undefined || val === null) {
    return '';
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '';
  }
  if (typeof val === 'boolean') {
    return val ? 'TRUE' : 'FALSE';
  }

  let str = String(val);
  // Neutralize leading formula triggers (=, @, tab, CR) so spreadsheets do not execute formulas
  if (/^[=@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  return `"${str.replace(/"/g, '""')}"`;
}

export function formatCsvCurrencyNumber(amount: number | undefined | null): number {
  const num = Number(amount || 0);
  return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

export function getCsvDateStamp(): string {
  return new Date().toISOString().split('T')[0];
}

export function exportToCSV(
  filename: string,
  headers: string[],
  rows: CsvCellValue[][]
): string {
  const headerLine = headers.map(escapeCSVValue).join(',');
  const rowLines = rows.map((row) => row.map(escapeCSVValue).join(','));

  const csvContent = '\uFEFF' + [headerLine, ...rowLines].join('\r\n');
  const resolvedName = filename.endsWith('.csv') ? filename : `${filename}.csv`;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', resolvedName);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Defer revoking the object URL so the browser completes the download handoff cleanly
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return resolvedName;
}

