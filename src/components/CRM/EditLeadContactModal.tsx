import React, { useState, useEffect } from 'react';
import {
  X,
  UserCheck,
  UserPlus,
  Phone,
  Building,
  Check,
  Loader2,
  AlertCircle,
  BookmarkCheck,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  limit,
  updateDoc,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import type { Lead } from '../../types';
import { formatWhatsAppNumberDisplay, isOnlyPhoneNumber } from '../../utils/whatsappNumberUtils';
import toast from 'react-hot-toast';

interface EditLeadContactModalProps {
  isOpen: boolean;
  lead: Lead | null;
  onClose: () => void;
  onSuccess?: (updated: { id: string; name: string; company?: string }) => void;
}

export function EditLeadContactModal({
  isOpen,
  lead,
  onClose,
  onSuccess,
}: EditLeadContactModalProps) {
  const { user, dbUser } = useAuth();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [saveToCustomers, setSaveToCustomers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOnlyPhone = Boolean(lead && isOnlyPhoneNumber(lead.name, lead.phone));

  useEffect(() => {
    if (lead && isOpen) {
      const onlyNum = isOnlyPhoneNumber(lead.name, lead.phone);
      // If it only shows a phone number or placeholder, start with empty field for fast typing
      setName(onlyNum ? '' : (lead.name || ''));
      setCompany(lead.company || '');
      setSaveToCustomers(true);
      setError(null);
    }
  }, [lead, isOpen]);

  // Handle ESC key to dismiss
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen || !lead) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a contact name.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const trimmedCompany = company.trim();

      // 1. Update Lead in Firestore
      await updateDoc(doc(db, 'leads', lead.id), {
        name: trimmedName,
        ...(trimmedCompany ? { company: trimmedCompany } : {}),
        updated_at: serverTimestamp(),
      });

      // 2. Activity log
      await addDoc(collection(db, 'activities'), {
        lead_id: lead.id,
        type: 'lead.updated',
        message: `Lead name updated to "${trimmedName}"${
          trimmedCompany ? ` (${trimmedCompany})` : ''
        } by ${dbUser?.name || user?.displayName || user?.email || 'User'}.`,
        actor: dbUser?.id || user?.uid || 'user',
        created_at: serverTimestamp(),
      }).catch(() => {});

      // 3. Save contact to Customer Library if opted-in and phone is present
      if (saveToCustomers && lead.phone) {
        const phoneRaw = lead.phone.trim();
        const digits = phoneRaw.replace(/\D/g, '');
        const local10 = digits.length >= 10 ? digits.slice(-10) : digits;
        const variants = Array.from(
          new Set(
            [phoneRaw, digits, `+91${local10}`, `91${local10}`, local10, `0${local10}`].filter(
              Boolean
            )
          )
        );

        try {
          const [byPhoneSnap, byWaSnap] = await Promise.all([
            getDocs(
              query(collection(db, 'customers'), where('phone', 'in', variants), limit(5))
            ).catch(() => null),
            getDocs(
              query(
                collection(db, 'customers'),
                where('whatsapp_number', 'in', variants),
                limit(5)
              )
            ).catch(() => null),
          ]);

          const existingCust = byPhoneSnap?.docs[0] || byWaSnap?.docs[0];
          if (existingCust) {
            const custData = existingCust.data();
            await updateDoc(doc(db, 'customers', existingCust.id), {
              name: trimmedName,
              ...(trimmedCompany ? { company: trimmedCompany } : {}),
              updated_at: serverTimestamp(),
            });
          } else {
            await addDoc(collection(db, 'customers'), {
              name: trimmedName,
              company: trimmedCompany || lead.company || '',
              phone: lead.phone,
              whatsapp_number: lead.phone,
              email: lead.email || '',
              type: 'individual',
              notes: `Saved from Lead Directory (${lead.id})`,
              created_at: serverTimestamp(),
            });
          }
        } catch (custErr) {
          console.warn('[EditLeadContactModal] Error syncing contact to customers:', custErr);
        }
      }

      // 4. Update linked customer_id if exists
      if ((lead as any).customer_id) {
        await updateDoc(doc(db, 'customers', (lead as any).customer_id), {
          name: trimmedName,
          ...(trimmedCompany ? { company: trimmedCompany } : {}),
          updated_at: serverTimestamp(),
        }).catch(() => {});
      }

      toast.success(
        isOnlyPhone
          ? `Contact "${trimmedName}" saved successfully!`
          : `Lead name updated to "${trimmedName}"!`
      );

      onSuccess?.({
        id: lead.id,
        name: trimmedName,
        company: trimmedCompany,
      });

      onClose();
    } catch (err: any) {
      console.error('Failed to update lead contact name:', err);
      setError(err?.message || 'Failed to save contact name. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="neo-card max-w-md w-full p-6 bg-neo-bg rounded-2xl shadow-xl border border-shadow-darker/10 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-shadow-darker/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              {isOnlyPhone ? <UserPlus size={18} /> : <UserCheck size={18} />}
            </div>
            <div>
              <h3 className="font-bold text-base text-primary-dark">
                {isOnlyPhone ? 'Save Contact Name' : 'Edit Lead Name'}
              </h3>
              <p className="text-xs text-secondary mt-0.5">
                {isOnlyPhone
                  ? 'This lead only has a phone number. Name and save this contact.'
                  : 'Update contact and customer profile details for this lead.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1 rounded-lg text-secondary hover:text-primary-dark hover:bg-shadow-darker/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Lead Context Pill */}
        {lead.phone && (
          <div className="bg-surface/80 border border-shadow-darker/10 rounded-xl p-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Phone size={14} className="text-primary" />
              <span className="font-mono font-bold text-primary-dark">
                {formatWhatsAppNumberDisplay(lead.phone) || lead.phone}
              </span>
            </div>
            {lead.status && (
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {lead.status.replace(/_/g, ' ')}
              </span>
            )}
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="flex items-center gap-2 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-primary-dark mb-1">
              Contact / Customer Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              autoFocus
              disabled={saving}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rajesh Kumar"
              className="neo-input w-full text-sm font-semibold !px-3 !py-2 bg-surface text-primary-dark placeholder:text-secondary/50 focus:border-primary outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-primary-dark mb-1">
              Company / Organization <span className="text-secondary font-normal">(Optional)</span>
            </label>
            <div className="relative">
              <input
                type="text"
                disabled={saving}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Acme Corp / St. Joseph School"
                className="neo-input w-full text-sm font-semibold !px-3 !py-2 bg-surface text-primary-dark placeholder:text-secondary/50 focus:border-primary outline-none"
              />
              <Building size={14} className="absolute right-3 top-3 text-secondary/40 pointer-events-none" />
            </div>
          </div>

          {/* Customer Library Sync Opt-in */}
          {lead.phone && (
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-surface/60 border border-shadow-darker/10 cursor-pointer hover:bg-surface transition-colors">
              <input
                type="checkbox"
                checked={saveToCustomers}
                disabled={saving}
                onChange={(e) => setSaveToCustomers(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer accent-primary shrink-0"
              />
              <div className="text-xs">
                <span className="font-bold text-primary-dark flex items-center gap-1">
                  <BookmarkCheck size={12} className="text-emerald-600" />
                  Save / sync to Customer Library
                </span>
                <p className="text-[11px] text-secondary mt-0.5">
                  Stores this contact permanently so quotes, invoices, and future enquiries recognize this name.
                </p>
              </div>
            </label>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-shadow-darker/10">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="neo-btn text-xs px-4 py-2 font-bold text-secondary hover:text-primary-dark transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="neo-btn-primary text-xs px-5 py-2 font-bold bg-primary hover:bg-primary-dark text-white flex items-center gap-1.5 disabled:opacity-50 transition-all shadow-sm"
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>{isOnlyPhone ? 'Save Contact' : 'Save Changes'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
