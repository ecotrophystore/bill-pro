// Settings → Access: one table, modules down the side, teams across the top.
// Each cell is No access / View / Edit / Approve. Admin always has everything.
import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp, addDoc, collection } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { RotateCcw, Save } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE_META } from '../../config/roleAccess';
import {
  LEVELS, LEVEL_LABEL, MODULES, ROLES, defaultMatrix,
  type AccessLevel, type AccessMatrix, type ModuleId,
} from '../../config/accessModules';
import type { UserRole } from '../../types';
import { PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';

const TONE: Record<AccessLevel, string> = {
  none: 'bg-well text-secondary',
  view: 'bg-[#E8EEF0] text-[#2F4F5A]',
  edit: 'bg-primary/10 text-primary-dark',
  approve: 'bg-primary text-white',
};

export default function AccessSettingsTab() {
  const { dbUser } = useAuth();
  const [saved, setSaved] = useState<AccessMatrix | null>(null);
  const [draft, setDraft] = useState<AccessMatrix>(defaultMatrix());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getDoc(doc(db, 'access_policy', 'main')).then((snap) => {
      const m = snap.exists() ? (snap.get('matrix') as AccessMatrix) : null;
      setSaved(m);
      setDraft(m ? { ...defaultMatrix(), ...m } : defaultMatrix());
      setLoading(false);
    });
  }, []);

  const baseline = useMemo(() => (saved ? { ...defaultMatrix(), ...saved } : defaultMatrix()), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const groups = useMemo(() => [...new Set(MODULES.map((m) => m.group))], []);

  if (dbUser?.role !== 'admin') {
    return <p className="rounded-card bg-paper p-5 text-sm text-secondary shadow-card">Only the admin can change who can do what.</p>;
  }

  const setCell = (m: ModuleId, r: UserRole, v: AccessLevel) =>
    setDraft((d) => ({ ...d, [m]: { ...(d[m] || {}), [r]: v } }));

  const save = async () => {
    setSaving(true);
    try {
      await setDoc(doc(db, 'access_policy', 'main'), { matrix: draft, updated_at: serverTimestamp(), updated_by: dbUser?.name || dbUser?.email || 'admin' });
      const changes: string[] = [];
      for (const m of MODULES) for (const r of ROLES) {
        const before = baseline[m.id]?.[r] || 'none';
        const after = draft[m.id]?.[r] || 'none';
        if (before !== after) changes.push(`${m.label} · ${ROLE_META[r].shortLabel}: ${before} → ${after}`);
      }
      await addDoc(collection(db, 'audit_logs'), {
        entity_type: 'access_policy',
        entity_id: 'main',
        action: 'permission_change',
        user_id: dbUser?.id || '',
        notes: `Access table saved by ${dbUser?.name || dbUser?.email}: ${changes.join('; ').slice(0, 1500) || 'no changes'}`,
        timestamp: serverTimestamp(),
      });
      setSaved(draft);
      toast.success('Access saved. It applies right away for everyone.');
    } catch (err: any) {
      toast.error('Could not save access: ' + (err?.message || 'unknown error'));
    } finally { setSaving(false); }
  };

  return (
    <section className="rounded-card bg-paper shadow-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-ink">Who can do what</h2>
          <p className="max-w-xl text-xs text-secondary">
            Pick a level for each team. <b className="text-ink">View</b> sees it, <b className="text-ink">Edit</b> creates and changes,
            <b className="text-ink"> Approve</b> also approves and deletes. Admin always has everything.
            {!saved && ' These are the current built-in settings; saving makes this table the rule.'}
          </p>
        </div>
        <div className="flex gap-2">
          <QuietButton disabled={!dirty || saving} onClick={() => setDraft(baseline)}><RotateCcw size={14} aria-hidden /> Undo changes</QuietButton>
          <PrimaryButton disabled={(!dirty && !!saved) || saving || loading} onClick={save}><Save size={14} aria-hidden /> Save access</PrimaryButton>
        </div>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-paper px-5 py-3 text-left text-xs font-semibold text-secondary">Module</th>
              {ROLES.map((r) => (
                <th key={r} className="px-2 py-3 text-center text-xs font-semibold text-secondary">{ROLE_META[r].label.replace(' Team', '').replace(' (HR)', '')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <React.Fragment key={g}>
                <tr><td colSpan={ROLES.length + 1} className="bg-surface px-5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary">{g}</td></tr>
                {MODULES.filter((m) => m.group === g).map((m) => (
                  <tr key={m.id} className="group">
                    <td className="sticky left-0 z-10 border-b border-black/[0.04] bg-paper px-5 py-2.5 group-hover:bg-[#F7F1E8]">
                      <span className="block font-medium text-ink">{m.label}</span>
                      <span className="block text-xs text-secondary">{m.hint}</span>
                    </td>
                    {ROLES.map((r) => {
                      const v = draft[m.id]?.[r] || 'none';
                      const changed = (baseline[m.id]?.[r] || 'none') !== v;
                      return (
                        <td key={r} className="border-b border-black/[0.04] px-2 py-2.5 text-center group-hover:bg-[#F7F1E8]">
                          <select
                            value={v}
                            onChange={(e) => setCell(m.id, r, e.target.value as AccessLevel)}
                            aria-label={`${m.label} for ${ROLE_META[r].label}`}
                            className={`h-8 w-[104px] cursor-pointer rounded-full px-3 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/40 ${TONE[v]} ${changed ? 'ring-2 ring-[#D6A84A]' : ''}`}
                          >
                            {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-xs text-secondary">Sales people always see only their own leads. Give one person extra access from HR &amp; Team → their profile.</p>
    </section>
  );
}
