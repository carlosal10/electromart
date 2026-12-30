/**
 * Escapes a single CSV cell per RFC 4180 and mitigates CSV formula injection
 * (`=`, `+`, `-`, `@` prefixes) when opened in Excel / Google Sheets.
 */
export const escapeCsvCell = (raw) => {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const buildCsvString = (headers = [], rows = []) => {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\n');
};

export const downloadCsv = (filename, headers, rows) => {
  const csv = buildCsvString(headers, rows);
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return csv;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return csv;
};
