// My account → Gmail: connect your own Gmail so emails you send from Bill Pro
// go out from your address and replies come back to you.
import React, { useEffect, useState } from 'react';
import { Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { doc, onSnapshot } from 'firebase/firestore';
import { useSearchParams } from 'react-router-dom';
import { db } from '../../lib/firebase';
import { Card, PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';
import { disconnectGmail, startGmailConnect } from '../../services/gmailService';
import { askConfirm } from '../../lib/askConfirm';

const RESULT: Record<string, [string, 'ok' | 'err']> = {
  connected: ['Gmail connected. Emails you send from Bill Pro now go from your Gmail.', 'ok'],
  cancelled: ['Gmail was not connected.', 'err'],
  expired: ['That took too long. Try Connect Gmail again.', 'err'],
  no_refresh: ['Google did not give lasting access. Try again and allow access.', 'err'],
  no_send_permission: ['Tick "Send email on your behalf" on Google\'s screen, then try again.', 'err'],
  error: ['Could not connect Gmail. Try again in a minute.', 'err'],
};

export const GmailCard: React.FC<{ uid: string }> = ({ uid }) => {
  const [state, setState] = useState<{ connected?: boolean; email?: string; needs_reconnect?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [params, setParams] = useSearchParams();

  useEffect(() => onSnapshot(doc(db, 'users', uid, 'private', 'gmail'), (s) => setState((s.data() as typeof state) || {}), () => setState({})), [uid]);

  useEffect(() => {
    const r = params.get('gmail');
    if (!r || !RESULT[r]) return;
    const [msg, tone] = RESULT[r];
    if (tone === 'ok') toast.success(msg); else toast.error(msg);
    params.delete('gmail');
    setParams(params, { replace: true });
  }, [params, setParams]);

  const connect = async () => {
    setBusy(true);
    try { await startGmailConnect(); }
    catch (err: any) { toast.error(err?.message?.includes('secret') || err?.code === 'functions/internal' ? 'Gmail sending is not set up yet. Ask the admin.' : 'Could not start Gmail connect'); setBusy(false); }
  };

  const disconnect = async () => {
    if (!await askConfirm('Disconnect your Gmail? Bill Pro will stop sending emails from it.')) return;
    setBusy(true);
    try { await disconnectGmail(); toast.success('Gmail disconnected'); } finally { setBusy(false); }
  };

  const connected = !!state?.connected;
  return (
    <Card
      title="Gmail"
      subtitle="Quotations, invoices and follow-ups you email go from your own Gmail."
      action={connected
        ? <QuietButton disabled={busy} onClick={disconnect}>Disconnect</QuietButton>
        : guide ? undefined : <PrimaryButton disabled={busy || state === null} onClick={() => setGuide(true)}><Mail size={14} aria-hidden /> Connect Gmail</PrimaryButton>}
    >
      {guide && !connected && (
        <div className="mb-4 space-y-3 rounded-input bg-surface p-4" role="region" aria-label="What you will see on Google">
          <p className="text-sm font-bold text-ink">What you'll see on Google</p>
          <ol className="space-y-2.5 text-sm text-ink">
            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">1</span><span>Choose your Gmail account.</span></li>
            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">2</span>
              <span>If Google says <b>"Google hasn't verified this app"</b>, that's normal. Bill Pro is our own company app. Tap <b>Advanced</b>, then <b>Go to Bill Pro (unsafe)</b>.</span></li>
            <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">3</span>
              <span>Tick <b>Send email on your behalf</b> and press <b>Continue</b>. You come back here automatically.</span></li>
          </ol>
          <p className="text-xs text-secondary" lang="ta">"Google hasn't verified this app" வந்தா பயப்பட வேண்டாம்: Advanced → Go to Bill Pro (unsafe) → டிக் பண்ணி Continue அழுத்துங்க.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <QuietButton disabled={busy} onClick={() => setGuide(false)}>Cancel</QuietButton>
            <PrimaryButton disabled={busy} onClick={connect}>{busy ? 'Opening Google…' : 'Continue to Google'}</PrimaryButton>
          </div>
        </div>
      )}
      {connected ? (
        <p className="flex items-center gap-2 text-sm text-ink"><CheckCircle2 size={16} className="shrink-0 text-primary" /> Sending as <b className="[overflow-wrap:anywhere]">{state?.email}</b></p>
      ) : state?.needs_reconnect ? (
        <p className="flex items-center gap-2 text-sm text-[#8A5300]"><AlertTriangle size={16} className="shrink-0" /> Your Gmail connection expired. Connect again.</p>
      ) : (
        <ul className="space-y-1 text-xs text-secondary">
          <li>• Google asks you to allow <b className="text-ink">Send email on your behalf</b>. Bill Pro never reads your inbox.</li>
          <li>• Every email is sent only when you press Send, and is noted on the lead's history.</li>
          <li>• You can disconnect any time here or in your Google account.</li>
        </ul>
      )}
    </Card>
  );
};
