import { LostLeadIntelligenceModal } from '../../components/CRM/LostLeadIntelligenceModal';
import { SalesQualityAuditModal } from '../../components/CRM/SalesQualityAuditModal';
import type { Lead } from '../../types';

// Dev only: the two audit popups over a busy page, to check they are solid.
const lead = { id: 'dev', name: 'TEST – Value Ads', phone: '+910000000000', status: 'new_enquiry' } as unknown as Lead;

export default function PopupPreview() {
  const which = new URLSearchParams(location.search).get('p') || 'lost';
  return (
    <div className="min-h-screen bg-surface p-8">
      <div className="grid grid-cols-3 gap-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="rounded-card bg-paper p-4 shadow-card">
            <p className="text-lg font-semibold text-ink">Background card {i + 1}</p>
            <p className="text-sm text-secondary">Busy text behind the popup should not show through.</p>
          </div>
        ))}
      </div>
      {which === 'lost'
        ? <LostLeadIntelligenceModal lead={lead} isOpen onClose={() => {}} />
        : <SalesQualityAuditModal lead={lead} isOpen onClose={() => {}} />}
    </div>
  );
}
