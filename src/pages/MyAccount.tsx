// My account: everything about the signed-in person in one place.
// Phone app, notifications, Gmail, profile and my own pay.
import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_META, normalizeRole } from '../config/roleAccess';
import { PhoneAppCard } from '../components/Team/PhoneAppCard';
import { GmailCard } from '../components/Team/GmailCard';
import { MyPayCard } from '../components/Team/MyPayCard';
import { Card, FactList } from '../components/CRM/LeadWorkTabs';

function reloadLatest() {
  if ('caches' in window) void caches.keys().then((names) => names.forEach((n) => void caches.delete(n)));
  window.location.href = `${window.location.origin}${window.location.pathname}?reload=${Date.now()}`;
}

export default function MyAccount() {
  const { user, dbUser } = useAuth();
  if (!user) return null;
  const role = ROLE_META[normalizeRole(dbUser?.role)];
  const name = dbUser?.name || user.displayName || user.email || 'You';

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-secondary">My account</p>
        <h1 className="text-2xl font-bold text-ink [overflow-wrap:anywhere]">{name}</h1>
        <p className="text-sm text-secondary">{role.label}{dbUser?.department ? ` · ${dbUser.department}` : ''}</p>
      </header>

      <PhoneAppCard uid={user.uid} />

      <GmailCard uid={user.uid} />

      <Card title="About you" subtitle="HR keeps these up to date. Ask HR to change anything here.">
        <FactList
          facts={[
            { label: 'Email', value: dbUser?.email || user.email || undefined },
            { label: 'Phone', value: dbUser?.phone },
            { label: 'Role', value: role.label },
            { label: 'Department', value: dbUser?.department },
            { label: 'Designation', value: dbUser?.designation },
            { label: 'Joined', value: dbUser?.joined_date },
          ]}
        />
      </Card>

      <MyPayCard uid={user.uid} />

      <Card title="App version" subtitle="If something looks old or stuck, load the newest version of Bill Pro.">
        <button type="button" onClick={reloadLatest} className="h-10 rounded-btn bg-surface px-4 text-sm font-semibold text-ink transition-transform active:scale-[0.97]">Load the latest version</button>
      </Card>
    </div>
  );
}
