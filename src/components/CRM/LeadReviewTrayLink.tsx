import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { subscribeLeadReviewQueue } from '../../services/leadReviewQueueService';

/** Small header link to the "Maybe a lead?" tray; shows how many chats wait (promotions not counted). */
export default function LeadReviewTrayLink() {
  const [count, setCount] = useState(0);

  useEffect(
    () =>
      subscribeLeadReviewQueue((rows) =>
        setCount(rows.filter((r) => r.origin === 'recheck' || r.category !== 'promo').length)
      ),
    []
  );

  return (
    <Link
      to="/lead-review"
      className="inline-flex items-center gap-1.5 rounded-xl border border-shadow-darker/20 bg-surface px-3 py-1.5 text-xs font-extrabold text-secondary hover:text-primary-dark transition-colors"
      title="WhatsApp chats waiting for a Lead / Not a lead decision"
    >
      <Inbox size={14} />
      Maybe a lead?
      {count > 0 && (
        <span className="rounded-full bg-tertiary px-1.5 py-0.5 text-[10px] leading-none text-white">{count}</span>
      )}
    </Link>
  );
}
