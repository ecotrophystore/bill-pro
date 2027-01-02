// Dev-only preview of sign-up approval with sample data (no login, no writes).
import { useState } from 'react';
import { AccessRequests } from '../../components/Team/AccessRequests';
import { ApproveSheet } from '../../components/Team/ApproveSheet';
import AccessRequestScreen from '../../components/Auth/AccessRequestScreen';
import type { User } from '../../types';

const ago = (m: number) => ({ toDate: () => new Date(Date.now() - m * 60000) });
const people = [
  { id: 'a', name: 'TEST Priya', phone: '+919876543210', personal_email: 'priya.test@gmail.com', company_email: '', role: 'user', is_active: true, email: '', access_status: 'pending', requested_at: ago(4) },
  { id: 'b', name: 'TEST Aleksandra Wiśniewska-Kowalczyk', phone: '+919000000001', personal_email: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com', company_email: 'aleksandra.w@ecotrophy-innovations-private-limited.example.com', role: 'user', is_active: true, email: '', access_status: 'pending', requested_at: ago(60 * 30) },
  { id: 'c', name: 'Jo', phone: '+919000000002', personal_email: 'jo@x.co', role: 'user', is_active: true, email: '', access_status: 'pending', requested_at: ago(60 * 24 * 5) },
] as unknown as User[];

export default function AccessPreview() {
  const view = new URLSearchParams(location.search).get('view') || 'list';
  const [open, setOpen] = useState(view === 'sheet');
  if (view === 'signup') return <AccessRequestScreen />;
  return (
    <div className="min-h-screen bg-surface">
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <h1 className="text-xl font-bold text-ink">Access approval preview (dev only)</h1>
        <AccessRequests people={people} byName="TEST Admin" isAdmin />
        {open && <ApproveSheet person={people[1]} isAdmin saving={false} onApprove={() => setOpen(false)} onClose={() => setOpen(false)} />}
      </div>
    </div>
  );
}
