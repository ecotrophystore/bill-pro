// Checks accounts sees before approving a vendor: GSTIN and PAN formats, the
// GSTIN checksum, GSTIN containing the PAN, and the legal name matching
// across documents (the mismatch that held up RRD registering us for 10 days).

export type VendorStatus = 'basic' | 'invited' | 'submitted' | 'verified' | 'sent_back' | 'blocked';

export const STATUS_LABEL: Record<VendorStatus, string> = {
  basic: 'Basic', invited: 'Details requested', submitted: 'Waiting for approval', verified: 'Verified', sent_back: 'Sent back', blocked: 'Blocked',
};

export const VENDOR_CATEGORIES = ['Acrylic', 'Wood', 'Metal', 'Printing', 'Packaging', 'Courier', 'Electronics', 'Services', 'Other'];
export const COMPANY_TYPES = ['Private Limited', 'OPC Private Limited', 'LLP', 'Partnership', 'Proprietorship', 'Public Limited', 'Other'];

export const GST_STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi',
  '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman & Nicobar', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export const cleanId = (v?: string) => (v || '').toUpperCase().replace(/\s+/g, '');

/** GSTIN check digit (mod 36, the official algorithm). */
export function gstinChecksumOk(gstin: string): boolean {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = chars.indexOf(gstin[i]);
    if (v < 0) return false;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return chars[(36 - (sum % 36)) % 36] === gstin[14];
}

export const validGstin = (g?: string) => { const v = cleanId(g); return GSTIN_RE.test(v) && gstinChecksumOk(v); };
export const validPan = (p?: string) => PAN_RE.test(cleanId(p));
export const validIfsc = (c?: string) => IFSC_RE.test(cleanId(c));
export const stateFromGstin = (g?: string) => GST_STATES[cleanId(g).slice(0, 2)];

/** "ECO TROPHIES INNOVATIONS (OPC) PVT. LTD." → "eco trophies innovations opc private limited" */
export function normalizeName(n?: string): string {
  return (n || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bpvt\b\.?/g, 'private')
    .replace(/\bltd\b\.?/g, 'limited')
    .replace(/\bco\b\.?/g, 'company')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type Check = { label: string; ok: boolean; detail?: string };

export type VendorForChecks = {
  legal_name?: string; gstin?: string; pan?: string; bank_account_name?: string; ifsc?: string;
  gst_certificate_name?: string; documents?: Record<string, unknown>; agreements_signed?: boolean; msme_number?: string;
};

export const REQUIRED_DOCS: { id: string; label: string; optional?: boolean }[] = [
  { id: 'incorporation', label: 'Company registration certificate' },
  { id: 'pan', label: 'PAN card' },
  { id: 'gst', label: 'GST certificate' },
  { id: 'cheque', label: 'Cancelled cheque' },
  { id: 'msme', label: 'MSME / Udyam certificate', optional: true },
];

export function vendorChecks(v: VendorForChecks): Check[] {
  const out: Check[] = [];
  const gstin = cleanId(v.gstin);
  const pan = cleanId(v.pan);
  if (gstin) {
    out.push({ label: 'GSTIN format and check digit', ok: validGstin(gstin), detail: validGstin(gstin) ? stateFromGstin(gstin) : 'Not a valid GSTIN' });
    if (pan) out.push({ label: 'GSTIN contains the PAN', ok: gstin.slice(2, 12) === pan, detail: gstin.slice(2, 12) === pan ? undefined : `GSTIN has ${gstin.slice(2, 12)}, PAN is ${pan}` });
  } else {
    out.push({ label: 'GSTIN given', ok: false, detail: 'No GSTIN (fine only for unregistered small vendors)' });
  }
  out.push({ label: 'PAN format', ok: validPan(pan), detail: pan ? undefined : 'No PAN' });
  if (v.ifsc !== undefined) out.push({ label: 'IFSC format', ok: validIfsc(v.ifsc) });
  const legal = normalizeName(v.legal_name);
  for (const [label, other] of [['Bank account name', v.bank_account_name], ['Name on GST certificate', v.gst_certificate_name]] as const) {
    if (!other) continue;
    const same = normalizeName(other) === legal;
    out.push({ label: `${label} matches legal name`, ok: same, detail: same ? undefined : `"${other}" vs "${v.legal_name}"` });
  }
  const docs = v.documents || {};
  for (const d of REQUIRED_DOCS) {
    if (d.optional && !v.msme_number) continue;
    out.push({ label: d.label, ok: !!docs[d.id], detail: docs[d.id] ? undefined : 'Not uploaded' });
  }
  out.push({ label: 'Agreements signed', ok: !!v.agreements_signed });
  return out;
}
