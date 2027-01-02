// Dev-only preview of the follow-up reminder popup (no login, no writes).
import { AlarmView } from '../../components/CRM/ActiveAlarmModal';

const noop = () => undefined;
const later = async () => undefined;
const routine = { id: 'r', lead_id: 'pipeline', priority: 'urgent', stage_name: 'Follow-up window', author_name: 'Sales team reminder', content: '⏰ Daily Client Follow-up Time (10:00 AM – 10:30 AM): Please message and follow up with clients on pending enquiries, sent quotations, and design mockups.' };
const lead = { id: 'l', lead_id: 'x', lead_name: 'TEST – Vaiyapuri Matriculation Higher Secondary School Annual Day', priority: 'normal', stage_name: 'Quotation sent', company: 'Vaiyapuri Educational Trust', phone: '+91 98765 43210', author_name: 'Niranjana', content: 'Call back about 132 trophies — asked for gold foil price.', tagged_users: [{ id: 'a', name: 'Yogesh' }, { id: 'b', name: 'Aleksandra Wiśniewska' }] };

export default function AlarmPreview() {
  const which = new URLSearchParams(location.search).get('n') === 'lead' ? lead : routine;
  return (
    <div className="min-h-screen bg-surface p-6">
      <p className="text-sm text-secondary">Page behind the popup</p>
      <AlarmView
        note={which as never}
        triggeredAlarmsQueue={[which, which, which] as never}
        isAlarmAudioPlaying
        muteAlarmSound={noop} dismissAlarm={noop} snoozeAlarm={later} completeAlarm={later}
      />
    </div>
  );
}
