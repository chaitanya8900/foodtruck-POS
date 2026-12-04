// Spreadsheet applications can evaluate formula-like text even in quoted CSV fields.
export function csvText(value: string): string {
  const text = /^\s*[=+@-]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + text.replace(/"/g, '""') + '"';
}
