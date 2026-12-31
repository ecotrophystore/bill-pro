// Public vendor registration form, opened from the one-time link EcoTrophy
// shares. No login: every call carries the link's secret token.
import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { CheckCircle2, FileUp, Loader2, ShieldCheck } from 'lucide-react';
import { functions } from '../lib/firebase';
import { COMPANY_TYPES, REQUIRED_DOCS, VENDOR_CATEGORIES, validGstin, validIfsc, validPan, cleanId } from '../utils/vendorChecks';

type LoadResult = {
  status: string; sent_back_reason: string;
  fields: Record<string, string>;
  documents: Record<string, boolean>;
  bank_saved: boolean;
  agreements: { version: string; nda: string; conduct: string; terms: string };
};

const call = <T,>(name: string, data: unknown) => httpsCallable<unknown, T>(functions, name, { timeout: 120_000 })(data).then((r) => r.data);

const toBase64 = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

export default function VendorForm() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const t = params.get('t') || '';
  const [data, setData] = useState<LoadResult | null>(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [bank, setBank] = useState({ account_name: '', account_number: '', account_number2: '', ifsc: '', bank_name: '' });
  const [docs, setDocs] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [signName, setSignName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  useEffect(() => {
    // Dev-only sample data: /vendor-form/demo?t=demo
    if (import.meta.env.DEV && t === 'demo') {
      const d: LoadResult = { status: 'sent_back', sent_back_reason: 'The name on the cancelled cheque is different from the GST certificate. Upload a cheque in the company name.', fields: { legal_name: 'Shree Murugan Acrylics & Laser Works Private Limited', pan: 'ABCDE1234F' }, documents: { pan: true, gst: true }, bank_saved: false, agreements: { version: 'draft', nda: 'Confidentiality text…', conduct: 'Code of conduct text…', terms: 'Supply terms text…' } };
      setData(d); setFields(d.fields); setDocs(d.documents);
      return;
    }
    call<LoadResult>('vendorFormLoad', { id, t })
      .then((d) => { setData(d); setFields(d.fields); setDocs(d.documents); setDone(d.status === 'submitted'); })
      .catch((e) => setError(e?.message || 'This link is not valid'));
  }, [id, t]);

  const upload = async (docId: string, file?: File) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { setProblems([`${file.name} is over 4 MB. Take a smaller photo or PDF.`]); return; }
    setUploading(docId);
    try {
      await call('vendorFormUpload', { id, t, docId, mimeType: file.type, base64: await toBase64(file) });
      setDocs((d) => ({ ...d, [docId]: true }));
    } catch (e: any) { setProblems([e?.message || 'Upload failed']); }
    finally { setUploading(null); }
  };

  const submit = async () => {
    const p: string[] = [];
    if (!fields.legal_name?.trim()) p.push('Enter the legal name exactly as on your GST / registration certificate.');
    if (!validPan(fields.pan)) p.push('Enter a valid PAN (e.g. ABCDE1234F).');
    if (fields.gstin && !validGstin(fields.gstin)) p.push('The GSTIN does not look right. Check it against your GST certificate.');
    if (fields.gstin && validPan(fields.pan) && cleanId(fields.gstin).slice(2, 12) !== cleanId(fields.pan)) p.push('Your GSTIN should contain your PAN (characters 3–12).');
    const needBank = !data?.bank_saved || bank.account_number;
    if (needBank) {
      if (!/^[0-9]{6,20}$/.test(bank.account_number.replace(/\s/g, ''))) p.push('Enter the bank account number.');
      if (bank.account_number !== bank.account_number2) p.push('The two bank account numbers do not match.');
      if (!validIfsc(bank.ifsc)) p.push('Enter a valid IFSC (e.g. SBIN0001234).');
      if (!bank.account_name.trim()) p.push('Enter the account holder name as printed on the cheque.');
    }
    for (const d of REQUIRED_DOCS) if (!d.optional && !docs[d.id]) p.push(`Upload: ${d.label}.`);
    if (fields.msme_number && !docs.msme) p.push('Upload your MSME / Udyam certificate, or clear the MSME number.');
    if (!accepted || signName.trim().length < 3) p.push('Type your full name and tick the box to sign the agreements.');
    setProblems(p);
    if (p.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setBusy(true);
    try {
      await call('vendorFormSubmit', { id, t, fields, bank: needBank ? bank : {}, signature: { name: signName.trim(), accepted } });
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (e: any) { setProblems([e?.message || 'Could not submit. Try again.']); }
    finally { setBusy(false); }
  };

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-surface px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
          <div><p className="text-xs font-semibold uppercase tracking-wide text-secondary">EcoTrophy Innovations</p><h1 className="text-xl font-bold text-ink">Vendor registration</h1></div>
        </header>
        {children}
      </div>
    </div>
  );

  if (error) return shell(<p className="rounded-card bg-paper p-5 text-sm text-ink shadow-card">{error}</p>);
  if (!data) return shell(<p className="flex items-center gap-2 text-sm text-secondary"><Loader2 size={16} className="animate-spin" /> Loading…</p>);
  if (done) return shell(
    <div className="rounded-card bg-paper p-6 text-center shadow-card">
      <CheckCircle2 size={40} className="mx-auto text-primary" />
      <h2 className="mt-3 text-lg font-bold text-ink">Thank you. Your details are with EcoTrophy.</h2>
      <p className="mt-1 text-sm text-secondary">Our accounts team will check them and contact you if anything is missing. You can close this page.</p>
    </div>
  );

  const input = 'mt-1 h-11 w-full rounded-input bg-surface px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/30';
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setFields({ ...fields, [k]: e.target.value });
  const section = 'rounded-card bg-paper p-5 shadow-card space-y-3';

  return shell(
    <>
      <p className="text-sm text-secondary">Please fill this once. It takes about 10 minutes. Keep your GST certificate, PAN card, registration certificate and a cancelled cheque ready (photo or PDF, under 4 MB each).</p>
      {data.status === 'sent_back' && data.sent_back_reason && <p className="rounded-card bg-[#F6E7C8] p-4 text-sm text-[#5C3A00]"><b>Please fix:</b> {data.sent_back_reason}</p>}
      {problems.length > 0 && (
        <ul className="space-y-1 rounded-card bg-error/10 p-4 text-sm text-error" role="alert">{problems.map((p) => <li key={p}>• {p}</li>)}</ul>
      )}

      <section className={section}>
        <h2 className="text-sm font-bold text-ink">1. Company details</h2>
        <label className="block text-xs text-secondary">Legal name <b className="text-ink">exactly as on your GST certificate</b><input className={input} value={fields.legal_name || ''} onChange={set('legal_name')} autoComplete="organization" /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-secondary">Trade / brand name (if different)<input className={input} value={fields.trade_name || ''} onChange={set('trade_name')} /></label>
          <label className="block text-xs text-secondary">Company type
            <select className={input} value={fields.company_type || ''} onChange={set('company_type')}><option value="">Choose…</option>{COMPANY_TYPES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="block text-xs text-secondary">GSTIN<input className={`${input} uppercase`} value={fields.gstin || ''} onChange={set('gstin')} maxLength={15} placeholder="33ABCDE1234F1Z5" /></label>
          <label className="block text-xs text-secondary">PAN<input className={`${input} uppercase`} value={fields.pan || ''} onChange={set('pan')} maxLength={10} placeholder="ABCDE1234F" /></label>
          <label className="block text-xs text-secondary">MSME / Udyam number (optional)<input className={`${input} uppercase`} value={fields.msme_number || ''} onChange={set('msme_number')} placeholder="UDYAM-TN-00-0000000" /></label>
          <label className="block text-xs text-secondary">What you supply
            <select className={input} value={fields.category || ''} onChange={set('category')}><option value="">Choose…</option>{VENDOR_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="block text-xs text-secondary">Contact person<input className={input} value={fields.contact_person || ''} onChange={set('contact_person')} autoComplete="name" /></label>
          <label className="block text-xs text-secondary">Phone<input className={input} value={fields.phone || ''} onChange={set('phone')} inputMode="tel" autoComplete="tel" /></label>
        </div>
        <label className="block text-xs text-secondary">Email<input className={input} value={fields.email || ''} onChange={set('email')} inputMode="email" autoComplete="email" /></label>
        <label className="block text-xs text-secondary">Registered address<textarea className={`${input} h-20 py-2`} value={fields.address || ''} onChange={set('address')} autoComplete="street-address" /></label>
      </section>

      <section className={section}>
        <h2 className="text-sm font-bold text-ink">2. Documents</h2>
        <ul className="divide-y divide-black/[0.06]">
          {REQUIRED_DOCS.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm text-ink">{d.label}{d.optional && <span className="text-secondary"> (if you have one)</span>}</span>
              <label className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-btn px-3 text-xs font-bold ${docs[d.id] ? 'bg-primary/10 text-primary-dark' : 'bg-primary text-white'}`}>
                {uploading === d.id ? <Loader2 size={14} className="animate-spin" /> : docs[d.id] ? <CheckCircle2 size={14} /> : <FileUp size={14} />}
                {docs[d.id] ? 'Uploaded · replace' : 'Upload'}
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" disabled={!!uploading} onChange={(e) => void upload(d.id, e.target.files?.[0])} />
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className={section}>
        <h2 className="text-sm font-bold text-ink">3. Bank details for payments</h2>
        {data.bank_saved && <p className="text-xs text-secondary">Bank details are already saved. Fill this only to change them.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-secondary">Account holder name (as on cheque)<input className={input} value={bank.account_name} onChange={(e) => setBank({ ...bank, account_name: e.target.value })} /></label>
          <label className="block text-xs text-secondary">Bank name<input className={input} value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} /></label>
          <label className="block text-xs text-secondary">Account number<input className={input} value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value })} inputMode="numeric" autoComplete="off" /></label>
          <label className="block text-xs text-secondary">Account number again<input className={input} value={bank.account_number2} onChange={(e) => setBank({ ...bank, account_number2: e.target.value })} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} /></label>
          <label className="block text-xs text-secondary">IFSC<input className={`${input} uppercase`} value={bank.ifsc} onChange={(e) => setBank({ ...bank, ifsc: e.target.value })} maxLength={11} /></label>
        </div>
      </section>

      <section className={section}>
        <h2 className="text-sm font-bold text-ink">4. Agreements</h2>
        {[['Confidentiality (NDA)', data.agreements.nda], ['Code of conduct', data.agreements.conduct], ['Supply and payment terms', data.agreements.terms]].map(([title, text]) => (
          <details key={title} className="rounded-input bg-surface p-3" open>
            <summary className="cursor-pointer text-sm font-semibold text-ink">{title}</summary>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink/80">{text}</p>
          </details>
        ))}
        <label className="block text-xs text-secondary">Type your full name to sign<input className={input} value={signName} onChange={(e) => setSignName(e.target.value)} autoComplete="name" /></label>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1 h-4 w-4 accent-[#006766]" />
          I am authorised to sign for this company, the details above are true, and we agree to the three agreements above.
        </label>
        <p className="flex items-center gap-1.5 text-[11px] text-secondary"><ShieldCheck size={13} aria-hidden /> We record the time and your device's IP address with your signature.</p>
      </section>

      <button type="button" disabled={busy} onClick={() => void submit()} className="h-12 w-full rounded-btn bg-primary text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-50">
        {busy ? 'Sending…' : 'Submit to EcoTrophy'}
      </button>
    </>
  );
}
