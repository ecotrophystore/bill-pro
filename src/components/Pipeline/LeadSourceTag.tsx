import { Globe, Megaphone, MessageCircle, PenLine, Search, type LucideIcon } from 'lucide-react';
import type { Lead } from '../../types';

/** Where a lead came from, as a short label + icon. Returns null when the lead has no source. */
function getLeadSource(lead: Partial<Lead>): { label: string; icon: LucideIcon; detail: string } | null {
  const raw = String(lead.source || '').trim();
  const platform = String(lead.platform || '').trim().toLowerCase();
  if (!raw && !platform) return null;

  const key = `${raw} ${platform}`.toLowerCase();
  const detail = [raw, lead.campaign && `Campaign: ${lead.campaign}`, lead.source_whatsapp_label && `Number: ${lead.source_whatsapp_label}`]
    .filter(Boolean)
    .join(' · ');

  if (key.includes('whatsapp')) return { label: 'WhatsApp', icon: MessageCircle, detail };
  if (key.includes('google')) return { label: raw || 'Google Ads', icon: Search, detail };
  if (key.includes('meta') || key.includes('facebook') || key.includes('instagram')) {
    return { label: raw || 'Meta Ads', icon: Megaphone, detail };
  }
  if (key.includes('manual')) return { label: 'Manual', icon: PenLine, detail };
  if (key.includes('ai_agent')) return { label: 'Bill Pro AI', icon: PenLine, detail };
  return { label: raw || platform, icon: Globe, detail };
}

export function LeadSourceTag({ lead, className = '' }: { lead: Partial<Lead>; className?: string }) {
  const src = getLeadSource(lead);
  if (!src) return null;
  const Icon = src.icon;
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 truncate text-[10.5px] font-semibold leading-4 text-secondary/80 ${className}`}
      title={`Lead source: ${src.detail || src.label}`}
    >
      <Icon size={10} className="shrink-0 text-secondary/60" aria-hidden />
      <span className="truncate">{src.label}</span>
    </span>
  );
}
