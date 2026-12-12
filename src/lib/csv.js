// CSV compatible Excel FR (séparateur « ; », BOM UTF-8) et protégé contre
// l'injection de formules : les noms viennent des acheteurs, un « =HYPERLINK(...) »
// ne doit pas s'exécuter à l'ouverture dans Excel / LibreOffice.

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(';')];
  for (const row of rows) lines.push(row.map(csvCell).join(';'));
  return `﻿${lines.join('\r\n')}\r\n`;
}

export function centsToEuros(cents) {
  return ((cents ?? 0) / 100).toFixed(2).replace('.', ',');
}
