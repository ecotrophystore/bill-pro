// Every design made for this lead, in one place: AI designs generated in the
// Trophy Creator for this lead, the final artwork picked for it, and the
// customer's reference images. Picking "Use as final" is the only write.
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Check, ExternalLink, Sparkles } from 'lucide-react';
import { db } from '../../lib/firebase';
import { toMillis } from './LeadNotesTab';

type Art = {
  id: string;
  url: string;
  kind: 'ai' | 'final' | 'reference';
  at: number;
  by?: string;
  title?: string;
  status?: string;
};

type Props = {
  leadId: string;
  finalUrl?: string;
  references?: string[];
  creatorHref: string;
  onUseAsFinal?: (url: string) => Promise<void> | void;
};

const KIND_LABEL: Record<Art['kind'], string> = { ai: 'AI design', final: 'Final artwork', reference: 'Customer reference' };

export const LeadArtworkGallery: React.FC<Props> = ({ leadId, finalUrl, references, creatorHref, onUseAsFinal }) => {
  const [designs, setDesigns] = useState<Art[]>([]);
  const [busyUrl, setBusyUrl] = useState('');

  useEffect(() => {
    if (!db || !leadId) return;
    return onSnapshot(
      query(collection(db, 'trophy_generated_designs'), where('leadId', '==', leadId)),
      (snap) =>
        setDesigns(
          snap.docs
            .map((d) => {
              const x: any = d.data();
              return {
                id: d.id,
                url: String(x.imageUrl || ''),
                kind: 'ai' as const,
                at: toMillis(x.createdAt) || toMillis(x.timestamp),
                by: x.createdByEmail ? String(x.createdByEmail).split('@')[0] : undefined,
                title: [x.options?.category, x.options?.shape].filter(Boolean).join(' · '),
                status: x.status
              };
            })
            .filter((a) => a.url)
        ),
      () => setDesigns([])
    );
  }, [leadId]);

  const items = useMemo(() => {
    const list: Art[] = [];
    if (finalUrl) list.push({ id: 'final', url: finalUrl, kind: 'final', at: Number.MAX_SAFE_INTEGER });
    designs.filter((d) => d.url !== finalUrl).sort((a, b) => b.at - a.at).forEach((d) => list.push(d));
    (references || []).filter(Boolean).forEach((url, i) => list.push({ id: `ref_${i}`, url, kind: 'reference', at: 0 }));
    return list;
  }, [designs, finalUrl, references]);

  return (
    <section className="rounded-card bg-paper shadow-card" aria-label="Designs for this lead">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 pt-4 pb-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Designs</h2>
          <p className="text-xs text-secondary">
            {items.length
              ? `${designs.length} made in Trophy Creator${finalUrl ? ' · final picked' : ''}${references?.length ? ` · ${references.length} from customer` : ''}`
              : 'Designs made in Trophy Creator for this lead appear here.'}
          </p>
        </div>
        <Link to={creatorHref} className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-xs font-bold text-white hover:bg-primary-dark">
          <Sparkles size={14} aria-hidden /> Make a design
        </Link>
      </header>
      {items.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-secondary">No designs yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((a) => (
            <li key={a.id} className={`group overflow-hidden rounded-input bg-well ring-1 ring-inset ${a.kind === 'final' ? 'ring-2 ring-primary' : 'ring-black/[0.06]'}`}>
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="block aspect-square bg-white">
                <img
                  src={a.url}
                  alt={a.title || KIND_LABEL[a.kind]}
                  loading="lazy"
                  className="h-full w-full object-contain outline outline-1 -outline-offset-1 outline-black/10"
                  onError={(e) => ((e.currentTarget as HTMLImageElement).style.opacity = '0.25')}
                />
              </a>
              <div className="space-y-1 px-2.5 py-2">
                <p className={`text-[11px] font-semibold ${a.kind === 'final' ? 'text-primary-dark' : 'text-secondary'}`}>
                  {a.kind === 'final' && <Check size={11} className="mr-0.5 inline" aria-hidden />}
                  {KIND_LABEL[a.kind]}
                </p>
                {(a.title || a.at > 0 && a.at < Number.MAX_SAFE_INTEGER) && (
                  <p className="truncate text-[11px] text-secondary" title={a.title}>
                    {a.at > 0 && a.at < Number.MAX_SAFE_INTEGER
                      ? new Date(a.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                      : ''}
                    {a.by ? ` · ${a.by}` : ''}
                  </p>
                )}
                <div className="flex items-center gap-1 pt-0.5">
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 rounded-btn px-2 text-[11px] font-semibold text-secondary hover:bg-paper hover:text-ink">
                    <ExternalLink size={11} aria-hidden /> Open
                  </a>
                  {a.kind === 'ai' && onUseAsFinal && (
                    <button
                      type="button"
                      disabled={busyUrl === a.url}
                      onClick={async () => {
                        setBusyUrl(a.url);
                        try {
                          await onUseAsFinal(a.url);
                        } finally {
                          setBusyUrl('');
                        }
                      }}
                      className="inline-flex h-7 items-center rounded-btn px-2 text-[11px] font-semibold text-primary-dark hover:bg-paper disabled:opacity-50"
                    >
                      Use as final
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
