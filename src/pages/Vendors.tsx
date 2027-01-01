// Vendors: quick add for small vendors (Basic), full onboarding link for
// regular suppliers, and approval by accounts (Verified). Blocked vendors
// can't be picked on purchases.
import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  collection, doc, getDocs, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc, deleteField, addDoc, limit,
} from 'firebase/firestore';
import { getDownloadURL, ref } from 'firebase/storage';
import { httpsCallable } from 'firebase/functions';
import toast from 'react-hot-toast';
import { Plus, Search, X, Link2, Copy, CheckCircle2, AlertTriangle, Ban, Undo2, FileText, Download } from 'lucide-react';
import { db, storage, functions } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useAccess } from '../contexts/AccessContext';
import { Card, PrimaryButton, QuietButton, FactList } from '../components/CRM/LeadWorkTabs';
import {
  REQUIRED_DOCS, STATUS_LABEL, VENDOR_CATEGORIES, cleanId, stateFromGstin, validGstin, vendorChecks, type VendorStatus,
} from '../utils/vendorChecks';
import { askConfirm, askText } from '../lib/askConfirm';

type Vendor = {
  id: string; code?: string; name: string; legal_name?: string; trade_name?: string; company_type?: string; phone?: string; email?: string;
  gstin?: string; pan?: string; category?: string; contact_person?: string; address?: string; msme_number?: string; status: VendorStatus;
  documents?: Record<string, string>; bank_last4?: string; bank_account_name?: string; ifsc?: string; agreements_signed?: boolean;
  agreements?: { signed_name?: string; version?: string; ip?: string; signed_at?: { toMillis?: () => number } };
  sent_back_reason?: string; invite?: { expires_at?: { toMillis?: () => number } };
};

const STATUS_STYLE: Record<VendorStatus, string> = {
  basic: 'bg-well text-secondary', invited: 'bg-[#E8EEF0] text-[#2F4F5A]', submitted: 'bg-[#F6E7C8] text-[#8A5300]',
  verified: 'bg-primary/10 text-primary-dark', sent_back: 'bg-[#F6E7C8] text-[#8A5300]', blocked: 'bg-error/10 text-error',
};
const FILTERS: (VendorStatus | 'all' | 'waiting')[] = ['all', 'waiting', 'verified', 'basic', 'invited', 'blocked'];
const FILTER_LABEL: Record<string, string> = { all: 'All', waiting: 'Waiting for approval', verified: 'Verified', basic: 'Basic', invited: 'Details requested', blocked: 'Blocked' };

async function nextVendorCode(): Promise<string> {
  return runTransaction(db, async (tx) => {
    const cref = doc(db, 'counters', 'vendors');
    const snap = await tx.get(cref);
    const n = (snap.exists() ? Number(snap.get('next')) : 1) || 1;
    tx.set(cref, { next: n + 1 }, { merge: true });
    return `V-${String(n).padStart(4, '0')}`;
  });
}

function QuickAdd({ onDone, by }: { onDone: () => void; by: string }) {
  const [f, setF] = useState({ name: '', phone: '', gstin: '', category: '' });
  const [busy, setBusy] = useState(false);
  const gstBad = !!f.gstin && !validGstin(f.gstin);
  const save = async () => {
    if (!f.name.trim()) { toast.error('Enter the vendor name'); return; }
    if (gstBad) { toast.error('That GSTIN does not look right'); return; }
    setBusy(true);
    try {
      const code = await nextVendorCode();
      await addDoc(collection(db, 'vendors'), {
        code, name: f.name.trim(), phone: f.phone.trim(), gstin: cleanId(f.gstin), category: f.category, status: 'basic',
        created_by: by, created_at: serverTimestamp(), updated_at: serverTimestamp(),
      });
      toast.success(`${f.name.trim()} added as ${code}`);
      onDone();
    } catch (e: any) { toast.error(e?.message || 'Could not add vendor'); } finally { setBusy(false); }
  };
  const input = 'h-10 w-full rounded-input bg-surface px-3 text-sm text-ink';
  return (
    <Card title="Quick add vendor" subtitle="Enough to record purchases now. Ask for full details later if you buy from them often." action={<QuietButton onClick={onDone}><X size={14} aria-hidden /> Close</QuietButton>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="text-xs text-secondary">Vendor name<input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
        <label className="text-xs text-secondary">Phone<input className={input} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" /></label>
        <label className="text-xs text-secondary">GSTIN (optional)
          <input className={`${input} uppercase ${gstBad ? 'ring-2 ring-error/50' : ''}`} value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value })} maxLength={15} />
          {f.gstin && !gstBad && <span className="mt-1 block text-[11px] text-primary-dark">{stateFromGstin(f.gstin)}</span>}
        </label>
        <label className="text-xs text-secondary">Supplies
          <select className={input} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Choose…</option>{VENDOR_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <div className="flex justify-end sm:col-span-2"><PrimaryButton type="submit" disabled={busy}>Add vendor</PrimaryButton></div>
      </form>
    </Card>
  );
}

function VendorPanel({ v, canApprove, by, onClose }: { v: Vendor; canApprove: boolean; by: string; onClose: () => void }) {
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const checks = vendorChecks({ ...v, gst_certificate_name: undefined });
  const failing = checks.filter((c) => !c.ok);
  const full = v.status !== 'basic' && v.status !== 'invited';

  const createLink = async () => {
    setBusy(true);
    try {
      const r = await httpsCallable<{ vendorId: string }, { url: string; expiresAt: number }>(functions, 'vendorCreateLink')({ vendorId: v.id });
      setLink(r.data);
    } catch (e: any) { toast.error(e?.message || 'Could not create the link'); } finally { setBusy(false); }
  };

  const setStatus = async (status: VendorStatus, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'vendors', v.id), { status, ...extra, status_by: by, updated_at: serverTimestamp() });
      toast.success(`${v.name}: ${STATUS_LABEL[status]}`);
    } catch (e: any) { toast.error(e?.message || 'Could not update'); } finally { setBusy(false); }
  };

  const openDoc = async (path: string) => {
    try { window.open(await getDownloadURL(ref(storage, path)), '_blank', 'noopener'); } catch { toast.error('Could not open the document'); }
  };

  const shareText = link ? `Hello${v.contact_person ? ` ${v.contact_person}` : ''}, please fill EcoTrophy's vendor registration form here (takes about 10 minutes): ${link.url}` : '';

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="h-full w-full max-w-lg space-y-4 overflow-y-auto bg-surface p-4 shadow-card" onClick={(e) => e.stopPropagation()} aria-label={`Vendor ${v.name}`}>
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-secondary">{v.code || 'Vendor'}</p>
            <h2 className="text-lg font-bold text-ink [overflow-wrap:anywhere]">{v.legal_name || v.name}</h2>
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[v.status]}`}>{STATUS_LABEL[v.status]}</span>
          </div>
          <button type="button" onClick={onClose} className="text-secondary hover:text-ink" aria-label="Close"><X size={20} /></button>
        </header>

        {v.status === 'submitted' && canApprove && (
          <Card title="Approve this vendor?" subtitle={failing.length ? `${failing.length} check(s) need a look` : 'All checks passed'}>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton disabled={busy} onClick={() => void setStatus('verified', { invite: deleteField(), verified_at: serverTimestamp() })}><CheckCircle2 size={14} aria-hidden /> Approve</PrimaryButton>
              <QuietButton disabled={busy} onClick={async () => { const r = await askText({ title: 'What should the vendor fix?', body: 'They will see this on the form.', multiline: true, required: true, confirmLabel: 'Send back' }); if (r?.trim()) void setStatus('sent_back', { sent_back_reason: r.trim() }); }}><Undo2 size={14} aria-hidden /> Send back</QuietButton>
            </div>
          </Card>
        )}

        {full && (
          <Card title="Checks">
            <ul className="space-y-1.5">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2 text-sm">
                  {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-primary" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#B26B00]" />}
                  <span className="min-w-0"><span className="text-ink">{c.label}</span>{c.detail && <span className="block text-xs text-secondary">{c.detail}</span>}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card title="Details">
          <FactList facts={[
            { label: 'Trade name', value: v.trade_name }, { label: 'Company type', value: v.company_type },
            { label: 'GSTIN', value: v.gstin ? `${v.gstin}${stateFromGstin(v.gstin) ? ` · ${stateFromGstin(v.gstin)}` : ''}` : undefined },
            { label: 'PAN', value: v.pan }, { label: 'MSME', value: v.msme_number }, { label: 'Supplies', value: v.category },
            { label: 'Contact', value: v.contact_person }, { label: 'Phone', value: v.phone }, { label: 'Email', value: v.email }, { label: 'Address', value: v.address },
            { label: 'Bank', value: v.bank_last4 ? `${v.bank_account_name || ''} · a/c ••••${v.bank_last4} · ${v.ifsc || ''}` : undefined },
            { label: 'Signed', value: v.agreements?.signed_name ? `${v.agreements.signed_name}${v.agreements.signed_at?.toMillis ? ` on ${new Date(v.agreements.signed_at.toMillis()).toLocaleDateString('en-IN')}` : ''}` : undefined },
          ]} />
        </Card>

        {full && (
          <Card title="Documents">
            <ul className="divide-y divide-black/[0.06]">
              {REQUIRED_DOCS.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-ink">{d.label}</span>
                  {v.documents?.[d.id] ? <QuietButton onClick={() => void openDoc(v.documents![d.id])}><FileText size={14} aria-hidden /> Open</QuietButton> : <span className="text-xs text-secondary">{d.optional ? 'Not given' : 'Missing'}</span>}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {canApprove && v.status !== 'blocked' && (
          <Card title={v.status === 'verified' ? 'Update details' : 'Full details'} subtitle="Creates a private link for the vendor. You send it yourself on WhatsApp or email. The link works for 14 days.">
            {link ? (
              <div className="space-y-2">
                <p className="break-all rounded-input bg-surface p-2 text-xs text-ink">{link.url}</p>
                <div className="flex flex-wrap gap-2">
                  <PrimaryButton onClick={() => void navigator.clipboard.writeText(link.url).then(() => toast.success('Link copied'))}><Copy size={14} aria-hidden /> Copy link</PrimaryButton>
                  <a className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3 text-xs font-semibold text-ink hover:bg-well" target="_blank" rel="noreferrer"
                    href={`https://wa.me/${(v.phone || '').replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(shareText)}`}>Open in WhatsApp</a>
                </div>
              </div>
            ) : (
              <PrimaryButton disabled={busy} onClick={() => void createLink()}><Link2 size={14} aria-hidden /> {v.status === 'invited' ? 'Make a new link' : 'Request full details'}</PrimaryButton>
            )}
          </Card>
        )}

        {canApprove && (
          <div className="flex justify-end">
            {v.status === 'blocked'
              ? <QuietButton disabled={busy} onClick={() => void setStatus(v.agreements_signed ? 'verified' : 'basic')}>Unblock</QuietButton>
              : <QuietButton disabled={busy} onClick={async () => { if (await askConfirm(`Block ${v.name}? They won't appear on new purchases.`)) void setStatus('blocked', { invite: deleteField() }); }} className="hover:!text-error"><Ban size={14} aria-hidden /> Block vendor</QuietButton>}
          </div>
        )}
      </aside>
    </div>
  );
}

export default function Vendors() {
  const { dbUser } = useAuth();
  const { can } = useAccess();
  const canEdit = can('vendors', 'edit');
  const canApprove = can('vendors', 'approve');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const by = dbUser?.name || dbUser?.email || 'Team';

  useEffect(() => onSnapshot(query(collection(db, 'vendors'), orderBy('name')), (s) => setVendors(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Vendor, 'id'>) })))), []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return vendors.filter((v) =>
      (filter === 'all' || (filter === 'waiting' ? v.status === 'submitted' : v.status === filter)) &&
      (!needle || [v.name, v.legal_name, v.gstin, v.phone, v.code, v.category].some((x) => (x || '').toLowerCase().includes(needle)))
    );
  }, [vendors, filter, q]);
  const waiting = vendors.filter((v) => v.status === 'submitted').length;
  const open = vendors.find((v) => v.id === openId);

  const importFromPurchases = async () => {
    const snap = await getDocs(query(collection(db, 'purchases'), orderBy('created_at', 'desc'), limit(1000)));
    const known = new Set(vendors.map((v) => (v.legal_name || v.name).toLowerCase().trim()));
    const found = new Map<string, { name: string; gstin?: string; phone?: string }>();
    snap.forEach((d) => {
      const pv = d.get('vendor') as { name?: string; gst_number?: string; phone?: string } | undefined;
      const name = (pv?.name || '').trim();
      if (name && !known.has(name.toLowerCase()) && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, gstin: pv?.gst_number, phone: pv?.phone });
    });
    if (found.size === 0) { toast.success('Every vendor from purchases is already in the list'); return; }
    if (!await askConfirm(`Add ${found.size} vendor(s) found on past purchases as Basic vendors?\n\n${[...found.values()].slice(0, 15).map((f) => `• ${f.name}`).join('\n')}${found.size > 15 ? '\n…' : ''}`)) return;
    for (const f of found.values()) {
      const code = await nextVendorCode();
      await addDoc(collection(db, 'vendors'), { code, name: f.name, gstin: cleanId(f.gstin), phone: f.phone || '', status: 'basic', source: 'purchases', created_by: by, created_at: serverTimestamp(), updated_at: serverTimestamp() });
    }
    toast.success(`Added ${found.size} vendor(s)`);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      {open && <VendorPanel v={open} canApprove={canApprove} by={by} onClose={() => { params.delete('open'); setParams(params, { replace: true }); }} />}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-secondary">Purchases</p>
          <h1 className="text-2xl font-bold text-ink">Vendors</h1>
          <p className="text-sm text-secondary">{vendors.length} vendors{waiting ? ` · ${waiting} waiting for approval` : ''}</p>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            {canApprove && <QuietButton onClick={() => void importFromPurchases()}><Download size={14} aria-hidden /> From past purchases</QuietButton>}
            <PrimaryButton onClick={() => setAdding(true)}><Plus size={14} aria-hidden /> Add vendor</PrimaryButton>
          </div>
        )}
      </header>

      {adding && <QuickAdd by={by} onDone={() => setAdding(false)} />}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, GSTIN, phone, code" className="h-10 w-full rounded-input bg-paper pl-9 pr-3 text-sm text-ink shadow-card" />
        </label>
        <nav className="flex flex-wrap gap-1" aria-label="Filter vendors">
          {FILTERS.map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${filter === f ? 'bg-ink text-white' : 'bg-paper text-secondary shadow-card hover:text-ink'}`}>
              {FILTER_LABEL[f]}{f === 'waiting' && waiting ? ` (${waiting})` : ''}
            </button>
          ))}
        </nav>
      </div>

      <section className="overflow-hidden rounded-card bg-paper shadow-card">
        {shown.length === 0 ? (
          <p className="p-6 text-center text-sm text-secondary">{vendors.length === 0 ? 'No vendors yet. Add one, or bring in the vendors from past purchases.' : 'No vendors match.'}</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {shown.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => { params.set('open', v.id); setParams(params); }} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left hover:bg-[#F7F1E8] sm:grid-cols-[90px_minmax(0,1fr)_160px_auto]">
                  <span className="hidden text-xs tabular-nums text-secondary sm:block">{v.code}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{v.legal_name || v.name}</span>
                    <span className="block truncate text-xs text-secondary">{[v.category, v.phone].filter(Boolean).join(' · ') || '—'}</span>
                  </span>
                  <span className="hidden truncate text-xs tabular-nums text-secondary sm:block">{v.gstin || 'No GSTIN'}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[v.status]}`}>{STATUS_LABEL[v.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
