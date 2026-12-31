// "Phone app" card on My account: install Bill Pro to the Home Screen and
// turn on phone notifications. Android gets a one-tap install; iPhone gets
// the three Safari steps, because Apple only allows installing that way.
import React, { useEffect, useState } from 'react';
import { Smartphone, Bell, BellOff, Share, PlusSquare, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Card, PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';
import {
  canPromptInstall, disablePush, enablePush, getPushState, isIOS, isStandalone,
  onInstallAvailabilityChange, promptInstall, type PushState,
} from '../../services/pushService';

const NOTIFY_KINDS: { id: string; label: string; hint: string }[] = [
  { id: 'lead', label: 'Leads', hint: 'New lead given to you, mentions in notes' },
  { id: 'production', label: 'Production', hint: 'An order you own changes stage' },
  { id: 'attendance', label: 'Attendance & leave', hint: 'Leave approved or sent back' },
  { id: 'vendor', label: 'Vendors', hint: 'A vendor sent their details' },
  { id: 'invoice', label: 'Payments', hint: 'Payment received or overdue' },
  { id: 'system', label: 'Other', hint: 'Everything else' },
];

export const PhoneAppCard: React.FC<{ uid: string }> = ({ uid }) => {
  const [installed, setInstalled] = useState(isStandalone());
  const [canInstall, setCanInstall] = useState(canPromptInstall());
  const [push, setPush] = useState<PushState>('default');
  const [hasToken, setHasToken] = useState(!!localStorage.getItem('billpro_push_token'));
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});

  useEffect(() => onInstallAvailabilityChange(() => { setCanInstall(canPromptInstall()); setInstalled(isStandalone()); }), []);
  useEffect(() => { void getPushState().then(setPush); }, []);
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'private', 'prefs'), (s) => setPrefs((s.get('notify') as Record<string, boolean>) || {})), [uid]);

  const turnOn = async () => {
    setBusy(true);
    try {
      const state = await enablePush(uid);
      setPush(state);
      if (state === 'granted') { setHasToken(true); toast.success('Notifications are on for this phone'); }
      else if (state === 'denied') toast.error('Notifications are blocked. Allow them in your browser or phone settings.');
    } catch (err) {
      console.error(err);
      toast.error('Could not turn on notifications on this device');
    } finally { setBusy(false); }
  };

  const turnOff = async () => {
    setBusy(true);
    try { await disablePush(uid); setHasToken(false); toast.success('Notifications are off for this device'); }
    finally { setBusy(false); }
  };

  const togglePref = (id: string) =>
    setDoc(doc(db, 'users', uid, 'private', 'prefs'), { notify: { ...prefs, [id]: prefs[id] === false } }, { merge: true });

  const ios = isIOS();
  const pushOn = push === 'granted' && hasToken;

  return (
    <Card title="Phone app" subtitle="Install Bill Pro on your phone and get notified when something needs you.">
      <div className="space-y-5">
        {/* Step 1: install */}
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${installed ? 'bg-primary/10 text-primary' : 'bg-well text-secondary'}`}>
            {installed ? <CheckCircle2 size={16} /> : <Smartphone size={16} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{installed ? 'Installed on this device' : '1. Add Bill Pro to your Home Screen'}</p>
            {!installed && (ios ? (
              <ol className="mt-2 space-y-1.5 text-xs text-secondary">
                <li className="flex items-center gap-2">Open this page in <b className="text-ink">Safari</b>.</li>
                <li className="flex items-center gap-2">Tap <Share size={14} className="text-ink" aria-label="Share" /> <b className="text-ink">Share</b> at the bottom.</li>
                <li className="flex items-center gap-2">Tap <PlusSquare size={14} className="text-ink" aria-hidden /> <b className="text-ink">Add to Home Screen</b>, then <b className="text-ink">Add</b>.</li>
                <li>Open Bill Pro from the new icon and come back here to turn on notifications.</li>
              </ol>
            ) : canInstall ? (
              <div className="mt-2"><PrimaryButton onClick={() => void promptInstall().then((ok) => ok && setInstalled(true))}>Install Bill Pro</PrimaryButton></div>
            ) : (
              <p className="mt-1 text-xs text-secondary">Open this page in Chrome on your phone, then use <b className="text-ink">Install app</b> from the ⋮ menu.</p>
            ))}
          </div>
        </div>

        {/* Step 2: notifications */}
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${pushOn ? 'bg-primary/10 text-primary' : 'bg-well text-secondary'}`}>
            {pushOn ? <Bell size={16} /> : <BellOff size={16} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{pushOn ? 'Notifications are on for this device' : '2. Turn on notifications'}</p>
            {push === 'needs-install' && <p className="mt-1 text-xs text-secondary">On iPhone, notifications work only after step 1 (iOS 16.4 or newer).</p>}
            {push === 'unsupported' && <p className="mt-1 text-xs text-secondary">This browser can't show notifications. Use Chrome on Android, or the Home Screen app on iPhone.</p>}
            {push === 'denied' && <p className="mt-1 text-xs text-[#8A5300]">Blocked. Allow notifications for Bill Pro in your phone settings, then come back.</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {(push === 'default' || (push === 'granted' && !hasToken)) && <PrimaryButton disabled={busy} onClick={turnOn}>Turn on notifications</PrimaryButton>}
              {pushOn && <QuietButton disabled={busy} onClick={turnOff}>Turn off on this device</QuietButton>}
            </div>
          </div>
        </div>

        {/* What to be told about */}
        <div className="border-t border-black/[0.06] pt-4">
          <p className="mb-2 text-xs font-semibold text-ink">Notify me about</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {NOTIFY_KINDS.map((k) => {
              const on = prefs[k.id] !== false;
              return (
                <label key={k.id} className="flex cursor-pointer items-start gap-3 rounded-input bg-surface px-3 py-2.5">
                  <input type="checkbox" checked={on} onChange={() => void togglePref(k.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#006766]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{k.label}</span>
                    <span className="block text-xs text-secondary">{k.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
};
