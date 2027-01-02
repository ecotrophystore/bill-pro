// The follow-up reminder that pops up when a note's alarm time arrives.
// One calm card: what it's about, who it's for, and three actions.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCircle2, ChevronDown, Clock, ExternalLink, Phone, User, VolumeX, X } from 'lucide-react';
import { useReminderAlarm } from '../../contexts/ReminderAlarmContext';

const SNOOZE = [
  { label: '5 minutes', mins: 5 },
  { label: '15 minutes', mins: 15 },
  { label: '30 minutes', mins: 30 },
  { label: '1 hour', mins: 60 },
  { label: 'Tomorrow, 10 AM', mins: 1440 },
];

const BTN = 'inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-btn px-3 text-sm sm:px-4 font-semibold transition-transform active:scale-[0.97]';

type AlarmApi = ReturnType<typeof useReminderAlarm>;
type AlarmViewProps = Pick<AlarmApi, 'triggeredAlarmsQueue' | 'isAlarmAudioPlaying' | 'muteAlarmSound' | 'dismissAlarm' | 'snoozeAlarm' | 'completeAlarm'> & {
  note: NonNullable<AlarmApi['activeTriggeredAlarm']>;
};

export function ActiveAlarmModal() {
  const api = useReminderAlarm();
  if (!api.activeTriggeredAlarm) return null;
  return <AlarmView {...api} note={api.activeTriggeredAlarm} />;
}

/** The card itself, separate from the alarm state so it can be previewed. */
export function AlarmView({ note, triggeredAlarmsQueue, isAlarmAudioPlaying, muteAlarmSound, dismissAlarm, snoozeAlarm, completeAlarm }: AlarmViewProps) {
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const navigate = useNavigate();

  const urgent = note.priority === 'urgent' || note.priority === 'high';
  const routine = note.lead_id === 'pipeline';
  const more = triggeredAlarmsQueue.length - 1;
  const title = routine ? 'Time for client follow-ups' : note.lead_name || 'Customer follow-up';
  const kicker = routine ? 'Daily follow-up · 10:00–10:30 AM' : 'Follow-up reminder';
  const facts = [
    note.stage_name && { k: 'Stage', v: note.stage_name },
    note.company && { k: 'Company', v: note.company },
    note.author_name && { k: 'Set by', v: note.author_name },
  ].filter(Boolean) as { k: string; v: string }[];

  const open = () => {
    muteAlarmSound();
    dismissAlarm();
    navigate(routine ? '/pipeline' : `/leads/${note.lead_id}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 animate-fade-in sm:items-center sm:p-4" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title">
      <div className="relative w-full max-w-md rounded-t-card bg-paper shadow-card-hover animate-scale-up sm:rounded-card">
        <div className={`h-1 rounded-t-card ${urgent ? 'bg-error' : 'bg-primary'}`} aria-hidden />

        <div className="p-5 sm:p-6">
          <header className="flex items-start gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${urgent ? 'bg-error/10 text-error' : 'bg-primary/10 text-primary'}`}>
              <Bell size={20} className={isAlarmAudioPlaying ? 'motion-safe:animate-pulse' : ''} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-secondary">
                <span>{kicker}</span>
                {urgent && <span className="rounded-full bg-error/10 px-2 py-0.5 font-semibold text-error">{note.priority === 'urgent' ? 'Urgent' : 'High priority'}</span>}
                {more > 0 && <span className="rounded-full bg-well px-2 py-0.5 font-semibold tabular-nums text-ink">+{more} more</span>}
              </p>
              <h2 id="alarm-title" className="mt-1 text-xl font-bold leading-tight text-primary-dark [text-wrap:balance]">{title}</h2>
            </div>
            <div className="-mr-2 -mt-1 flex shrink-0">
              {isAlarmAudioPlaying && (
                <button onClick={muteAlarmSound} aria-label="Silence the alarm" title="Silence" className="flex h-10 w-10 items-center justify-center rounded-full text-secondary hover:bg-well hover:text-ink">
                  <VolumeX size={18} />
                </button>
              )}
              <button onClick={dismissAlarm} aria-label="Close" title="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-secondary hover:bg-well hover:text-ink">
                <X size={18} />
              </button>
            </div>
          </header>

          {(facts.length > 0 || note.phone) && (
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {facts.map((f) => (
                <div key={f.k} className="min-w-0">
                  <dt className="text-xs text-secondary">{f.k}</dt>
                  <dd className="truncate font-medium text-ink" title={f.v}>{f.v}</dd>
                </div>
              ))}
              {note.phone && (
                <div className="min-w-0">
                  <dt className="text-xs text-secondary">Phone</dt>
                  <dd><a href={`tel:${note.phone}`} className="inline-flex items-center gap-1 font-medium tabular-nums text-primary hover:underline"><Phone size={13} aria-hidden />{note.phone}</a></dd>
                </div>
              )}
            </dl>
          )}

          {note.content && (
            <p className="mt-4 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-card bg-well p-4 text-sm leading-relaxed text-ink [text-wrap:pretty]">
              {note.content.replace(/^⏰\s*/, '')}
            </p>
          )}

          {note.tagged_users && note.tagged_users.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
              For
              {note.tagged_users.map((u) => (
                <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-well px-2 py-0.5 font-medium text-ink"><User size={11} aria-hidden />{u.name}</span>
              ))}
            </p>
          )}
        </div>

        <footer className="flex items-center gap-1 border-t border-black/5 p-4 sm:px-6">
          <div className="relative">
            <button onClick={() => setSnoozeOpen((o) => !o)} aria-expanded={snoozeOpen} className={`${BTN} text-secondary hover:bg-well hover:text-ink`}>
              <Clock size={16} /> Snooze <ChevronDown size={14} className={`transition-transform ${snoozeOpen ? 'rotate-180' : ''}`} />
            </button>
            {snoozeOpen && (
              <ul className="absolute bottom-full left-0 z-10 mb-2 w-48 origin-bottom-left rounded-card bg-paper p-1.5 shadow-card-hover animate-scale-up">
                {SNOOZE.map((s) => (
                  <li key={s.mins}>
                    <button onClick={() => { setSnoozeOpen(false); snoozeAlarm(s.mins); }} className="flex h-10 w-full items-center rounded-btn px-3 text-left text-sm text-ink hover:bg-well">
                      {s.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="ml-auto flex gap-2">
            <button onClick={completeAlarm} className={`${BTN} bg-well text-ink hover:bg-surface`}>
              <CheckCircle2 size={16} className="text-success" /> Done
            </button>
            <button onClick={open} className={`${BTN} bg-primary text-white hover:bg-primary-dark`}>
              <ExternalLink size={16} /> {routine ? 'Open pipeline' : 'Open lead'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
