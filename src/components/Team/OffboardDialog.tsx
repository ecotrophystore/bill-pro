// When someone leaves: turn off their sign-in, hand their open leads to a
// teammate, and keep all their history. Admin only, because it changes lead
// owners.
import React, { useEffect, useState } from 'react';
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch, addDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { db } from '../../lib/firebase';
import type { User } from '../../types';
import { PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';

const CLOSED = new Set(['completed', 'lost_cancelled', 'won', 'lost', 'not_now']);

export const OffboardDialog: React.FC<{ person: User; teammates: User[]; byName: string; byId: string; onClose: () => void }> = ({ person, teammates, byName, byId, onClose }) => {
  const [openLeads, setOpenLeads] = useState<{ id: string; name: string }[] | null>(null);
  const [successor, setSuccessor] = useState('');
  const [busy, setBusy] = useState(false);
  const choices = teammates.filter((t) => t.id !== person.id && t.is_active !== false && !t.invited);

  useEffect(() => {
    void getDocs(query(collection(db, 'leads'), where('owner_id', '==', person.id))).then((snap) =>
      setOpenLeads(snap.docs.filter((d) => !CLOSED.has(String(d.get('status') || ''))).map((d) => ({ id: d.id, name: String(d.get('company_name') || d.get('name') || 'Lead') })))
    );
  }, [person.id]);

  const confirm = async () => {
    const heir = choices.find((c) => c.id === successor);
    if ((openLeads?.length || 0) > 0 && !heir) { toast.error('Pick who takes over the open leads'); return; }
    setBusy(true);
    try {
      const leads = openLeads || [];
      // Firestore batches hold 500 writes.
      for (let i = 0; i < leads.length; i += 400) {
        const batch = writeBatch(db);
        leads.slice(i, i + 400).forEach((l) => batch.update(doc(db, 'leads', l.id), {
          owner_id: heir!.id, ownerId: heir!.id, sales_person: heir!.name, updated_at: serverTimestamp(),
        }));
        await batch.commit();
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', person.id), { is_active: false, offboarded_at: serverTimestamp(), offboarded_by: byName, leads_moved_to: heir?.id || null });
      await batch.commit();
      await addDoc(collection(db, 'audit_logs'), {
        entity_type: 'user', entity_id: person.id, action: 'permission_change', user_id: byId,
        notes: `${byName} offboarded ${person.name || person.email}; ${leads.length} open lead(s) moved to ${heir?.name || 'nobody'}.`,
        timestamp: serverTimestamp(),
      });
      toast.success(`${person.name || 'Member'} offboarded${leads.length ? `, ${leads.length} lead(s) moved to ${heir!.name}` : ''}`);
      onClose();
    } catch (err: any) {
      toast.error('Could not finish: ' + (err?.message || 'unknown error'));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="offboard-title">
      <div className="w-full max-w-md rounded-card bg-paper p-5 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <h3 id="offboard-title" className="text-base font-bold text-ink">Offboard {person.name || person.email}</h3>
          <button type="button" onClick={onClose} className="text-secondary hover:text-ink" aria-label="Close"><X size={18} /></button>
        </div>
        <ul className="mt-3 space-y-1.5 text-sm text-ink/80">
          <li>• Their sign-in stops working right away.</li>
          <li>• Their notes, chats, quotations and history stay as they are.</li>
          <li>• {openLeads === null ? 'Checking their open leads…' : openLeads.length === 0 ? 'They have no open leads.' : `${openLeads.length} open lead(s) move to the person you pick.`}</li>
        </ul>
        {(openLeads?.length || 0) > 0 && (
          <label className="mt-4 block">
            <span className="text-xs font-semibold text-ink">Give their open leads to</span>
            <select value={successor} onChange={(e) => setSuccessor(e.target.value)} className="mt-1 h-10 w-full rounded-input bg-surface px-3 text-sm text-ink">
              <option value="">Choose a teammate…</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.name || c.email} · {c.role}</option>)}
            </select>
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <QuietButton onClick={onClose}>Cancel</QuietButton>
          <PrimaryButton disabled={busy || openLeads === null} onClick={confirm} className="!bg-error hover:!bg-error/90">Offboard</PrimaryButton>
        </div>
      </div>
    </div>
  );
};
