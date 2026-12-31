// DEV ONLY: renders the lead record layout with demo and worst-case data so
// it can be checked without logging in. Route exists only in development.
import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LeadRecordHeader, LeadStagePath, LeadSidebar } from '../../components/CRM/LeadRecordLayout';
import { LeadConversationPanel } from '../../components/CRM/LeadConversationPanel';

const STAGES = [
  ['new_enquiry', 'New Enquiry'], ['requirement_collection', 'Requirement'], ['design_stage', 'Design'],
  ['quotation_sent', 'Quotation Sent'], ['advance_payment', 'Advance Paid'], ['production', 'Production'],
  ['dispatch', 'Dispatch'], ['completed', 'Completed'], ['lost_cancelled', 'Lost / Cancelled'], ['not_now', 'Not Now']
].map(([id, label]) => ({ id, label }));

const now = Date.now();
const H = 3_600_000;

const DATA = {
  demo: {
    name: 'Praveen Kumar', company: 'Vignan University', value: '₹2,05,000', qty: '200 pcs', owner: 'Sathya',
    phone: '8143143501', delivery: '2027-01-10', stage: 'quotation_sent',
    requirement: 'Annual day trophies, 150 large and 50 small, with university logo.',
    follow: { date: '2027-01-02', reason: 'Confirm design and advance', overdue: false },
    messages: [
      { id: '1', direction: 'inbound', content: 'Hi, need 200 trophies for annual day', created_at: now - 30 * H },
      { id: '2', direction: 'outbound', content: 'Sure sir, sharing our catalogue now.', created_at: now - 29 * H },
      { id: '2b', direction: 'outbound', triggeredBy: 'stage_change', content: 'Hi Praveen, your enquiry is now in "Requirement" stage. – EcoTrophy', created_at: now - 28 * H },
      { id: '3', direction: 'inbound', senderName: 'Praveen Kumar', content: 'Price for 150 big and 50 small?', created_at: now - 3 * H },
      { id: '4', direction: 'outbound', sentBy: 'ai', content: 'Sir, 150 large at ₹900 and 50 small at ₹1,200. Shall I send the quotation?', created_at: now - 2 * H }
    ],
    quotes: [{ id: 'q1', label: 'QT/26-27/0112', amount: '₹2,05,000', href: '#' }]
  },
  worst: {
    name: 'Dr. K. Aleksandra Wiśniewska-Kowalczyk Venkataraghavan', company: 'Sri Venkateswara College of Engineering and Technology (Autonomous), Chittoor District',
    value: '₹12,45,67,890', qty: '12,500 pcs', owner: 'Unassigned', phone: '+91 81431 43501 / 98765 43210', delivery: '—',
    stage: 'not_now',
    requirement: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789?usp=sharing please check all designs attached and quote for every item including engraving, gift boxes, shipping to 14 campuses across Andhra Pradesh and Telangana before the 26th',
    follow: { date: '2026-12-01', reason: 'Called 4 times, no answer. Principal asked to call after exams; also check if GST invoice in trust name', overdue: true },
    messages: [
      { id: 'w1', direction: 'inbound', content: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789?usp=sharing', created_at: now - 50 * 24 * H },
      { id: 'w2', direction: 'outbound', content: 'ok', created_at: now - 49 * 24 * H },
      { id: 'w3', direction: 'inbound', type: 'image', mediaType: 'image', content: '', created_at: now - 2 * H }
    ],
    quotes: Array.from({ length: 7 }, (_, i) => ({ id: `q${i}`, label: `QT/26-27/01${10 + i}-REVISED-FINAL-v${i + 2}`, amount: '₹12,45,67,890', href: '#' }))
  }
} as const;

export default function LeadLayoutPreview() {
  const [params, setParams] = useSearchParams();
  const mode = (params.get('data') === 'worst' ? 'worst' : 'demo') as keyof typeof DATA;
  const d = DATA[mode];
  const [stage, setStage] = useState<string>(d.stage);
  return (
    <div className="min-h-screen bg-surface p-4 sm:p-6">
      <div className="space-y-4 max-w-7xl mx-auto">
        <LeadRecordHeader
          name={d.name} company={d.company} pipelineName="10K+ Orders" createdLabel="24 Dec 2026" phone={d.phone}
          onOpenChat={() => {}}
          highlights={[
            { label: 'Stage', value: STAGES.find((s) => s.id === stage)?.label },
            { label: 'Order value', value: d.value }, { label: 'Quantity', value: d.qty },
            { label: 'Delivery', value: d.delivery }, { label: 'Owner', value: d.owner }, { label: 'Phone', value: d.phone }
          ]}
          actions={<span className="inline-flex h-9 items-center rounded-btn bg-primary px-4 text-xs font-bold text-white">Create quotation</span>}
        />
        <LeadStagePath stages={STAGES} currentId={stage} onSelect={setStage}
          guidance={{ objective: 'Follow up on the quotation within 24 hours and handle price questions.', next: 'Call to confirm quantity and design.' }} />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
          <LeadConversationPanel leadName={d.name} phone={undefined} savedByLead={d.messages as any} open={!['not_now', 'completed', 'lost_cancelled'].includes(stage)} />
          <LeadSidebar
            followUp={d.follow} onOpenNotes={() => {}} onEditDetails={() => {}}
            requirement={d.requirement} qualification="Qualified" suggestedReply="Hi sir, sharing the quote for 150 + 50."
            facts={[{ label: 'Event', value: 'Annual Day 2027' }, { label: 'Source', value: 'WhatsApp Web' }, { label: 'Customer', value: 'New customer' }]}
            badges={[]} auditScore={72} onOpenAudit={() => {}}
            company={{ name: d.company, enriched: false }} quotations={[...d.quotes]} newQuotationHref="#"
          />
        </div>
      </div>
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex rounded-full bg-gray-200 p-1 text-xs font-sans shadow">
        {(['demo', 'worst'] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setParams({ data: m }); setStage(DATA[m].stage); }}
            className={`rounded-full px-3 py-1 ${mode === m ? 'bg-white shadow' : 'text-gray-600'}`}>
            {m === 'demo' ? 'Demo data' : 'Worst case'}
          </button>
        ))}
      </div>
    </div>
  );
}

