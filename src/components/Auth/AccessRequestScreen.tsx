// What someone sees after signing up, until an admin approves them.
// They tell us who they are; the request shows up for admins to approve.
import { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Clock, LogOut, ShieldCheck, XCircle } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';

const GMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanPhone(v: string) {
  const digits = v.replace(/\D/g, '');
  return digits.length === 10 ? `+91${digits}` : digits.length === 12 && digits.startsWith('91') ? `+${digits}` : v.trim();
}

export default function AccessRequestScreen() {
  const { user, dbUser, logout } = useAuth();
  const signedInEmail = (user?.email || dbUser?.email || '').toLowerCase();
  const [name, setName] = useState(dbUser?.name && !dbUser.name.startsWith('+') ? dbUser.name : user?.displayName || '');
  const [phone, setPhone] = useState(dbUser?.phone || user?.phoneNumber || '');
  const [personal, setPersonal] = useState(dbUser?.personal_email || signedInEmail);
  const [company, setCompany] = useState(dbUser?.company_email || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const status = dbUser?.access_status;
  const sent = status === 'pending';
  const declined = status === 'declined' || status === 'removed';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = cleanPhone(phone);
    if (name.trim().length < 2) return setError('Please enter your full name.');
    if (p.replace(/\D/g, '').length < 10) return setError('Please enter a 10-digit mobile number.');
    if (!GMAIL.test(personal.trim())) return setError('Please enter your personal email.');
    if (company.trim() && !GMAIL.test(company.trim())) return setError('The company email doesn’t look right.');
    if (!user) return;
    setError('');
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        name: name.trim(),
        phone: p,
        personal_email: personal.trim().toLowerCase(),
        company_email: company.trim().toLowerCase(),
        access_status: 'pending',
        requested_at: serverTimestamp(),
      });
    } catch {
      setError('Could not send your request. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-card bg-paper p-6 shadow-card sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            {declined ? <XCircle size={22} /> : sent ? <Clock size={22} /> : <ShieldCheck size={22} />}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-primary-dark">
              {declined ? 'No access' : sent ? 'Waiting for approval' : 'Ask to join Bill Pro'}
            </h1>
            <p className="truncate text-sm text-secondary" title={signedInEmail || user?.phoneNumber || ''}>
              Signed in as {signedInEmail || user?.phoneNumber}
            </p>
          </div>
        </div>

        {declined ? (
          <p className="text-sm leading-relaxed text-secondary">
            This account doesn’t have access to Bill Pro. If you think this is a mistake, please speak to the admin.
          </p>
        ) : sent ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-secondary">
              Your request has gone to the admin. This page opens the app by itself as soon as you’re approved, so you can keep it open.
            </p>
            <dl className="space-y-2 rounded-card bg-well p-4 text-sm">
              {[
                ['Name', dbUser?.name],
                ['Mobile', dbUser?.phone],
                ['Personal email', dbUser?.personal_email],
                ['Company email', dbUser?.company_email || '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-secondary">{k}</dt>
                  <dd className="min-w-0 text-right font-medium text-ink [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm leading-relaxed text-secondary">
              Tell us who you are. The admin will check and give you access to your team’s work.
            </p>
            {[
              { label: 'Full name', value: name, set: setName, type: 'text', auto: 'name', required: true },
              { label: 'Mobile number', value: phone, set: setPhone, type: 'tel', auto: 'tel', required: true },
              { label: 'Personal email', value: personal, set: setPersonal, type: 'email', auto: 'email', required: true },
              { label: 'Company email (if you have one)', value: company, set: setCompany, type: 'email', auto: 'off', required: false },
            ].map((f) => (
              <label key={f.label} className="block">
                <span className="mb-1 block text-xs font-semibold text-secondary">{f.label}</span>
                <input
                  type={f.type}
                  value={f.value}
                  autoComplete={f.auto}
                  required={f.required}
                  onChange={(e) => f.set(e.target.value)}
                  className="w-full rounded-input border border-black/10 bg-well px-3 py-2.5 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </label>
            ))}
            {error && <p className="text-sm font-medium text-error">{error}</p>}
            <button type="submit" disabled={saving} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-btn bg-primary px-4 text-sm font-semibold text-white transition-transform hover:bg-primary-dark active:scale-[0.97] w-full disabled:opacity-60">
              {saving ? 'Sending…' : 'Send request'}
            </button>
          </form>
        )}

        <button onClick={logout} className="mt-5 inline-flex w-full items-center justify-center gap-2 text-sm font-medium text-secondary hover:text-primary-dark">
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </div>
  );
}
