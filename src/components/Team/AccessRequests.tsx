// People who signed up and are waiting. An admin (or HR, for non-admin roles)
// picks their team and approves, or declines. Nothing opens until approved.
import { useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Check, UserCheck, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { db } from '../../lib/firebase';
import { ROLE_META } from '../../config/roleAccess';
import type { User, UserRole } from '../../types';
import type { AccessOverrides } from '../../config/accessModules';
import { ApproveSheet } from './ApproveSheet';

function whenAsked(v: unknown): string {
  const d = v && typeof v === 'object' && 'toDate' in v ? (v as { toDate: () => Date }).toDate() : null;
  if (!d) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 60) return `${Math.max(mins, 1)} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function AccessRequests({ people, byName, isAdmin }: { people: User[]; byName: string; isAdmin: boolean }) {
  const [reviewing, setReviewing] = useState<User | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (people.length === 0) return null;

  const decide = async (p: User, approve: boolean, role: UserRole = 'sales', extras: AccessOverrides = {}) => {
    setBusy(p.id);
    try {
      await updateDoc(doc(db, 'users', p.id), approve
        ? { role, is_active: true, access_status: 'approved', email: p.email || p.company_email || p.personal_email || '',
            ...(isAdmin ? { access_overrides: extras } : {}), decided_by: byName, decided_at: serverTimestamp() }
        : { access_status: 'declined', decided_by: byName, decided_at: serverTimestamp() });
      if (approve) {
        await addDoc(collection(db, 'notifications'), {
          user_id: p.id, type: 'team', title: 'Welcome to Bill Pro',
          message: `${byName} added you to the ${ROLE_META[role].label}.`, link: '/', is_read: false, created_at: serverTimestamp(),
        }).catch(() => undefined);
      }
      toast.success(approve ? `${p.name} added to ${ROLE_META[role].label}` : `Declined ${p.name}`);
      setReviewing(null);
    } catch {
      toast.error('Could not save. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-card bg-paper p-5 shadow-card">
      {reviewing && (
        <ApproveSheet
          person={reviewing}
          isAdmin={isAdmin}
          saving={busy === reviewing.id}
          onApprove={(role, extras) => decide(reviewing, true, role, extras)}
          onClose={() => setReviewing(null)}
        />
      )}
      <div className="mb-4 flex items-center gap-2.5">
        <UserCheck size={20} className="text-primary" />
        <h2 className="text-lg font-bold text-primary-dark">Access requests</h2>
        <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-ink">{people.length}</span>
      </div>
      <ul className="divide-y divide-black/5">
        {people.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">
                {p.name} <span className="text-xs font-normal text-secondary">{whenAsked(p.requested_at)}</span>
              </p>
              <p className="text-sm text-secondary [overflow-wrap:anywhere]">
                {[p.phone, p.personal_email, p.company_email].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button disabled={busy === p.id} onClick={() => setReviewing(p)} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-semibold text-white transition-transform hover:bg-primary-dark active:scale-[0.97] disabled:opacity-60">
                <Check size={15} /> Review & approve
              </button>
              <button disabled={busy === p.id} onClick={() => decide(p, false)} aria-label={`Decline ${p.name}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-btn bg-well px-4 text-sm font-semibold text-ink transition-transform hover:bg-surface active:scale-[0.97] disabled:opacity-60">
                <X size={15} /> Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
