// Reads a bank statement exported as CSV (HDFC, ICICI, SBI, Axis, Kotak… all export one).
// Finds the header row, works out which column is date / description / ref / money out /
// money in / balance, and returns clean lines. Nothing here talks to the bank.

export interface ParsedBankLine {
  date: string;          // YYYY-MM-DD
  description: string;
  ref: string;
  debit: number;         // money out
  credit: number;        // money in
  balance: number | null;
}

export interface ParsedStatement {
  lines: ParsedBankLine[];
  from: string | null;
  to: string | null;
  skipped: number;       // rows that looked like data but could not be read
}

/** Splits CSV text into rows, honouring quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Indian statement dates: 02/01/27, 02-01-2027, 2027-01-02, 02 Jan 2027, 02-Jan-27. Day comes first. */
export function parseBankDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let hit = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (hit) { y = +hit[1]; m = +hit[2]; d = +hit[3]; }
  else if ((hit = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { d = +hit[1]; m = +hit[2]; y = +hit[3]; }
  else if ((hit = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]*(\d{2,4})/))) { d = +hit[1]; m = MONTHS[hit[2].toLowerCase()] || 0; y = +hit[3]; }
  else return null;
  if (y < 100) y += 2000;
  if (!m || m > 12 || !d || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "1,23,456.50", "₹ 500", "500 Cr", "(200)" → number; blank → 0. */
export function parseAmount(raw: string | undefined): number {
  if (!raw) return 0;
  const neg = /^\(.*\)$/.test(raw.trim()) || /^-/.test(raw.trim());
  const n = Number(raw.replace(/[^\d.]/g, ''));
  if (!isFinite(n)) return 0;
  return neg ? -n : n;
}

type Col = 'date' | 'description' | 'ref' | 'debit' | 'credit' | 'amount' | 'type' | 'balance';
const MATCHERS: Array<[Col, RegExp]> = [
  ['type', /^(dr ?\/ ?cr|cr ?\/ ?dr|type)$/],
  ['date', /^(txn |transaction |value )?date$|^date/],
  ['description', /narration|description|particulars|details|remarks/],
  ['ref', /ref|chq|cheque|utr/],
  ['debit', /withdrawal|debit|dr\b|paid out|money out/],
  ['credit', /deposit|credit|cr\b|paid in|money in/],
  ['balance', /balance/],
  ['amount', /^(transaction )?amount/],
];

function mapHeader(row: string[]): Partial<Record<Col, number>> | null {
  const map: Partial<Record<Col, number>> = {};
  row.forEach((cellRaw, i) => {
    const cell = cellRaw.toLowerCase().replace(/[()₹.]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cell) return;
    for (const [col, re] of MATCHERS) {
      if (map[col] === undefined && re.test(cell)) {
        if (col === 'date' && /value/.test(cell) && map.date !== undefined) continue;
        map[col] = i;
        break;
      }
    }
  });
  const hasMoney = (map.debit !== undefined && map.credit !== undefined) || map.amount !== undefined;
  return map.date !== undefined && map.description !== undefined && hasMoney ? map : null;
}

export function parseBankStatement(text: string): ParsedStatement {
  const rows = csvRows(text);
  const headerAt = rows.findIndex((r) => mapHeader(r));
  if (headerAt < 0) throw new Error('Could not find the column names (Date, Narration, Withdrawal, Deposit…) in this file.');
  const map = mapHeader(rows[headerAt])!;
  const lines: ParsedBankLine[] = [];
  let skipped = 0;
  for (const r of rows.slice(headerAt + 1)) {
    const date = parseBankDate(r[map.date!] || '');
    if (!date) { if (r.filter(Boolean).length > 2) skipped++; continue; }
    let debit = 0, credit = 0;
    if (map.debit !== undefined && map.credit !== undefined) {
      debit = Math.abs(parseAmount(r[map.debit]));
      credit = Math.abs(parseAmount(r[map.credit]));
    } else {
      const amt = parseAmount(r[map.amount!]);
      const kind = (map.type !== undefined ? r[map.type] : '').toLowerCase();
      if (/cr/.test(kind) || (!kind && amt > 0)) credit = Math.abs(amt); else debit = Math.abs(amt);
    }
    if (!debit && !credit) { skipped++; continue; }
    const bal = map.balance !== undefined ? r[map.balance] : '';
    lines.push({
      date,
      description: (r[map.description!] || '').slice(0, 300),
      ref: map.ref !== undefined ? (r[map.ref] || '').slice(0, 80) : '',
      debit,
      credit,
      balance: bal ? parseAmount(bal) : null,
    });
  }
  const dates = lines.map((l) => l.date).sort();
  return { lines, from: dates[0] || null, to: dates[dates.length - 1] || null, skipped };
}
