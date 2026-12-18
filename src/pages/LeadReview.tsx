import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, Inbox, Loader2, Megaphone, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isAdminUser } from '../utils/leadVisibility';
import {
  dismissReviewEntry,
  recheckExistingLeads,
  reopenReviewEntry,
  restoreRecheckedLead,
  subscribeLeadReviewQueue,
  type LeadReviewEntry
} from '../services/leadReviewQueueService';
import { syncWhatsAppLeadToCrm } from '../services/whatsappCrmSyncService';
import type { AiLeadInsight } from '../services/whatsappMultiSessionService';

type TabKey = 'maybe' | 'promo' | 'recheck';

const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: 'maybe', label: 'Maybe a lead', hint: 'Greetings and chats without sales details yet' },
  { key: 'promo', label: 'Promotions', hint: 'Broadcasts, vendor pitches, shop adverts, forwards' },
  { key: 'recheck', label: 'Old leads to check', hint: 'Existing leads that fail the new rules (hidden from the pipeline)' }
];

function tabOf(entry: LeadReviewEntry): TabKey {
  if (entry.origin === 'recheck') return 'recheck';
  return entry.category === 'promo' ? 'promo' : 'maybe';
}

function timeAgo(ms: number): string {
  if (!ms) return '';
  const diff = Date.now() - ms;
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} h ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day} d ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatPhone(raw: string): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  return d ? `+${d}` : '';
}

function buildInsight(entry: LeadReviewEntry): AiLeadInsight {
  const text = entry.recent_messages.map((m) => m.text).join('\n') || entry.last_message;
  return {
    leadName: entry.insight?.leadName || entry.pushname || entry.name || formatPhone(entry.phone),
    company: entry.insight?.company || '',
    phone: entry.phone,
    email: entry.insight?.email,
    location: entry.insight?.location,
    requirement: entry.insight?.requirement || text,
    quantity: entry.insight?.quantity || '',
    budget: entry.insight?.budget || '',
    trophyType: entry.insight?.trophyType,
    eventName: entry.insight?.eventName,
    eventDate: entry.insight?.eventDate,
    deliveryDate: entry.insight?.deliveryDate,
    urgency: entry.insight?.urgency || 'medium',
    stage: 'new',
    pipelineStage: entry.insight?.pipelineStage,
    isBusinessLead: true,
    suggestedAction: entry.insight?.suggestedAction || 'Reply and collect event, quantity and delivery details',
    suggestedReply: entry.insight?.suggestedReply || '',
    customerContext: text,
    analyzedAt: Date.now()
  };
}

export default function LeadReview() {
  const { dbUser } = useAuth();
  const isAdmin = isAdminUser(dbUser);
  const [entries, setEntries] = useState<LeadReviewEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>('maybe');
  const [busyId, setBusyId] = useState('');
  const [rechecking, setRechecking] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [bulkRunning, setBulkRunning] = useState(false);

  useEffect(() => {
    const unsub = subscribeLeadReviewQueue(
      (rows) => {
        setEntries(rows);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, []);

  const counts = useMemo(() => {
    const c: Record<TabKey, number> = { maybe: 0, promo: 0, recheck: 0 };
    entries.forEach((e) => {
      c[tabOf(e)] += 1;
    });
    return c;
  }, [entries]);

  const visible = useMemo(() => entries.filter((e) => tabOf(e) === tab), [entries, tab]);

  useEffect(() => setConfirmBulk(false), [tab]);

  const undoDismiss = (entry: LeadReviewEntry) =>
    reopenReviewEntry(entry.id)
      .then(() => toast.success('Moved back to the tray'))
      .catch(() => toast.error('Could not undo'));

  const handleLead = async (entry: LeadReviewEntry) => {
    setBusyId(entry.id);
    try {
      if (entry.origin === 'recheck') {
        await restoreRecheckedLead(entry);
        toast.success(`${entry.name} is back in the pipeline`);
        return;
      }
      const outcome = await syncWhatsAppLeadToCrm({
        sessionId: entry.sessionId,
        sessionLabel: entry.sessionLabel,
        sourceWhatsappNumber: entry.sourceWhatsappNumber,
        remoteJid: entry.remoteJid || `${String(entry.phone).replace(/\D/g, '')}@s.whatsapp.net`,
        phone: entry.phone,
        name: entry.name,
        pushname: entry.pushname,
        messageText: entry.last_message,
        insight: buildInsight(entry),
        forceCreate: true,
        triggeredBy: 'manual'
      });
      if (outcome.action === 'skipped') {
        toast.error(outcome.reason || 'Lead was not created');
        return;
      }
      toast.success(`${outcome.leadName} added → ${outcome.stageLabel}`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not create the lead');
    } finally {
      setBusyId('');
    }
  };

  const handleNotLead = async (entry: LeadReviewEntry) => {
    setBusyId(entry.id);
    try {
      await dismissReviewEntry(entry);
      toast(
        (t) => (
          <span className="flex items-center gap-3 text-sm">
            {entry.origin === 'recheck' ? `${entry.name} removed from leads` : `${entry.name} marked not a lead`}
            {entry.origin !== 'recheck' && (
              <button
                type="button"
                className="font-bold text-primary underline"
                onClick={() => {
                  toast.dismiss(t.id);
                  void undoDismiss(entry);
                }}
              >
                Undo
              </button>
            )}
          </span>
        ),
        { duration: 6000 }
      );
    } catch (err: any) {
      toast.error(
        err?.code === 'permission-denied'
          ? 'Only an admin or the lead owner can remove this lead'
          : err?.message || 'Could not update'
      );
    } finally {
      setBusyId('');
    }
  };

  const handleBulkDismiss = async () => {
    if (!confirmBulk) {
      setConfirmBulk(true);
      return;
    }
    setBulkRunning(true);
    let done = 0;
    for (const entry of visible) {
      try {
        await dismissReviewEntry(entry);
        done += 1;
      } catch {
        /* keep going */
      }
    }
    setBulkRunning(false);
    setConfirmBulk(false);
    toast.success(`${done} marked not a lead`);
  };

  const handleRecheck = async () => {
    setRechecking(true);
    try {
      const s = await recheckExistingLeads();
      toast.success(
        s.movedToTray > 0
          ? `Checked ${s.eligible} untouched WhatsApp leads — ${s.movedToTray} moved here for review`
          : `Checked ${s.eligible} untouched WhatsApp leads — all look like real enquiries`,
        { duration: 7000 }
      );
      if (s.movedToTray > 0) setTab('recheck');
    } catch (err: any) {
      toast.error(err?.message || 'Re-check failed');
    } finally {
      setRechecking(false);
    }
  };

  const activeTab = TABS.find((t) => t.key === tab)!;

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-primary-dark">Maybe a lead?</h1>
          <p className="text-secondary mt-1 text-sm max-w-xl">
            WhatsApp chats with no event, trophy need, pricing or location yet. Decide once. If the same person
            later sends those details, they become a lead automatically.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={handleRecheck}
            disabled={rechecking}
            className="inline-flex items-center gap-2 self-start md:self-auto rounded-btn border border-shadow-darker/40 bg-surface px-4 py-2 text-sm font-bold text-primary-dark hover:border-primary/40 disabled:opacity-60"
            title="Run the new rules over untouched WhatsApp leads; ones that fail come here, hidden from the pipeline"
          >
            {rechecking ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Re-check old leads
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-shadow-darker/40">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-bold transition-colors ${
                tab === t.key
                  ? 'border-primary text-primary-dark'
                  : 'border-transparent text-secondary hover:text-primary-dark'
              }`}
            >
              {t.label}
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-[11px] ${
                  tab === t.key ? 'bg-primary text-white' : 'bg-shadow-darker/60 text-secondary'
                }`}
              >
                {counts[t.key]}
              </span>
            </button>
          ))}
        </div>
        {visible.length > 1 && tab !== 'recheck' && (
          <button
            type="button"
            onClick={handleBulkDismiss}
            disabled={bulkRunning}
            onBlur={() => setConfirmBulk(false)}
            className={`mb-2 inline-flex items-center gap-1.5 rounded-btn px-3 py-1.5 text-xs font-bold transition-colors ${
              confirmBulk
                ? 'bg-error text-white'
                : 'text-secondary hover:text-error'
            }`}
          >
            {bulkRunning ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
            {confirmBulk ? `Confirm: mark all ${visible.length} not a lead` : 'Mark all not a lead'}
          </button>
        )}
      </div>

      <p className="text-xs text-secondary -mt-3">{activeTab.hint}</p>

      {loading ? (
        <div className="flex items-center gap-2 text-secondary text-sm py-10 justify-center">
          <Loader2 size={16} className="animate-spin" /> Loading…
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-card border border-dashed border-shadow-dark/60 py-14 text-center">
          {tab === 'promo' ? (
            <Megaphone className="mx-auto text-secondary/60" size={28} />
          ) : (
            <Inbox className="mx-auto text-secondary/60" size={28} />
          )}
          <p className="mt-3 font-bold text-primary-dark">Nothing to review</p>
          <p className="text-sm text-secondary mt-1">
            {tab === 'recheck'
              ? isAdmin
                ? 'Use “Re-check old leads” to scan existing WhatsApp leads with the new rules.'
                : 'An admin can re-check old leads from here.'
              : 'New chats that need a decision will show up here.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((entry) => {
            const busy = busyId === entry.id;
            const messages = entry.recent_messages.slice(-3);
            return (
              <li
                key={entry.id}
                className="rounded-card border border-shadow-dark/50 bg-white/60 p-4 sm:p-5 transition-colors hover:border-primary/30"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-extrabold text-primary-dark truncate">
                        {entry.origin === 'recheck' && entry.lead_id ? (
                          <Link to={`/leads/${entry.lead_id}`} className="hover:text-primary">
                            {entry.name}
                          </Link>
                        ) : (
                          entry.name
                        )}
                      </span>
                      {entry.phone && entry.name !== formatPhone(entry.phone) && (
                        <span className="text-xs text-secondary tabular-nums">{formatPhone(entry.phone)}</span>
                      )}
                      <span className="text-xs text-secondary/80">
                        {timeAgo(entry.last_message_at)}
                        {entry.sessionLabel ? ` · ${entry.sessionLabel}` : ''}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {(messages.length ? messages : [{ text: entry.last_message, at: entry.last_message_at }]).map(
                        (m, i) => (
                          <p
                            key={`${m.at}_${i}`}
                            className="w-fit max-w-full rounded-input bg-surface px-3 py-1.5 text-sm text-primary-dark/90 whitespace-pre-line line-clamp-3 break-words"
                          >
                            {m.text || <span className="italic text-secondary">No text</span>}
                          </p>
                        )
                      )}
                    </div>

                    <p className="mt-2.5 text-xs text-secondary">
                      <span className="font-semibold text-tertiary">Why here:</span> {entry.reason}
                    </p>
                  </div>

                  <div className="flex shrink-0 gap-2 sm:flex-col sm:items-stretch sm:w-40">
                    <button
                      type="button"
                      onClick={() => handleLead(entry)}
                      disabled={busy}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-btn bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-60"
                    >
                      {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                      {entry.origin === 'recheck' ? 'Keep as lead' : 'Lead'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNotLead(entry)}
                      disabled={busy}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-btn border border-shadow-darker/60 px-4 py-2 text-sm font-bold text-secondary hover:border-error/40 hover:text-error disabled:opacity-60"
                    >
                      <X size={15} />
                      {entry.origin === 'recheck' ? 'Remove lead' : 'Not a lead'}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
