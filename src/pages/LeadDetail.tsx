import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { collection, doc, onSnapshot, query, where, updateDoc, addDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Save,
  Send,
  Sparkles,
  Bot,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Clock,
  MapPin,
  Target,
  Building,
  Truck,
  FileText,
  User,
  History,
  ShieldCheck,
  Check,
  X,
  ExternalLink,
  StickyNote,
  Bell,
  Plus,
  Layers,
  Award,
  Trash2,
  Pin,
  Tag,
  CircleAlert,
  ChevronRight,
  Flame,
  BookOpen,
  Palette,
  Shapes,
  Download,
  Image as ImageIcon,
  Factory,
  Box,
  Bus,
  Plane,
  Printer,
  TrendingUp,
} from 'lucide-react';
import { ContextualSalesGuide } from '../components/CRM/ContextualSalesGuide';
import { SalesQualityAuditModal } from '../components/CRM/SalesQualityAuditModal';
import { LostLeadIntelligenceModal } from '../components/CRM/LostLeadIntelligenceModal';
import { SubmitDesignRequestModal } from '../components/Pipeline/SubmitDesignRequestModal';
import { ProductionSpecsModal } from '../components/Production/ProductionSpecsModal';
import { ProductionJobCardModal } from '../components/Production/ProductionJobCardModal';
import { ProductionProgressModal } from '../components/Production/ProductionProgressModal';
import { printDesignTeamChecklist, printProductionTeamChecklist } from '../utils/printDesignProductionSheet';
import { normalizeRole } from '../config/roleAccess';
import { db, auth, functions } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import {
  type Lead,
  type LeadActivity,
  type LeadNote,
  type NoteCategory,
  type NotePriority,
  type MessageTemplate,
  type Pipeline,
  type PipelineStage,
  type User as DBUser,
  type StageHistoryEntry,
  type NotificationHistoryEntry,
  STANDARD_CRM_STAGES,
  DEFAULT_QUANTITY_PIPELINES,
} from '../types';
import { useCRMPermission } from '../hooks/useCRMPermission';
import { useAuth } from '../contexts/AuthContext';
import { isAdminUser, isLeadAssignedToUser } from '../utils/leadVisibility';
import { StageChangeConfirmModal } from '../components/CRM/StageChangeConfirmModal';
import { PipelineReassignBanner } from '../components/CRM/PipelineReassignBanner';
import { LeadNotesDrawer } from '../components/CRM/LeadNotesDrawer';
import { LeadConversationPanel } from '../components/CRM/LeadConversationPanel';
import { LeadNotesTab, collectLeadNotes } from '../components/CRM/LeadNotesTab';
import { LeadArtworkGallery } from '../components/CRM/LeadArtworkGallery';
import { LeadTimeline } from '../components/CRM/LeadTimeline';
import { LeadDesignBrief, LeadProductionPanel } from '../components/CRM/LeadWorkTabs';
import { BomCardLive } from '../components/Production/BomCardLive';
import { ProductionStepper } from '../components/Production/ProductionStepper';
import { EmailComposeDialog } from '../components/Team/EmailComposeDialog';
import { LeadDetailsForm } from '../components/CRM/LeadDetailsForm';
import { LeadRecordHeader, LeadStagePath, LeadSidebar } from '../components/CRM/LeadRecordLayout';
import { STAGE_PLAYBOOKS, playbookKeyFor } from '../utils/salesIntelligenceEngine';
import { isOpenLead } from '../utils/dashboardMetrics';

/** Firestore timestamp / date / number -> epoch ms (0 when missing). */
function toMs(value: any): number {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}
import { classifyLeadPipeline } from '../utils/pipelineClassifier';
import {
  executeManualStageMove,
  getStageMessageConfig,
  getStageMoveMode,
  openWhatsAppWebDirect,
  runAutoStageMoveWithToast,
  stageRequiresReason,
  subscribeStageMoveModeChange,
  type StageMovePromptMode,
} from '../services/stageNotificationService';
import { STAGE_PHASES, type StagePhase } from './PipelineBoard';
import {
  createLeadNote,
  deleteLeadNote,
  togglePinLeadNote,
} from '../services/leadNoteService';

type LeadFormState = {
  name: string;
  company: string;
  phone: string;
  email: string;
  location: string;
  required_quantity: string;
  value: string;
  event_name: string;
  event_date: string;
  delivery_date: string;
  trophy_size: string;
  sales_person: string;
  design_person: string;
  tracking_number: string;
  source: string;
  campaign: string;
  owner_id: string;
  status: string;
  reason: string;
  next_follow_up_date: string;
};

function formatDate(value: any) {
  if (!value) return '-';
  if (typeof value.toDate === 'function') return value.toDate().toLocaleString('en-IN');
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000).toLocaleString('en-IN');
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('en-IN');
}

function toDateInputValue(value: any) {
  if (!value) return '';
  const date =
    typeof value.toDate === 'function'
      ? value.toDate()
      : typeof value.seconds === 'number'
        ? new Date(value.seconds * 1000)
        : new Date(value);

  if (Number.isNaN(date.getTime())) return '';

  const pad = (num: number) => String(num).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [lead, setLead] = useState<Lead | null>(null);
  const [pipelines, setPipelines] = useState<Pipeline[]>(DEFAULT_QUANTITY_PIPELINES);
  const [users, setUsers] = useState<DBUser[]>([]);
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [leadNotes, setLeadNotes] = useState<LeadNote[]>([]);
  const [leadQuotations, setLeadQuotations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [showEmailCompose, setShowEmailCompose] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'artwork' | 'production' | 'sales_guide' | 'notes' | 'quotation' | 'conversation' | 'history'>('conversation');
  const [showEditBriefModal, setShowEditBriefModal] = useState(false);
  const [showProductionSpecsModal, setShowProductionSpecsModal] = useState(false);
  const [productionSpecsMode, setProductionSpecsMode] = useState<'view' | 'edit'>('view');
  const [showProductionProgressModal, setShowProductionProgressModal] = useState(false);
  const [showJobCardModal, setShowJobCardModal] = useState(false);
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showLostModal, setShowLostModal] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [composerText, setComposerText] = useState('');
  const [dismissedReassign, setDismissedReassign] = useState(false);
  const { hasPermission } = useCRMPermission();
  const { dbUser } = useAuth();
  const isAdmin = isAdminUser(dbUser);
  const userRole = normalizeRole(dbUser?.role);

  useEffect(() => {
    if (userRole === 'design') {
      setActiveTab('artwork');
    } else if (userRole === 'production') {
      setActiveTab('production');
    }
  }, [userRole]);

  // Inline Note Form State
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteCategory, setNewNoteCategory] = useState<NoteCategory>('general');
  const [newNotePriority, setNewNotePriority] = useState<NotePriority>('medium');
  const [addingNote, setAddingNote] = useState(false);
  const [isEnriching, setIsEnriching] = useState(false);

  const handleEnrichCompany = async () => {
    if (!functions || !id || !lead) return;
    const companyName = lead.company || lead.organization || lead.name;
    if (!companyName) {
      setFeedback('No company name to enrich');
      return;
    }

    setIsEnriching(true);
    try {
      const enrich = httpsCallable(functions, 'enrichCompanyManual');
      await enrich({ leadId: id, companyName });
      setFeedback('Company intelligence successfully fetched!');
    } catch (err: any) {
      console.error('Enrichment failed:', err);
      setFeedback('Failed to enrich company data.');
    } finally {
      setIsEnriching(false);
    }
  };

  // Stage change modal state & stage move preference (ask, auto_send, or without_message)
  const [stageMoveMode, setStageMoveModeState] = useState<StageMovePromptMode>(() => getStageMoveMode());
  useEffect(() => {
    return subscribeStageMoveModeChange((mode) => {
      setStageMoveModeState(mode);
    });
  }, []);

  const [stageModalState, setStageModalState] = useState<{
    isOpen: boolean;
    fromStage: PipelineStage;
    toStage: PipelineStage;
  }>({
    isOpen: false,
    fromStage: { id: '', label: '' },
    toStage: { id: '', label: '' },
  });

  const [formBaseline, setFormBaseline] = useState<LeadFormState>({} as LeadFormState);
  const [form, setForm] = useState<LeadFormState>({
    name: '',
    company: '',
    phone: '',
    email: '',
    location: '',
    required_quantity: '',
    value: '',
    event_name: '',
    event_date: '',
    delivery_date: '',
    trophy_size: '',
    sales_person: '',
    design_person: '',
    tracking_number: '',
    source: '',
    campaign: '',
    owner_id: '',
    status: 'new_enquiry',
    reason: '',
    next_follow_up_date: '',
  });

  useEffect(() => {
    if (!db || !id) return;

    // Load lead doc
    const unsubLead = onSnapshot(
      doc(db, 'leads', id),
      (snapshot) => {
        if (snapshot.exists()) {
          setLead({ id: snapshot.id, ...snapshot.data() } as Lead);
        } else {
          setLead(null);
        }
        setLoading(false);
      },
      (error) => {
        console.error('Lead load failed', error);
        setLoading(false);
      }
    );

    // Load pipelines
    const unsubPipelines = onSnapshot(collection(db, 'pipelines'), (snap) => {
      if (!snap.empty) {
        setPipelines(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Pipeline)));
      }
    });

    // Load users
    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as DBUser)));
    });

    // Load activities
    const unsubActivities = onSnapshot(
      query(collection(db, 'activities'), where('lead_id', '==', id)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() } as LeadActivity));
        rows.sort((a, b) => {
          const at =
            typeof a.created_at?.toDate === 'function'
              ? a.created_at.toDate().getTime()
              : (a.created_at as any)?.seconds
                ? (a.created_at as any).seconds * 1000
                : 0;
          const bt =
            typeof b.created_at?.toDate === 'function'
              ? b.created_at.toDate().getTime()
              : (b.created_at as any)?.seconds
                ? (b.created_at as any).seconds * 1000
                : 0;
          return bt - at;
        });
        setActivities(rows);
      }
    );

    // Load notes directly for inline tab
    const unsubNotes = onSnapshot(
      query(collection(db, 'lead_notes'), where('lead_id', '==', id)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as LeadNote));
        list.sort((a, b) => {
          if (a.is_pinned && !b.is_pinned) return -1;
          if (!a.is_pinned && b.is_pinned) return 1;
          const at = a.created_at?.toDate?.()?.getTime?.() || 0;
          const bt = b.created_at?.toDate?.()?.getTime?.() || 0;
          return bt - at;
        });
        setLeadNotes(list);
      }
    );

    // Load omnichannel messages
    const unsubMessages = onSnapshot(
      query(collection(db, 'messages'), where('leadId', '==', id)),
      (snap) => {
        const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        msgs.sort((a: any, b: any) => {
          const at =
            typeof a.created_at?.toDate === 'function'
              ? a.created_at.toDate().getTime()
              : (a.created_at as any)?.seconds
                ? (a.created_at as any).seconds * 1000
                : 0;
          const bt =
            typeof b.created_at?.toDate === 'function'
              ? b.created_at.toDate().getTime()
              : (b.created_at as any)?.seconds
                ? (b.created_at as any).seconds * 1000
                : 0;
          return at - bt;
        });
        setMessages(msgs);
      }
    );

    return () => {
      unsubLead();
      unsubPipelines();
      unsubUsers();
      unsubActivities();
      unsubNotes();
      unsubMessages();
    };
  }, [id]);

  useEffect(() => {
    if (!lead) return;

    const next: LeadFormState = {
      name: lead.name || '',
      company: lead.company || lead.organization || '',
      phone: lead.phone || '',
      email: lead.email || '',
      location: lead.location || '',
      required_quantity: lead.required_quantity ? String(lead.required_quantity) : '',
      value: lead.value ? String(lead.value) : (lead.budget ? String(lead.budget).replace(/[^\d]/g, '') : ''),
      event_name: lead.event_name || '',
      event_date: lead.event_date || '',
      delivery_date: lead.delivery_date || '',
      trophy_size: lead.trophy_size || '',
      sales_person: lead.sales_person || '',
      design_person: lead.design_person || '',
      tracking_number: lead.tracking_number || '',
      source: lead.source || '',
      campaign: lead.campaign || '',
      owner_id: lead.owner_id || '',
      status: lead.status || 'new_enquiry',
      reason: lead.reason || '',
      next_follow_up_date: toDateInputValue(lead.next_follow_up_date),
    };
    setForm(next);
    setFormBaseline(next);
  }, [lead]);

  // Load linked quotations for this lead with robust matching (lead_id, name, phone, company, customer_id)
  useEffect(() => {
    if (!db || !lead) return;

    const normalize = (val?: string) => (val || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanDigits = (val?: string) => (val || '').replace(/\D/g, '');

    const leadIdNorm = id || lead.id;
    const leadDigits = cleanDigits(lead.phone);
    const leadCleanName = normalize(lead.name);
    const leadCleanCompany = normalize(lead.company);
    const leadCustId = (lead as any).customer_id;

    const unsubQuotations = onSnapshot(collection(db, 'quotations'), (snap) => {
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((q: any) => {
          // 1. Direct lead_id match
          if (q.lead_id && (q.lead_id === leadIdNorm || q.lead_id === lead.id)) {
            return true;
          }

          // 2. Direct customer_id match
          if (leadCustId && q.customer_id && leadCustId === q.customer_id) {
            return true;
          }

          // 3. Phone number match (last 8-10 digits or exact)
          const quotePhoneDigits = cleanDigits(q.customer_phone || q.phone);
          if (leadDigits && quotePhoneDigits && leadDigits.length >= 7 && quotePhoneDigits.length >= 7) {
            if (leadDigits.endsWith(quotePhoneDigits) || quotePhoneDigits.endsWith(leadDigits)) {
              return true;
            }
          }

          // 4. Normalized customer name match (handles extra spaces, punctuation, e.g. "Rajesh  Rathinam")
          const quoteCleanName = normalize(q.customer_name);
          if (quoteCleanName && leadCleanName) {
            if (quoteCleanName === leadCleanName) return true;
            // Substring containment if name is at least 4 letters
            if (leadCleanName.length >= 4 && (quoteCleanName.includes(leadCleanName) || leadCleanName.includes(quoteCleanName))) {
              return true;
            }
          }

          // 5. Company name match
          if (quoteCleanName && leadCleanCompany && leadCleanCompany.length >= 3) {
            if (quoteCleanName.includes(leadCleanCompany) || leadCleanCompany.includes(quoteCleanName)) {
              return true;
            }
          }

          return false;
        });

      // Sort by creation date descending
      rows.sort((a: any, b: any) => {
        const tA = a.created_at?.toMillis ? a.created_at.toMillis() : new Date(a.created_at || a.custom_date || 0).getTime();
        const tB = b.created_at?.toMillis ? b.created_at.toMillis() : new Date(b.created_at || b.custom_date || 0).getTime();
        return tB - tA;
      });

      setLeadQuotations(rows);
    });
    return () => unsubQuotations();
  }, [id, lead?.name, lead?.phone, lead?.company, (lead as any)?.customer_id]);

  // Every note about this lead, wherever it was written.
  const allNotes = useMemo(() => collectLeadNotes(lead, leadNotes), [lead, leadNotes]);

  const activePipeline = useMemo(() => {
    if (!lead) return DEFAULT_QUANTITY_PIPELINES[1];
    const found = pipelines.find((p) => p.id === lead.pipeline_id);
    return found || DEFAULT_QUANTITY_PIPELINES[1];
  }, [lead, pipelines]);

  const activeStages = useMemo(() => {
    return activePipeline?.stages?.length ? activePipeline.stages : STANDARD_CRM_STAGES;
  }, [activePipeline]);

  // Current stage label and index
  const currentStageIndex = useMemo(() => {
    const currentId = lead?.status || 'new_enquiry';
    const idx = activeStages.findIndex((s) => s.id === currentId);
    return idx >= 0 ? idx : 0;
  }, [lead?.status, activeStages]);

  const currentStageLabel = activeStages[currentStageIndex]?.label || lead?.status || 'New Enquiry';
  // Stage id -> label across pipelines, to tell open leads from closed ones.
  const stageLabelMap: Record<string, string> = {};
  pipelines.forEach((p) => (p.stages || []).forEach((st) => { stageLabelMap[st.id] = st.label; }));

  // Check if quantity/value qualifies for a different pipeline
  const recommendedPipeline = useMemo(() => {
    if (!lead || dismissedReassign) return null;
    const qty = Number(form.required_quantity);
    if (isNaN(qty) || qty <= 0) return null;

    const classification = classifyLeadPipeline(
      { ...lead, required_quantity: qty, value: Number(form.value) || undefined },
      [],
      pipelines
    );

    const currentPipeId = lead.pipeline_id || 'regular_order';
    if (classification.pipeline_id !== currentPipeId) {
      return {
        id: classification.pipeline_id,
        name: classification.pipeline_name,
        reason: classification.reason,
      };
    }
    return null;
  }, [lead, form.required_quantity, form.value, pipelines, dismissedReassign]);

  const handleStageSelectChange = async (newStageId: string) => {
    if (!lead || newStageId === lead.status) return;

    if (newStageId === 'lost_cancelled' || newStageId === 'won_lost') {
      setShowLostModal(true);
      return;
    }

    const fromStage = activeStages.find((s) => s.id === (lead.status || 'new_enquiry')) || {
      id: lead.status || 'new_enquiry',
      label: currentStageLabel,
    };
    const toStage = activeStages.find((s) => s.id === newStageId) || {
      id: newStageId,
      label: newStageId,
    };

    let effectiveMode = toStage.move_prompt_mode || stageMoveMode;
    if (!toStage.move_prompt_mode && stageMoveMode === 'ask') {
      try {
        const cfg = await getStageMessageConfig(toStage.id, toStage.label, activePipeline.id);
        if (cfg?.move_prompt_mode) {
          effectiveMode = cfg.move_prompt_mode;
        }
      } catch {
        // use default effectiveMode
      }
    }

    if (effectiveMode === 'auto_send' && !stageRequiresReason(toStage)) {
      const res = await runAutoStageMoveWithToast({
        lead,
        fromStage,
        toStage,
        pipelineId: activePipeline.id,
        pipelineName: activePipeline.name,
      });
      setFeedback(res.message);
      return;
    }

    if (effectiveMode === 'without_message' && !stageRequiresReason(toStage)) {
      try {
        const res = await executeManualStageMove({
          lead,
          fromStage,
          toStage,
          pipelineId: activePipeline.id,
          pipelineName: activePipeline.name,
          sendMessage: false,
        });
        setFeedback(res.message);
      } catch (err: any) {
        setFeedback(err?.message || 'Failed to move lead');
      }
      return;
    }

    // Default 'ask': Open modal asking user "With Message" or "Without Message"
    setStageModalState({
      isOpen: true,
      fromStage,
      toStage,
    });
  };

  const handleReassignPipeline = async (targetPipelineId: string) => {
    if (!db || !id) return;
    try {
      await updateDoc(doc(db, 'leads', id), {
        pipeline_id: targetPipelineId,
        updated_at: serverTimestamp(),
      });
      setFeedback(`Reassigned to ${recommendedPipeline?.name || targetPipelineId}`);
      setDismissedReassign(true);
    } catch (err: any) {
      console.error('Failed to reassign pipeline:', err);
      setFeedback('Error updating pipeline.');
    }
  };

  const handleSaveDetails = async () => {
    if (!db || !id) return;
    setSaving(true);
    setFeedback('');

    try {
      const payload: any = {
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        location: form.location.trim(),
        required_quantity: form.required_quantity ? Number(form.required_quantity) || form.required_quantity : '',
        value: form.value ? Number(form.value) || 0 : 0,
        event_name: form.event_name.trim(),
        event_date: form.event_date.trim(),
        delivery_date: form.delivery_date.trim(),
        trophy_size: form.trophy_size.trim(),
        ...(isAdmin
          ? {
            sales_person: form.sales_person.trim(),
            owner_id: form.owner_id.trim(),
            ownerId: form.owner_id.trim(),
          }
          : {}),
        design_person: form.design_person.trim(),
        tracking_number: form.tracking_number.trim(),
        source: form.source.trim(),
        campaign: form.campaign.trim(),
        reason: form.reason.trim(),
        updated_at: serverTimestamp(),
      };

      if (form.next_follow_up_date) {
        payload.next_follow_up_date = new Date(form.next_follow_up_date);
      }

      await updateDoc(doc(db, 'leads', id), payload);

      // Record activity
      await addDoc(collection(db, 'activities'), {
        lead_id: id,
        type: 'lead.updated',
        message: `Lead details updated by ${auth?.currentUser?.displayName || auth?.currentUser?.email || 'User'}.`,
        actor: auth?.currentUser?.uid || 'user',
        created_at: serverTimestamp(),
      });

      setFeedback('Customer & order details saved successfully.');
    } catch (err: any) {
      console.error('Save failed:', err);
      setFeedback(err?.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddInlineNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || !id || !lead) return;

    setAddingNote(true);
    try {
      await createLeadNote(
        {
          lead_id: id,
          lead_name: lead.name,
          company: lead.company,
          phone: lead.phone,
          pipeline_id: activePipeline.id,
          stage_id: lead.status,
          stage_name: currentStageLabel,
          content: newNoteContent.trim(),
          category: newNoteCategory,
          priority: newNotePriority,
          tagged_users: [],
          has_reminder: false,
        },
        {
          uid: auth?.currentUser?.uid || 'user',
          name: auth?.currentUser?.displayName || auth?.currentUser?.email || 'CRM Rep',
          email: auth?.currentUser?.email || '',
        }
      );
      setNewNoteContent('');
      setFeedback('Note recorded successfully.');
    } catch (err: any) {
      console.error('Failed to create inline note:', err);
      setFeedback('Failed to add note.');
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteInlineNote = async (noteId: string) => {
    if (!id) return;
    try {
      await deleteLeadNote(noteId, id);
    } catch (err) {
      console.error('Failed to delete note:', err);
    }
  };

  const handleTogglePin = async (noteId: string, currentPinned: boolean) => {
    try {
      await togglePinLeadNote(noteId, !currentPinned);
    } catch (err) {
      console.error('Failed to toggle pin:', err);
    }
  };

  const handleConvertToCustomer = async () => {
    if (!db || !lead) return;
    try {
      const custRef = await addDoc(collection(db, 'customers'), {
        name: lead.name,
        phone: lead.phone || '',
        email: lead.email || '',
        company: lead.company || lead.organization || '',
        type: 'business',
        notes: `Converted from CRM Lead. Quantity: ${lead.required_quantity || '-'}, Event: ${lead.event_name || '-'}`,
        created_at: serverTimestamp(),
      });
      setFeedback(`Saved to Customer Library as record (${custRef.id})!`);
    } catch (e: any) {
      console.error('Customer conversion failed:', e);
      setFeedback('Failed to create customer record.');
    }
  };

  if (loading) {
    return (
      <div className="py-24 text-center text-secondary">
        <Loader2 size={24} className="animate-spin mx-auto mb-2 text-primary" />
        Loading customer profile...
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="space-y-4">
        <Link to="/pipeline" className="inline-flex items-center gap-2 text-primary-dark font-semibold">
          <ArrowLeft size={16} /> Back to pipeline
        </Link>
        <div className="neo-card text-center py-16 text-secondary">Customer record not found.</div>
      </div>
    );
  }

  if (dbUser && !isLeadAssignedToUser(lead, dbUser)) {
    return (
      <div className="space-y-4 max-w-xl mx-auto py-12">
        <Link to="/pipeline" className="inline-flex items-center gap-2 text-primary-dark font-semibold text-xs">
          <ArrowLeft size={16} /> Back to My Pipeline
        </Link>
        <div className="neo-card text-center py-12 space-y-2 border border-rose-200 bg-rose-50/40">
          <ShieldCheck size={28} className="mx-auto text-rose-600" />
          <h2 className="text-base font-extrabold text-primary-dark">Access Restricted</h2>
          <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
            This lead is not assigned to you. Only the administrator or the assigned team member can view this lead record.
          </p>
        </div>
      </div>
    );
  }

  const stageHistoryList = lead.stage_history || [];
  const notificationHistoryList = lead.notification_history || [];

  return (
    <div className="space-y-4 animate-fade-in max-w-7xl mx-auto">
      {/* Top Breadcrumb & Quick Action Buttons */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <Link
          to="/pipeline"
          className="inline-flex items-center gap-2 text-xs font-bold text-secondary hover:text-primary-dark transition-colors"
        >
          <ArrowLeft size={14} /> Back to Pipeline Board
        </Link>

      </div>

      {/* Pipeline Reassignment Recommendation Banner (Rule 1) */}
      <PipelineReassignBanner
        currentPipelineName={activePipeline.name}
        recommendedPipeline={recommendedPipeline}
        onConfirmReassign={handleReassignPipeline}
        onDismiss={() => setDismissedReassign(true)}
      />

      {showEmailCompose && (
        <EmailComposeDialog
          leadId={lead.id}
          to={lead.email || ''}
          subject={`EcoTrophy | ${lead.company || lead.name || 'Your order'}`}
          onClose={() => setShowEmailCompose(false)}
        />
      )}

      {/* RECORD HEADER: who, the key facts, and the main actions */}
      <LeadRecordHeader
        name={lead.name}
        company={lead.company}
        pipelineName={activePipeline.name}
        createdLabel={formatDate(lead.created_at)}
        phone={lead.phone}
        onOpenChat={() => setActiveTab('conversation')}
        highlights={[
          { label: 'Stage', value: currentStageLabel },
          { label: 'Order value', value: lead.value ? `₹${Number(lead.value).toLocaleString('en-IN')}` : '—' },
          { label: 'Quantity', value: lead.required_quantity ? `${lead.required_quantity} pcs` : '—' },
          { label: 'Delivery', value: lead.delivery_date || '—' },
          { label: 'Owner', value: users.find((u) => u.id === lead.owner_id)?.name || 'Unassigned' },
          { label: 'Phone', value: lead.phone || '—' }
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={handleConvertToCustomer}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3.5 text-xs font-bold text-ink shadow-card hover:bg-well transition-colors"
            >
              <Building size={14} aria-hidden /> Save as customer
            </button>
            <button
              type="button"
              onClick={() => setShowEmailCompose(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-surface px-3.5 text-xs font-bold text-ink shadow-card hover:bg-well transition-colors"
            >
              <Mail size={14} aria-hidden /> Email
            </button>
            <Link
              to={`/quotations/new?lead_id=${lead.id}&name=${encodeURIComponent(lead.name)}&phone=${encodeURIComponent(lead.phone || '')}&company=${encodeURIComponent(lead.company || '')}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-primary px-4 text-xs font-bold text-white hover:bg-primary-dark transition-colors"
            >
              <FileText size={14} aria-hidden /> Create quotation
            </Link>
          </>
        }
      />

      {/* STAGE PATH: where the deal is and what to do now */}
      <LeadStagePath
        stages={activeStages}
        currentId={lead.status || activeStages[0]?.id || 'new_enquiry'}
        onSelect={handleStageSelectChange}
        guidance={
          (() => {
            const pb = STAGE_PLAYBOOKS[playbookKeyFor(lead.status || 'new_enquiry', stageLabelMap[lead.status || ''] || '')];
            return pb ? { objective: pb.objective, next: pb.nextActions?.[0] } : undefined;
          })()
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
      <div className="min-w-0 space-y-4">
      {/* Tabs: sales work first; other teams' pages after the divider */}
      <nav className="flex items-center gap-1 overflow-x-auto border-b border-black/[0.08] [scrollbar-width:thin]" aria-label="Lead sections">
        {([
          ['conversation', 'Chat', MessageSquare],
          ['details', 'Details', Award],
          ['notes', `Notes${allNotes.length ? ` (${allNotes.length})` : ''}`, StickyNote],
          ['quotation', `Quotations${leadQuotations.length ? ` (${leadQuotations.length})` : ''}`, FileText],
          ['history', 'History', History],
          ['divider', '', null],
          ['artwork', 'Artwork', Palette],
          ['production', 'Production', Factory],
          ['sales_guide', 'Sales guide', BookOpen]
        ] as const).map(([key, label, Icon]) =>
          key === 'divider' ? (
            <span key="divider" className="mx-2 h-5 w-px shrink-0 bg-black/[0.1]" aria-hidden />
          ) : (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              aria-current={activeTab === key ? 'page' : undefined}
              className={`-mb-px shrink-0 inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
                activeTab === key
                  ? 'border-primary text-ink'
                  : 'border-transparent text-secondary hover:text-ink'
              }`}
            >
              {Icon && <Icon size={14} aria-hidden />} {label}
            </button>
          )
        )}
      </nav>

      {feedback && (
        <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary-dark flex items-center justify-between gap-2 animate-fade-in">
          <span>{feedback}</span>
          <button onClick={() => setFeedback('')} className="text-secondary hover:text-primary-dark">
            <X size={14} />
          </button>
        </div>
      )}

      {/* DEDICATED CREATIVE BRIEF & ARTWORK TAB */}
      {activeTab === 'artwork' && (
        <div className="space-y-4">
        <LeadArtworkGallery
          leadId={lead.id}
          finalUrl={lead.artwork_url || undefined}
          references={Array.isArray(lead.reference_designs) ? lead.reference_designs : []}
          creatorHref={`/trophy-creator?leadId=${lead.id}&leadName=${encodeURIComponent(lead.name || '')}&company=${encodeURIComponent(lead.company || '')}`}
          onUseAsFinal={async (url) => {
            if (!db) return;
            await updateDoc(doc(db, 'leads', lead.id), { artwork_url: url, last_design_at: new Date().toISOString() });
            toast.success('Set as the final artwork');
          }}
        />
          <LeadDesignBrief
            lead={lead}
            onEdit={() => setShowEditBriefModal(true)}
            onPrint={() => printDesignTeamChecklist(lead)}
            designPipelineHref={userRole === 'design' || isAdmin ? '/pipeline?pipeline=design_pipeline' : undefined}
          />
        </div>
      )}

      {/* DEDICATED SALES GUIDE TAB */}
      {activeTab === 'sales_guide' && (
        <div className="space-y-4">
          <ContextualSalesGuide
            lead={lead}
            onApplyReply={(text) => {
              setComposerText(text);
              setActiveTab('conversation');
            }}
          />
        </div>
      )}

      {/* DEDICATED PRODUCTION TEAM WORKSPACE TAB */}
      {activeTab === 'production' && (
        <div className="space-y-4">
        <ProductionStepper lead={lead} />
        <BomCardLive lead={lead} />
        <LeadProductionPanel
          lead={lead}
          formatDate={formatDate}
          onRecordProgress={() => setShowProductionProgressModal(true)}
          onEditSpecs={() => {
            setProductionSpecsMode('edit');
            setShowProductionSpecsModal(true);
          }}
          onPrint={() => printProductionTeamChecklist(lead)}
        />
        </div>
      )}

      {activeTab === 'details' && (
        <LeadDetailsForm
          values={form}
          baseline={formBaseline}
          onChange={(next) => setForm(next as LeadFormState)}
          onDiscard={() => setForm(formBaseline)}
          onSave={handleSaveDetails}
          saving={saving}
          canAssign={isAdmin}
          users={users}
        />
      )}

      {activeTab === 'notes' && (
        <LeadNotesTab
          notes={allNotes}
          draft={newNoteContent}
          onDraft={setNewNoteContent}
          category={newNoteCategory}
          onCategory={(v) => setNewNoteCategory(v as NoteCategory)}
          onAdd={handleAddInlineNote}
          adding={addingNote}
          onTogglePin={handleTogglePin}
          onDelete={handleDeleteInlineNote}
          onOpenReminders={() => setNotesDrawerOpen(true)}
          customerName={lead.name || ''}
        />
      )}

      {/* TAB 3: LINKED QUOTATIONS & ESTIMATES */}
      {activeTab === 'quotation' && (
        <div className="neo-card space-y-4">
          <div className="flex items-center justify-between border-b border-shadow-darker/10 pb-3 flex-wrap gap-2">
            <div>
              <h2 className="text-xs font-bold text-primary-dark uppercase tracking-wider flex items-center gap-2">
                <FileText size={16} className="text-primary" />
                Linked Quotations ({leadQuotations.length})
              </h2>
              <p className="text-xs text-secondary mt-0.5">
                Estimates and formal quotations generated for {lead.name}.
              </p>
            </div>

            <Link
              to={`/quotations/new?lead_id=${lead.id}&name=${encodeURIComponent(lead.name)}&phone=${encodeURIComponent(
                lead.phone || ''
              )}&company=${encodeURIComponent(lead.company || '')}`}
              className="neo-btn-primary text-xs px-4 py-2 font-bold flex items-center gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md"
            >
              <Plus size={14} /> Create New Quotation
            </Link>
          </div>

          {leadQuotations.length === 0 ? (
            <div className="py-12 text-center text-xs text-secondary border border-dashed border-shadow-darker/15 rounded-xl space-y-3">
              <FileText size={32} className="mx-auto text-secondary/40" />
              <p className="font-semibold text-primary-dark">No quotations created for this customer yet.</p>
              <p className="text-[11px] text-secondary max-w-sm mx-auto">
                Generate a branded PDF quotation with custom line items, advance payment tracking, and GST calculations in 1-click.
              </p>
              <Link
                to={`/quotations/new?lead_id=${lead.id}&name=${encodeURIComponent(lead.name)}&phone=${encodeURIComponent(
                  lead.phone || ''
                )}&company=${encodeURIComponent(lead.company || '')}`}
                className="neo-btn text-xs px-4 py-1.5 font-bold inline-flex items-center gap-1 text-primary"
              >
                <Plus size={13} /> Draft Quotation Now
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left hidden md:table">
                <thead>
                  <tr className="border-b border-shadow-darker/10 text-secondary">
                    <th className="py-2.5 px-3 font-bold">Quote #</th>
                    <th className="py-2.5 px-3 font-bold">Date</th>
                    <th className="py-2.5 px-3 font-bold">Items Summary</th>
                    <th className="py-2.5 px-3 font-bold">Total Value</th>
                    <th className="py-2.5 px-3 font-bold">Advance Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-shadow-darker/5">
                  {leadQuotations.map((q: any) => (
                    <tr key={q.id} className="hover:bg-transparent transition-colors">
                      <td className="py-3 px-3 font-bold text-primary-dark">
                        {q.number || 'Draft Quote'}
                      </td>
                      <td className="py-3 px-3 text-secondary">{formatDate(q.created_at)}</td>
                      <td className="py-3 px-3 text-slate-700">
                        {q.items?.length
                          ? `${q.items.length} item(s) (${q.items[0]?.description || 'Custom Trophy'})`
                          : 'General Estimate'}
                      </td>
                      <td className="py-3 px-3 font-bold text-emerald-800">
                        ₹{(q.grand_total || q.total_amount || q.total || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3">
                        {q.advance_amount ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                            ₹{q.advance_amount} Adv Paid
                          </span>
                        ) : (
                          <span className="text-secondary text-[10px]">No advance recorded</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Link
                          to={`/quotations/edit/${q.id}`}
                          className="neo-btn text-[11px] px-3 py-1 font-bold inline-flex items-center gap-1 text-primary"
                        >
                          View / Edit
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-shadow-darker/10">
                {leadQuotations.map((q: any) => (
                  <div key={q.id} className="py-4 space-y-3">
                    <div className="flex justify-between items-start gap-3">
                      <div>
                        <div className="font-bold text-primary-dark">{q.number || 'Draft Quote'}</div>
                        <div className="text-[10px] text-secondary mt-0.5">{formatDate(q.created_at)}</div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="font-bold text-emerald-800">
                          ₹{(q.grand_total || q.total_amount || q.total || 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>

                    <div className="bg-shadow-darker/5 p-2 rounded-lg text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">Items:</span>
                        <span className="text-slate-700 truncate max-w-[150px]">
                          {q.items?.length
                            ? `${q.items.length} item(s) (${q.items[0]?.description || 'Custom Trophy'})`
                            : 'General Estimate'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-secondary font-medium">Advance:</span>
                        <span>
                          {q.advance_amount ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              ₹{q.advance_amount} Adv Paid
                            </span>
                          ) : (
                            <span className="text-secondary text-[10px]">No advance recorded</span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-end pt-2">
                      <Link
                        to={`/quotations/edit/${q.id}`}
                        className="neo-btn text-[11px] px-4 py-1.5 font-bold inline-flex items-center gap-1 text-primary w-full justify-center"
                      >
                        View / Edit
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CONVERSATION: the whole chat, customer's messages and ours */}
      {activeTab === 'conversation' && (
        <LeadConversationPanel
          leadName={lead.name || 'Customer'}
          phone={lead.phone || (lead as any).whatsapp_number}
          savedByLead={messages}
          createdAt={toMs(lead.created_at)}
          closedAt={toMs((lead as any).stageEnteredAt) || toMs((lead as any).updated_at)}
          open={isOpenLead(lead, stageLabelMap)}
          composer={
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-primary-dark flex items-center gap-1.5">
                  <Phone size={13} className="text-emerald-600" />
                  Reply on WhatsApp
                </label>
                <span className="text-[10px] text-secondary">
                  Target: {lead.phone || 'No phone number'}
                </span>
              </div>

              {/* Variable Chips */}
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className="text-[10px] font-bold text-secondary uppercase">Quick Variables:</span>
                {[
                  { label: 'Customer Name', value: lead.name },
                  { label: 'Stage', value: currentStageLabel },
                  { label: 'Quantity', value: lead.required_quantity ? `${lead.required_quantity} pcs` : '' },
                  { label: 'Event', value: lead.event_name || '' },
                  { label: 'Delivery Date', value: lead.delivery_date || '' },
                ]
                  .filter((chip) => Boolean(chip.value))
                  .map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setComposerText((prev) => `${prev} ${chip.value} `.trim())}
                      className="px-2 py-0.5 rounded-md bg-transparent hover:bg-slate-200 border border-slate-200 text-primary-dark font-medium transition-colors"
                    >
                      + {chip.label}
                    </button>
                  ))}
              </div>

              <textarea
                className="neo-input w-full text-xs min-h-[85px] resize-y"
                placeholder={`Hi ${lead.name}, regarding your trophy enquiry for ${lead.event_name || 'your event'}...`}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
              />

              <div className="flex items-center justify-between flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setComposerText(
                      `Hi ${lead.name}, thank you for contacting EcoTrophy! We have received your enquiry for ${lead.required_quantity || ''
                      } trophies and our team is reviewing your requirements.`
                    )
                  }
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  Use Greeting Template
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/whatsapp-automation?leadId=${lead.id}&phone=${lead.phone}`
                      )
                    }
                    disabled={!lead.phone}
                    className="neo-btn-primary text-xs px-4 py-2 font-bold flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm disabled:opacity-50"
                  >
                    <MessageSquare size={14} /> Open Live Chat
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const text = composerText.trim() || `Hi ${lead.name}, regarding your trophy enquiry with EcoTrophy:`;
                      openWhatsAppWebDirect(lead.phone || '', text);
                    }}
                    disabled={!lead.phone}
                    className="neo-btn text-xs px-3 py-2 font-semibold flex items-center gap-1.5 text-secondary hover:text-primary-dark disabled:opacity-50"
                    title="Open in WhatsApp Web"
                  >
                    <ExternalLink size={13} /> WhatsApp Web
                  </button>
                </div>
              </div>
            </div>
          }
        />
      )}

      {/* TAB 5: STAGE TRANSITION & NOTIFICATION HISTORY */}
      {activeTab === 'history' && (
        <LeadTimeline lead={lead} notes={allNotes} quotations={leadQuotations} activities={activities} />
      )}

      </div>

      <LeadSidebar
        followUp={{
          date: lead.next_follow_up_date ? String(lead.next_follow_up_date) : undefined,
          reason: lead.followup_reason,
          overdue: Boolean(lead.next_follow_up_date) && toMs(lead.next_follow_up_date) > 0 && toMs(lead.next_follow_up_date) < new Date(new Date().setHours(0, 0, 0, 0)).getTime()
        }}
        onOpenNotes={() => setNotesDrawerOpen(true)}
        onEditDetails={() => setActiveTab('details')}
        requirement={lead.requirement}
        qualification={lead.qualification_status}
        suggestedReply={lead.suggested_reply}
        facts={[
          { label: 'Event', value: (lead as any).event_name || lead.event_type },
          { label: 'Trophy type', value: lead.trophy_type },
          { label: 'Budget', value: lead.budget ? String(lead.budget) : undefined },
          { label: 'Source', value: lead.source },
          { label: 'Campaign', value: lead.campaign_name },
          { label: 'Customer', value: lead.is_repeat_customer || lead.customer_lifecycle === 'repeat_customer' ? 'Repeat customer' : lead.customer_lifecycle === 'existing_customer' ? 'Existing customer' : 'New customer' }
        ]}
        badges={
          lead.intent_tier
            ? [
                <span
                  key="intent"
                  title={lead.intent_reasons?.join(', ') || ''}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${lead.intent_tier === 'HIGH' ? 'bg-warning/15 text-[#8A5300]' : 'bg-surface text-secondary'}`}
                >
                  {lead.intent_tier === 'HIGH' && <Flame size={12} aria-hidden />}
                  {lead.intent_tier.charAt(0) + lead.intent_tier.slice(1).toLowerCase()} intent
                </span>
              ]
            : []
        }
        auditScore={lead.sales_audit?.total_score}
        onOpenAudit={() => setShowAuditModal(true)}
        company={
          (lead as any).company_intelligence?.status === 'success' && (lead as any).company_intelligence?.data
            ? {
                name: (lead as any).company_intelligence.data.name || lead.company || '',
                description: (lead as any).company_intelligence.data.description,
                website: (lead as any).company_intelligence.data.website,
                logo: (lead as any).company_intelligence.data.logo_url,
                enriched: true
              }
            : lead.company || lead.organization
              ? { name: lead.company || lead.organization || '', enriched: false }
              : undefined
        }
        onEnrich={handleEnrichCompany}
        enriching={isEnriching}
        quotations={leadQuotations.map((q: any) => ({
          id: q.id,
          label: q.number || 'Draft quote',
          amount: `₹${Number(q.grand_total || q.total_amount || q.total || 0).toLocaleString('en-IN')}`,
          href: `/quotations/edit/${q.id}`
        }))}
        newQuotationHref={`/quotations/new?lead_id=${lead.id}&name=${encodeURIComponent(lead.name)}&phone=${encodeURIComponent(lead.phone || '')}&company=${encodeURIComponent(lead.company || '')}`}
      />
      </div>

      {/* Confirmation & Notification Dispatch Modal */}
      <StageChangeConfirmModal
        isOpen={stageModalState.isOpen}
        lead={lead}
        fromStage={stageModalState.fromStage}
        toStage={stageModalState.toStage}
        pipelineId={activePipeline.id}
        pipelineName={activePipeline.name}
        onClose={() =>
          setStageModalState({
            isOpen: false,
            fromStage: { id: '', label: '' },
            toStage: { id: '', label: '' },
          })
        }
        onSuccess={(res) => {
          setFeedback(res.message);
        }}
      />

      {/* Slide-over Notes & Reminders Drawer */}
      <LeadNotesDrawer
        isOpen={notesDrawerOpen}
        lead={lead}
        stageName={currentStageLabel}
        onClose={() => setNotesDrawerOpen(false)}
      />

      {/* 100-Mark Sales Quality Audit Modal */}
      <SalesQualityAuditModal
        lead={lead}
        isOpen={showAuditModal}
        onClose={() => setShowAuditModal(false)}
        onAuditUpdated={(newAudit) => {
          setLead((prev) => (prev ? { ...prev, sales_audit: newAudit } : null));
          setFeedback('Sales Quality Audit updated successfully!');
        }}
      />

      {/* Lost Lead Intelligence Diagnostic Modal */}
      <LostLeadIntelligenceModal
        lead={lead}
        isOpen={showLostModal}
        onClose={() => setShowLostModal(false)}
        onSave={(lostData) => {
          setLead((prev) =>
            prev
              ? {
                ...prev,
                status: 'lost_cancelled',
                lost_intelligence: lostData,
              }
              : null
          );
          setFeedback('Lost Lead Intelligence logged and annual win-back scheduled.');
        }}
      />

      {/* Submit / Edit Design Request Modal */}
      {showEditBriefModal && lead && (
        <SubmitDesignRequestModal
          isOpen={showEditBriefModal}
          lead={lead}
          onClose={() => setShowEditBriefModal(false)}
          onSuccess={() => {
            setShowEditBriefModal(false);
            setFeedback('Design Brief specifications updated successfully.');
          }}
        />
      )}

      {/* Production Specifications & Parameters Modal */}
      {showProductionSpecsModal && lead && (
        <ProductionSpecsModal
          isOpen={showProductionSpecsModal}
          lead={lead}
          initialTab={productionSpecsMode}
          onClose={() => setShowProductionSpecsModal(false)}
          onSuccess={() => {
            setShowProductionSpecsModal(false);
            setFeedback('Production specifications updated successfully.');
          }}
        />
      )}

      {/* Production Factory Job Card / Work Order Modal */}
      {showJobCardModal && lead && (
        <ProductionJobCardModal
          isOpen={showJobCardModal}
          lead={lead}
          onClose={() => setShowJobCardModal(false)}
          onOpenSpecsModal={() => {
            setShowJobCardModal(false);
            setShowProductionSpecsModal(true);
          }}
        />
      )}

      {/* Project-based Manufacturing Progress Modal */}
      {showProductionProgressModal && lead && (
        <ProductionProgressModal
          isOpen={showProductionProgressModal}
          lead={lead}
          onClose={() => setShowProductionProgressModal(false)}
        />
      )}
    </div>
  );
}



