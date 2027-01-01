// Write an email to a lead and send it from your own Gmail. Nothing is sent
// until you press Send.
import React, { useEffect, useRef, useState } from 'react';
import { Paperclip, X, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { doc, onSnapshot } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { PrimaryButton, QuietButton } from '../CRM/LeadWorkTabs';
import { fileToAttachment, sendFromMyGmail, type EmailAttachment } from '../../services/gmailService';

const split = (v: string) => v.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

export const EmailComposeDialog: React.FC<{ leadId?: string; to?: string; subject?: string; body?: string; onClose: () => void }> = ({ leadId, to = '', subject = '', body = '', onClose }) => {
  const { user, dbUser } = useAuth();
  const [gmail, setGmail] = useState<{ connected?: boolean; email?: string } | null>(null);
  const [toV, setTo] = useState(to);
  const [cc, setCc] = useState('');
  const [subj, setSubj] = useState(subject);
  const [text, setText] = useState(body || `\n\nRegards,\n${dbUser?.name || ''}\nEcoTrophy Innovations`);
  const [files, setFiles] = useState<EmailAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => (user ? onSnapshot(doc(db, 'users', user.uid, 'private', 'gmail'), (s) => setGmail((s.data() as typeof gmail) || {})) : undefined), [user]);

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    const picked = await Promise.all(Array.from(list).slice(0, 5 - files.length).map((f) => fileToAttachment(f, f.name)));
    setFiles([...files, ...picked]);
  };

  const send = async () => {
    const recipients = split(toV);
    if (recipients.length === 0) { toast.error('Add who to send to'); return; }
    if (!subj.trim()) { toast.error('Add a subject'); return; }
    setSending(true);
    try {
      await sendFromMyGmail({ to: recipients, cc: split(cc), subject: subj.trim(), text, attachments: files, leadId });
      toast.success(`Sent from ${gmail?.email || 'your Gmail'}`);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Could not send');
    } finally { setSending(false); }
  };

  const field = 'h-10 w-full rounded-input bg-surface px-3 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/30';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="compose-title">
      <div className="flex max-h-[95vh] w-full max-w-xl flex-col rounded-t-card bg-paper shadow-card sm:rounded-card">
        <header className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3">
          <div className="min-w-0">
            <h3 id="compose-title" className="text-sm font-bold text-ink">New email</h3>
            <p className="truncate text-xs text-secondary">{gmail?.connected ? `From ${gmail.email}` : 'Your Gmail is not connected yet'}</p>
          </div>
          <button type="button" onClick={onClose} className="text-secondary hover:text-ink" aria-label="Close"><X size={18} /></button>
        </header>
        {gmail && !gmail.connected ? (
          <div className="space-y-3 px-5 py-5 text-sm text-ink">
            <p>Connect your Gmail once, then emails go from your own address.</p>
            <Link to="/me" className="inline-flex h-9 items-center rounded-btn bg-primary px-4 text-xs font-bold text-white hover:bg-primary-dark">Go to My account → Gmail</Link>
          </div>
        ) : (
          <>
            <div className="space-y-2.5 overflow-y-auto px-5 py-4">
              <label className="block"><span className="text-xs text-secondary">To</span><input className={field} value={toV} onChange={(e) => setTo(e.target.value)} placeholder="customer@company.com" inputMode="email" /></label>
              <label className="block"><span className="text-xs text-secondary">Cc</span><input className={field} value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Optional" inputMode="email" /></label>
              <label className="block"><span className="text-xs text-secondary">Subject</span><input className={field} value={subj} onChange={(e) => setSubj(e.target.value)} /></label>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} aria-label="Message" className="w-full rounded-input bg-surface p-3 text-sm text-ink outline-none focus:ring-2 focus:ring-primary/30" />
              {files.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {files.map((f, i) => (
                    <li key={i} className="inline-flex max-w-full items-center gap-1 rounded-full bg-well px-3 py-1 text-xs text-ink">
                      <span className="truncate">{f.filename}</span>
                      <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.filename}`} className="text-secondary hover:text-error"><X size={12} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <footer className="flex items-center justify-between gap-2 border-t border-black/[0.06] px-5 py-3">
              <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => void addFiles(e.target.files)} accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" />
              <QuietButton onClick={() => fileRef.current?.click()} disabled={files.length >= 5}><Paperclip size={14} aria-hidden /> Attach</QuietButton>
              <PrimaryButton disabled={sending || !gmail} onClick={send}><Send size={14} aria-hidden /> {sending ? 'Sending…' : 'Send'}</PrimaryButton>
            </footer>
          </>
        )}
      </div>
    </div>
  );
};
