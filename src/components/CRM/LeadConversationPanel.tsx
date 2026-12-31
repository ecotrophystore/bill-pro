import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { MessageSquare, RefreshCw, Paperclip, User, Sparkles, Bot } from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  fetchAllSessions,
  fetchMessagesForContact,
  type ChatMessage
} from '../../services/whatsappMultiSessionService';
import {
  fromSavedMessage,
  fromWhatsAppWebMessage,
  mergeLeadConversation,
  phoneVariants,
  whoseTurn,
  leadChatWindow,
  splitByWindow,
  type LeadChatLine
} from '../../utils/leadConversation';

interface Props {
  leadName: string;
  phone?: string;
  /** Messages already loaded by the page (messages where leadId == this lead). */
  savedByLead: any[];
  /** The reply box, rendered under the thread. */
  composer?: React.ReactNode;
  /** When the lead was opened, and whether / when it closed (ms). */
  createdAt?: number;
  closedAt?: number;
  open?: boolean;
}

const PLATFORM_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  facebook_messenger: 'Messenger',
  facebook_lead_ad: 'Lead Ad',
  instagram: 'Instagram'
};

const REFRESH_MS = 20_000;
// Long WhatsApp histories run into thousands of lines; show the latest first.
const PAGE = 200;

const MEDIA_LABEL: Record<string, string> = {
  image: 'Photo',
  video: 'Video',
  audio: 'Voice note',
  document: 'Document',
  sticker: 'Sticker',
  media: 'Attachment'
};

/** "Dr. K. Ramesh Kumar" -> "Ramesh": the name a salesperson would say. */
function callName(full: string) {
  const words = (full || '').trim().split(/\s+/).filter(Boolean);
  return words.find((w) => w.replace(/\./g, '').length > 2 && !w.endsWith('.')) || words[0] || 'Customer';
}

function timeOfDay(ms: number) {
  return new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function dayLabel(ms: number) {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function ago(ms: number) {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * The whole conversation with a lead: what the customer wrote and what we
 * replied, from saved messages and (when it is running on this computer) the
 * WhatsApp Web service, merged into one thread.
 */
export const LeadConversationPanel: React.FC<Props> = ({ leadName, phone, savedByLead, composer, createdAt, closedAt, open = true }) => {
  const [savedByPhone, setSavedByPhone] = useState<any[]>([]);
  const [webMessages, setWebMessages] = useState<ChatMessage[]>([]);
  const [webState, setWebState] = useState<'checking' | 'on' | 'off'>('checking');
  const [refreshing, setRefreshing] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [showOtherOrders, setShowOtherOrders] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const variantsKey = phoneVariants(phone).join('|');

  // Messages saved under this phone number before (or without) a lead link.
  useEffect(() => {
    const variants = variantsKey ? variantsKey.split('|') : [];
    if (!db || variants.length === 0) {
      setSavedByPhone([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'messages'), where('senderPhone', 'in', variants)),
      (snap) => setSavedByPhone(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setSavedByPhone([])
    );
  }, [variantsKey]);

  // Full two-way history from WhatsApp Web, when the local service runs.
  const loadWebHistory = async () => {
    const digits = (phone || '').replace(/\D/g, '');
    if (!digits) {
      setWebState('off');
      return;
    }
    setRefreshing(true);
    try {
      const sessions = (await fetchAllSessions()).filter((s) => s.status === 'connected');
      if (sessions.length === 0) {
        setWebState('off');
        return;
      }
      const target = digits.length === 10 ? `91${digits}` : digits;
      const results = await Promise.all(sessions.map((s) => fetchMessagesForContact(s.id, target)));
      setWebMessages(results.flatMap((r) => r.messages || []));
      setWebState('on');
    } catch {
      setWebState('off');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadWebHistory();
    const timer = window.setInterval(loadWebHistory, REFRESH_MS);
    const onFocus = () => loadWebHistory();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);

  const allLines = useMemo(
    () =>
      mergeLeadConversation(
        savedByLead.map(fromSavedMessage),
        savedByPhone.map(fromSavedMessage),
        webMessages.map(fromWhatsAppWebMessage)
      ),
    [savedByLead, savedByPhone, webMessages]
  );
  // Only this lead's period: a repeat customer's other orders stay out unless asked for.
  const period = useMemo(
    () => splitByWindow(allLines, leadChatWindow({ createdAt, closedAt, open })),
    [allLines, createdAt, closedAt, open]
  );
  const lines = showOtherOrders ? allLines : period.inside;
  const otherCount = period.before + period.after;
  const turn = whoseTurn(lines);
  const counts = useMemo(
    () => ({
      theirs: lines.filter((l) => l.direction === 'inbound').length,
      ai: lines.filter((l) => l.direction === 'outbound' && l.sentBy === 'ai').length,
      ours: lines.filter((l) => l.direction === 'outbound').length
    }),
    [lines]
  );

  // Keep the newest message in view, unless the user scrolled up to read.
  useEffect(() => {
    const el = threadRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  const visible = lines.length > shown ? lines.slice(-shown) : lines;
  const hidden = lines.length - visible.length;
  const firstName = callName(leadName);

  return (
    <section className="rounded-card bg-paper shadow-card overflow-hidden" aria-label={`Conversation with ${leadName}`}>
      {/* Whose move it is: the one thing a salesperson needs first. */}
      <header className="flex items-center justify-between gap-3 px-5 py-4 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink tracking-tight">Conversation with {leadName}</h2>
          <p className="text-xs text-secondary mt-0.5 tabular-nums">
            {lines.length === 0
              ? 'No messages yet'
              : `${counts.theirs} from ${firstName} · ${counts.ours} from us${counts.ai ? ` (${counts.ai} by AI)` : ''}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!open && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-well text-secondary px-3 py-1.5 text-xs font-bold">
              Closed lead · chat until it closed
            </span>
          )}
          {open && turn.waitingOn === 'us' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 text-[#8A5300] px-3 py-1.5 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-warning" aria-hidden />
              {firstName} is waiting for our reply{turn.sinceMs ? ` · ${ago(turn.sinceMs)}` : ''}
            </span>
          )}
          {open && turn.waitingOn === 'customer' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary-dark px-3 py-1.5 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />
              We replied · waiting for {firstName}{turn.sinceMs ? ` · ${ago(turn.sinceMs)}` : ''}
            </span>
          )}
          <button
            type="button"
            onClick={loadWebHistory}
            disabled={refreshing}
            className="h-9 w-9 inline-flex items-center justify-center rounded-full text-secondary hover:text-primary-dark hover:bg-well transition-colors disabled:opacity-50"
            title="Refresh chat"
            aria-label="Refresh chat"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </header>
      {lines.length > 0 && <SenderLegend />}

      {/* The thread sits in a slightly deeper "well", like the pipeline board. */}
      <div
        ref={threadRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="bg-well max-h-[520px] min-h-[220px] overflow-y-auto px-4 py-5"
      >
        {lines.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center gap-2 px-6">
            <MessageSquare size={28} className="text-secondary/50" aria-hidden />
            <p className="text-sm font-semibold text-ink">No messages with {firstName} yet</p>
            <p className="text-xs text-secondary max-w-sm">
              {webState === 'off'
                ? 'Messages appear here once WhatsApp is connected on this computer, or when they come in through WhatsApp, Instagram or Facebook.'
                : 'Send the first message below.'}
            </p>
          </div>
        ) : (
          <>
            {hidden > 0 && (
              <div className="flex justify-center mb-4">
                <button
                  type="button"
                  onClick={() => {
                    stickToBottom.current = false;
                    setShown((n) => n + PAGE);
                  }}
                  className="rounded-full bg-paper px-4 py-2 text-xs font-semibold text-primary-dark shadow-card hover:bg-surface transition-colors tabular-nums"
                >
                  Show {Math.min(PAGE, hidden)} earlier messages
                </button>
              </div>
            )}
            <ol className="flex flex-col">
              {visible.map((line, i) => (
                <ChatRow key={line.id} line={line} prev={visible[i - 1]} customerName={leadName || 'Customer'} />
              ))}
            </ol>
          </>
        )}
      </div>

      {otherCount > 0 && (
        <div className="px-5 pt-3">
          <button
            type="button"
            onClick={() => setShowOtherOrders((v) => !v)}
            className="text-xs font-semibold text-primary-dark hover:underline tabular-nums"
          >
            {showOtherOrders
              ? 'Show only this lead\'s chat'
              : `${otherCount} message${otherCount === 1 ? '' : 's'} from other orders hidden · show`}
          </button>
        </div>
      )}

      {webState === 'off' && lines.length > 0 && (
        <p className="px-5 pt-3 text-[11px] text-secondary">
          Showing saved messages. Connect WhatsApp on this computer to see the full chat.
        </p>
      )}

      {composer && <div className="px-5 py-4">{composer}</div>}
    </section>
  );
};

// Who wrote a message, shown on every group of bubbles.
const SENDER_STYLE = {
  customer: { label: 'Customer', bubble: 'bg-paper rounded-bl-md', tag: 'text-tertiary', Icon: User },
  team: { label: 'Our team', bubble: 'bg-[#DDEBE3] rounded-br-md', tag: 'text-primary-dark', Icon: User },
  ai: { label: 'AI reply', bubble: 'bg-[#E4ECF0] rounded-br-md ring-1 ring-inset ring-[#5B7F95]/30', tag: 'text-[#3D6178]', Icon: Sparkles },
  automation: { label: 'Automatic message', bubble: 'bg-[#EFE6D8] rounded-br-md ring-1 ring-inset ring-black/[0.06]', tag: 'text-secondary', Icon: Bot }
} as const;

function senderKind(line: LeadChatLine): keyof typeof SENDER_STYLE {
  if (line.direction === 'inbound') return 'customer';
  return line.sentBy === 'ai' ? 'ai' : line.sentBy === 'automation' ? 'automation' : 'team';
}

const ChatRow: React.FC<{ line: LeadChatLine; prev?: LeadChatLine; customerName: string }> = ({ line, prev, customerName }) => {
  const kind = senderKind(line);
  const style = SENDER_STYLE[kind];
  const ours = kind !== 'customer';
  const newDay = line.at && (!prev?.at || new Date(prev.at).toDateString() !== new Date(line.at).toDateString());
  const senderChanged = !prev || senderKind(prev) !== kind || Boolean(newDay);
  const platform = PLATFORM_LABEL[line.platform] || line.platform;
  const Icon = style.Icon;

  return (
    <>
      {newDay && (
        <li className="flex justify-center my-4 first:mt-0" aria-hidden>
          <span className="rounded-full bg-paper/80 px-3 py-1 text-[11px] font-semibold text-secondary tracking-wide">
            {dayLabel(line.at)}
          </span>
        </li>
      )}
      <li className={`flex ${ours ? 'justify-end' : 'justify-start'} ${senderChanged ? 'mt-4' : 'mt-1'} first:mt-0`}>
        <div className={`max-w-[78%] rounded-2xl px-3.5 py-2 shadow-card text-ink ${style.bubble}`}>
          {senderChanged && (
            <p className={`flex items-center gap-1 text-[11px] font-bold mb-0.5 ${style.tag}`}>
              <Icon size={11} aria-hidden className="shrink-0" />
              <span className="[overflow-wrap:anywhere]">
                {kind === 'customer' ? `${line.senderName || customerName} · Customer` : style.label}
              </span>
              {platform !== 'WhatsApp' && <span className="font-semibold text-secondary"> · {platform}</span>}
            </p>
          )}
          {line.mediaType && (
            <p className="flex items-center gap-1 text-xs text-secondary mb-0.5">
              <Paperclip size={12} aria-hidden /> {MEDIA_LABEL[line.mediaType] || 'Attachment'}
            </p>
          )}
          {line.text && <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] [text-wrap:pretty]">{line.text}</p>}
          <p className="text-[10px] text-secondary text-right mt-0.5 tabular-nums">{line.at ? timeOfDay(line.at) : 'sending…'}</p>
        </div>
      </li>
    </>
  );
};

/** Key to the bubble colours, so nobody has to guess who wrote what. */
const SenderLegend: React.FC = () => (
  <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-3 text-[11px] font-semibold text-secondary" aria-label="Who wrote each message">
    {(['customer', 'team', 'ai', 'automation'] as const).map((k) => (
      <li key={k} className="inline-flex items-center gap-1.5">
        <span className={`h-3 w-3 rounded-[4px] outline outline-1 -outline-offset-1 outline-black/15 ${SENDER_STYLE[k].bubble.split(' ').filter((c) => c.startsWith('bg-') || c.startsWith('ring')).join(' ')}`} aria-hidden />
        {k === 'customer' ? 'Customer (left)' : `${SENDER_STYLE[k].label} (right)`}
      </li>
    ))}
  </ul>
);
