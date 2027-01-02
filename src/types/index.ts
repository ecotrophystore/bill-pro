import { Timestamp } from 'firebase/firestore';

/**
 * One amount received from a customer (`payments` collection). Linked to a bill,
 * to a quotation (advance before any bill), or to nothing yet ('none' = unallocated).
 * See src/utils/receipts.ts for how these are counted.
 */
export interface PaymentRecord {
  id: string;
  /** Empty string when linked_document_type is 'none'. */
  linked_document_id: string;
  linked_document_type: 'invoice' | 'cash_memo' | 'proforma_invoice' | 'quotation' | 'none';
  linked_document_number?: string;
  customer_id?: string;
  customer_name?: string;
  kind?: 'advance' | 'payment';
  amount: number;
  method: string;
  date: string;
  reference_number?: string;
  note?: string;
  status: 'completed' | 'voided';
  void_reason?: string;
  source?: 'manual' | 'ai_agent' | 'reconciliation' | 'migration';
  /** Trail kept after a quotation / proforma is converted and the receipt moves to the bill. */
  quotation_id?: string;
  quotation_number?: string;
  proforma_id?: string;
  proforma_number?: string;
  created_at: Timestamp;
  created_by: string;
}

export type UserRole = 'admin' | 'hr' | 'sales' | 'marketing' | 'user' | 'accounts' | 'design' | 'production';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  /** Sign-up approval: new → pending (request sent) → approved / declined; removed = access taken away. */
  access_status?: 'new' | 'pending' | 'approved' | 'declined' | 'removed';
  personal_email?: string;
  company_email?: string;
  requested_at?: unknown;
  department?: string;
  designation?: string;
  phone?: string;
  joined_date?: string;
  manager_id?: string;
  work_type?: 'full_time' | 'part_time' | 'contract';
  access_overrides?: Partial<Record<string, 'none' | 'view' | 'edit' | 'approve'>>;
  offboarded_at?: unknown;
  invited?: boolean;
  created_at: Timestamp;
}

export interface Customer {
  id: string;
  name: string;
  gst_number?: string;
  billing_address?: string;
  shipping_address?: string;
  email?: string;
  phone?: string;
  whatsapp_number?: string;
  facebook_id?: string;
  instagram_id?: string;
  type?: 'business' | 'individual'; // New: categorizing customer type
  customer_type?: 'new' | 'existing' | 'repeat';
  total_enquiries_count?: number;
  total_orders_count?: number;
  notes?: string;
  created_at: Timestamp;
  updated_at?: Timestamp;
}

export interface Product {
  id: string;
  name: string;
  description?: string;
  hsn_code: string;
  retail_price: number;    // Changed: specific price tiers
  wholesale_price: number; // New: wholesale support
  tax_percentage: number;
  category?: string;       // New: for nature (e.g., Trophy)
  size?: string;           // New: for specifications
  specifications?: string[]; // New: list of tags (Nature, Specs)
  stockQuantity?: number;
  costPrice?: number;
  unit?: string;
  priceHistory?: {
    date: any;
    price: number;
    vendorName: string;
    purchaseId: string;
  }[];
  created_at: Timestamp;
  source?: 'manual' | 'purchase';
  sku?: string;
}

export interface LineItem {
  product_id?: string;
  description: string;
  desc?: string;
  hsn_code: string;
  quantity: number;
  rate: number;
  tax_percentage: number;
  tax_amount?: number;
  line_total?: number;
  priceTier?: 'retail' | 'wholesale';
  unit?: string;
}

export interface DocumentVersion {
  versionNumber: number;
  versionLabel?: string;
  createdAt?: any;
  createdBy?: string;
  notes?: string;
  data: {
    items: LineItem[];
    subtotal: number;
    tax_total: number;
    grand_total: number;
    discount_percent?: number;
    discount_amount?: number;
    charge_amount?: number;
    advance_amount?: number;
    advance_payment_method?: string;
    advance_payment_date?: any;
    advance_reference_number?: string;
    notes?: string;
    terms?: string;
    custom_date?: string;
    [key: string]: any;
  };
}

export interface Quotation {
  id: string;
  number: string;
  customer_id: string;
  customer_name?: string;
  customer_type?: 'gst' | 'non_gst';
  customer_address?: string;
  customer_state?: string;
  customer_gstin?: string;
  status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'convert_requested' | 'converted';
  items: LineItem[];
  subtotal: number;
  tax_total: number;
  grand_total: number;
  advance_amount?: number;
  advance_payment_method?: string;
  advance_payment_date?: any;
  advance_reference_number?: string;
  /** Sum of completed advance receipts (payments rows) on this quotation. */
  advance_received_total?: number;
  advance_count?: number;
  terms?: string;
  notes?: string;
  validity_days?: number;
  version?: number;
  versions?: DocumentVersion[];
  conversion_status?: 'converted';
  convertedToProforma?: boolean;
  linked_proforma_id?: string;
  proformaInvoiceId?: string;
  proformaInvoiceNumber?: string;
  linked_memo_id?: string;
  linked_invoice_id?: string;
  payment_method_to_show?: 'Bank Details' | 'UPI Details' | 'GPay Details' | 'All Payment Details' | 'None';
  created_by: string;
  created_at: Timestamp;
}

export interface Invoice {
  id: string;
  number: string; // format: ECO/YYYY/0001
  customer_id: string;
  customer_name?: string;
  is_gst: boolean; // OFF=cash memo
  is_locked: boolean;
  status: 'draft' | 'finalized' | 'cancelled';
  payment_status: 'unpaid' | 'partial' | 'paid';
  items: LineItem[];
  subtotal: number;
  cgst: number;
  sgst_igst: number;
  tax_total: number;
  round_off: number;
  grand_total: number;
  advance_amount?: number;
  balance_amount?: number;
  payment_history?: string[]; // IDs of PaymentRecords
  linked_quotation_id?: string;
  linked_proforma_id?: string;
  sourceDocumentType?: string;
  sourceProformaId?: string;
  sourceProformaNumber?: string;
  payment_method_to_show?: 'Bank Details' | 'UPI Details' | 'GPay Details' | 'All Payment Details' | 'None';
  created_by: string;
  created_at: Timestamp;
  amount_in_words: string;
}

export interface CashMemo extends Omit<Invoice, 'number'> {
  number: string; // format: MEMO/YYYY/0001
  walk_in_customer?: boolean;
}

export interface ProformaInvoice extends Omit<Invoice, 'number' | 'status'> {
  number: string; // format: PI/YYYY/0001
  status: 'draft' | 'finalized' | 'cancelled' | 'converted';
  sourceDocumentType?: string;
  sourceQuotationId?: string;
  sourceQuotationNumber?: string;
  version?: number;
  versions?: DocumentVersion[];
}

export interface PurchaseItem {
  itemName: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Purchase {
  id: string;
  status: 'draft' | 'uploaded' | 'processing' | 'extracting' | 'classifying' | 'review_ready' | 'submitted' | 'pending_approval' | 'approved' | 'confirmed' | 'rejected' | 'needs_revision' | 'extraction_failed' | 'pending' | 'bank_transfer' | 'cleared' | 'flagged';
  userId: string;
  category: string;
  vendor: {
    name: string;
    address?: string;
    gst_number?: string;
    phone?: string;
  };
  invoice: {
    invoice_number: string;
    invoice_date: string;
    payment_method: string;
  };
  items: PurchaseItem[];
  taxAmount: number;
  grandTotal: number;
  overallConfidence: number;
  duplicateDetected: boolean;
  manualReviewRequired?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  // Fallback for Purchases.tsx display logic temporarily
  amount: number;
  reference?: string;
  date?: Timestamp;
}

export interface AILearningFeedback {
  id?: string;
  purchaseId: string;
  userId: string;
  field: string;
  predictedValue: any;
  correctedValue: any;
  timestamp: Timestamp;
}

export interface Transaction {
  id: string;
  bank_transaction_id: string;
  date: Timestamp;
  amount: number;
  description: string;
  type: 'credit' | 'debit';
  match_status: 'matched' | 'unmatched' | 'pending_review' | 'approved_advance' | 'approved_expense' | 'ignored';
  suggested_action?: 'partial_payment' | 'advance_payment' | 'expense' | 'unknown';
  category?: 'Sales' | 'Purchase' | 'Maintenance' | 'Assets' | 'Salary' | 'Taxes' | 'General' | string;
  matched_id?: string; // ID of invoice or purchase
  confidence_score?: number;
  match_explanation?: string;
  metadata?: {
    suggested_doc_id?: string;
    suggestion_reason?: string;
  };
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  user_id: string;
  is_read: boolean;
  created_at: Timestamp;
}

export interface Settings {
  // Company Details
  companyName: string;
  companyLogo?: string;
  companyAddress: string;
  companyCity: string;
  companyState: string;
  companyPincode: string;
  companyGstin: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;

  // Bank Details
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  ifscCode: string;
  branchName: string;

  // UPI Details
  upiId: string;
  upiPaymentLink: string;
  qrCode?: string;

  // GPay Details
  gpayNumber: string;
  gpayHolderName: string;

  // Other Details
  termsAndConditions: string;
  gstTermsAndConditions?: string;
  nonGstTermsAndConditions?: string;
  notes: string;
  authorizedSignature?: string;
  defaultGst: number;

  // Global settings (existing)
  invoice_prefix: string;
  quotation_prefix?: string;
  proforma_prefix?: string;
  memo_prefix?: string;

  quotation_format?: string;
  proforma_format?: string;
  invoice_format?: string;
  memo_format?: string;

  quotation_year?: string;
  proforma_year?: string;
  invoice_year?: string;
  memo_year?: string;

  quotation_next_number?: number;
  proforma_next_number?: number;
  invoice_next_number?: number;
  memo_next_number?: number;

  email_list: string[];
  weekly_report_day: string;
  monthly_report_date: number;
  allow_backdate_days: number;

  // Meta / social integrations
  metaAppId?: string;
  metaAppSecret?: string;
  metaWebhookVerifyToken?: string;
  metaWebhookCallbackUrl?: string;
  metaPageId?: string;
  instagramAccountId?: string;
  whatsappBusinessAccountId?: string;
  whatsappPhoneNumberId?: string;
  whatsappWebhookCallbackUrl?: string;
  facebookWebhookSubscribed?: boolean;
  instagramWebhookSubscribed?: boolean;
  whatsappWebhookSubscribed?: boolean;
  metaWhatsAppAccessToken?: string;
}

export interface StatementUploadLog {
  id: string;
  bank_name: string;
  start_date: Timestamp;
  end_date: Timestamp;
  upload_date: Timestamp;
  uploaded_by: string;
}

export interface CustomerAdvance {
  id: string;
  customer_id: string;
  amount: number;
  available_credit: number;
  date: Timestamp;
  reference_number: string;
  transaction_id: string;
}

export interface ExpenseRecord {
  id: string;
  transaction_id: string;
  date: Timestamp;
  amount: number;
  category: 'Vendor Purchase' | 'Production Material' | 'Maintenance' | 'Asset Purchase' | 'Salary' | 'Utilities' | 'Transportation' | 'Office Expense' | 'Other';
  description: string;
  vendor?: string;
  status: 'pending_review' | 'approved';
  created_at: Timestamp;
}

export type LeadPlatform = 'meta' | 'google' | 'manual' | 'test';
export type LeadIngestStatus = 'received' | 'created' | 'matched' | 'duplicate' | 'failed';

export interface StageHistoryEntry {
  from_stage: string;
  to_stage: string;
  changed_by: string;
  changed_by_name?: string;
  changed_at: any;
  note?: string;
  notification_triggered?: boolean;
}

export interface NotificationHistoryEntry {
  id: string;
  stage_id: string;
  stage_name: string;
  channel: 'whatsapp' | 'sms' | 'email';
  recipient: string;
  message: string;
  status: 'sent' | 'pending' | 'failed' | 'skipped';
  sent_at: any;
  sent_by: string;
  error?: string;
}

export interface PipelineRule {
  id: string;
  pipeline_id: string;
  name: string;
  description?: string;
  is_active: boolean;
  priority: number;
  field: 'required_quantity' | 'value' | 'customer_type' | 'source' | 'event_type' | 'category' | 'location' | 'urgency' | 'is_repeat_customer' | 'budget';
  operator: 'equals' | 'greater_than_or_equal' | 'less_than_or_equal' | 'between' | 'in' | 'contains';
  value: any;
  secondary_value?: any;
}

export type StageMovePromptMode = 'ask' | 'auto_send' | 'without_message';

export interface StageMessageConfig {
  id: string;
  stage_id: string;
  stage_name: string;
  pipeline_id?: string;
  whatsapp_enabled: boolean;
  whatsapp_template: string;
  sms_enabled: boolean;
  sms_template: string;
  email_enabled: boolean;
  email_subject?: string;
  email_template: string;
  delay_minutes?: number;
  is_active: boolean;
  move_prompt_mode?: StageMovePromptMode;
}

export interface LeadMockup {
  id: string;
  version: number;
  url: string;
  filename: string;
  uploaded_by: string;
  uploaded_at: string;
  notes?: string;
  status: 'draft' | 'shared_with_client' | 'approved' | 'rejected';
}

export interface ProductionBatchStage {
  id: string;
  name: string;
  target_quantity: number;
  completed_quantity: number;
  unit?: string;
  notes?: string;
  order: number;
}

export interface ProductionProgressLog {
  id: string;
  stage_id: string;
  stage_name: string;
  quantity: number;
  cumulative_after: number;
  operator_name: string;
  operator_id?: string;
  shift?: string;
  timestamp: string;
  notes?: string;
}

export interface Lead {
  id: string;
  name: string;
  company?: string;
  organization?: string;
  phone?: string;
  email?: string;
  location?: string;
  required_quantity?: string | number;
  event_name?: string;
  event_date?: string;
  delivery_date?: string;
  trophy_size?: string;
  sales_person?: string;
  design_person?: string;
  production_person?: string;
  artwork_url?: string;
  design_notes?: string;
  vector_file_url?: string;
  design_status?: 'pending_brief' | 'in_progress' | 'proof_sent' | 'revisions_requested' | 'approved';
  design_stage_id?: string;
  mockups?: LeadMockup[];
  // Creative / Design Brief Specifications
  concept?: string;
  concept_notes?: string;
  brand_colors?: string;
  reference_designs?: string[];
  shapes?: string;
  theme?: string;
  material?: string;
  model_variants?: string;
  design_deadline?: string;
  production_deadline?: string;
  production_stage_id?: string;
  production_status?: 'pending' | 'in_production' | 'qc_passed' | 'qc_failed' | 'packed' | 'dispatched';
  qc_photo_url?: string;
  qc_notes?: string;
  dispatch_date?: string;
  dispatch_courier?: string;
  dispatch_awb?: string;
  tracking_number?: string;
  // Dedicated Production & Manufacturing Specifications
  materials_stock_status?: 'in_stock' | 'need_to_buy' | 'partially_available' | 'ordered';
  materials_to_buy?: string;
  trophy_materials_used?: string;
  single_box_size?: string;
  master_box_size?: string;
  delivery_mode?: 'courier' | 'bus' | 'flight' | 'train' | 'local_hand_delivery' | 'customer_pickup';
  delivery_details?: string;
  delivery_location?: string;
  prototype_status?: 'not_required' | 'needed' | 'sample_in_progress' | 'sample_ready' | 'client_approved';
  prototype_notes?: string;
  prototype_photo_url?: string;
  // Project-based Quantity Production Tracking
  production_batch_stages?: ProductionBatchStage[];
  production_batch_logs?: ProductionProgressLog[];
  production_overall_progress?: number;
  source: string;
  platform: LeadPlatform;
  campaign?: string;
  campaign_id?: string;
  ad_id?: string;
  form_id?: string;
  owner_id?: string;
  pipeline_id?: string;
  status: string;
  reason?: string;
  followup_reason?: string;
  normalized_phone?: string;
  normalized_email?: string;
  last_event_id?: string;
  next_follow_up_date?: Timestamp;
  created_at: Timestamp;
  updated_at?: Timestamp;
  value?: number;
  cost?: number;
  // History & audit trail
  stage_history?: StageHistoryEntry[];
  notification_history?: NotificationHistoryEntry[];
  notifications_sent?: Record<string, boolean>;
  // WhatsApp automation fields
  source_whatsapp_number?: string;
  source_whatsapp_label?: string;
  source_session_id?: string;
  stageEnteredAt?: Timestamp;
  lastCustomerReplyAt?: Timestamp;
  whatsappOptedOut?: boolean;
  leadStatus?: 'active' | 'won' | 'lost';
  // AI Qualification & WhatsApp Inbound Analysis
  qualification_status?: 'Qualified' | 'Not Qualified' | 'Needs Follow-up';
  qualification_reason?: string;
  confidence_score?: number;
  urgency?: 'low' | 'medium' | 'high';
  requirement?: string;
  budget?: string;
  timeline?: string;
  flag_for_review?: boolean;
  suggested_reply?: string;
  next_action?: string;
  // Customer & Meta Omnichannel tracking
  customer_id?: string;
  is_repeat_customer?: boolean;
  customer_lifecycle?: 'new_customer' | 'existing_customer' | 'repeat_customer';
  whatsapp_number?: string;
  facebook_profile?: string;
  instagram_profile?: string;
  campaign_name?: string;
  ad_name?: string;
  ad_set_name?: string;
  event_type?: string;
  trophy_type?: string;
  customer_type?: string;
  last_message?: string;
  last_message_channel?: 'whatsapp' | 'facebook_messenger' | 'facebook_lead_ad' | 'instagram' | 'email';
  last_message_time?: any;
  // Notes & Reminder metadata
  notes?: string;
  summary?: string;
  notes_count?: number;
  active_reminder?: {
    note_id?: string;
    datetime: any;
    title: string;
    status: ReminderStatus;
    priority?: NotePriority;
    alarm_enabled?: boolean;
  };
  // EcoTrophy AI Sales Intelligence Extensions
  intent_tier?: 'HIGH' | 'MEDIUM' | 'LOW';
  intent_score?: number; // 0 - 100
  intent_reasons?: string[];
  fits_score?: number; // 0 - 15
  fits_data?: FITSQualificationData;
  sales_audit?: SalesQualityAudit;
  prosper_breakdown?: PROSPERBreakdown;
  lost_intelligence?: LostLeadIntelligence;
  contextual_guide_dismissed?: boolean;
  contextual_probing_questions?: Array<{
    english: string;
    tanglish: string;
    purpose: string;
  }>;
}

export interface FITSQualificationData {
  fit_status: 'fit' | 'partial' | 'unfit';
  fit_notes?: string;
  intent_level: 'high' | 'medium' | 'low';
  event_importance?: string; // e.g. Annual Day, Sports Meet, Corporate Gala
  decision_maker?: string;
  timeline_date?: string;
  delivery_pincode?: string;
  urgency_status?: 'normal' | 'urgent' | 'critical';
  scope_quantity?: number;
  scope_budget_limit?: number;
  scope_material_preference?: string;
  completed_at?: any;
}

export type ProsperStepStatus = 'completed' | 'weak' | 'missing';

export interface PROSPERBreakdown {
  // Exact EcoTrophy 7-Step PROSPER Framework (Sum = 40 Marks)
  pitch: number;                 // 0 - 5 Marks (Value hook & in-house craft)
  rapport: number;               // 0 - 5 Marks (Warm greeting & language mirroring)
  open_questions: number;        // 0 - 6 Marks (Event format & diagnostic discovery)
  story: number;                 // 0 - 5 Marks (Customer success stories & social proof)
  proposal: number;              // 0 - 7 Marks (Good-Better-Best options & 2D mockup)
  eliminate_objections: number;  // 0 - 6 Marks (Reframing price, samples & deadlines)
  reserve_close: number;         // 0 - 6 Marks (Production slot urgency & 50% advance)

  step_status?: {
    pitch: ProsperStepStatus;
    rapport: ProsperStepStatus;
    open_questions: ProsperStepStatus;
    story: ProsperStepStatus;
    proposal: ProsperStepStatus;
    eliminate_objections: ProsperStepStatus;
    reserve_close: ProsperStepStatus;
  };
  next_best_action?: string;
  suggested_whatsapp_draft?: string;
  coaching_tips: string[];

  // Compatibility aliases
  prepare_probe?: number;
  rapport_receptivity?: number;
  outline_options?: number;
  solve_objections?: number;
  propose_next_steps?: number;
  execute_terms?: number;
  reengage_reinforce?: number;
}

export interface SalesQualityAudit {
  total_score: number;               // 0 - 100
  sla_score: number;                 // 0 - 10
  followup_score: number;            // 0 - 15
  appointment_design_score: number;  // 0 - 10
  fits_score: number;                // 0 - 15
  prosper_score: number;             // 0 - 40
  call_whatsapp_quality_score: number; // 0 - 10
  last_audited_at?: any;
  audited_by?: 'ai_engine' | 'manager';
  audit_notes?: string[];
}

export interface LostLeadIntelligence {
  primary_reason: 'price_budget' | 'timeline_delivery' | 'sales_mistake' | 'process_bottleneck' | 'external_cancelled' | 'ghosted_unresponsive';
  sub_reason?: string;
  lost_to_competitor?: string;
  competitor_price?: number;
  salesperson_mistake?: string; // e.g. "Price Dropper", "Quotation Dumper", "SLA Breach", "Follow-up Delay"
  recovery_strategy?: string;
  winback_eligible: boolean;
  winback_scheduled_date?: any;
  manager_reviewed: boolean;
  logged_at?: any;
}

export type NotePriority = 'low' | 'medium' | 'high' | 'urgent';
export type NoteCategory = 'general' | 'call' | 'whatsapp' | 'meeting' | 'task' | 'stage_blocker';
export type ReminderStatus = 'pending' | 'triggered' | 'snoozed' | 'completed' | 'dismissed';

export interface TaggedUser {
  id: string;
  name: string;
  email?: string;
  role?: string;
}

export interface NoteChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface LeadNote {
  id: string;
  lead_id: string;
  lead_name?: string;
  company?: string;
  phone?: string;
  pipeline_id?: string;
  stage_id?: string;
  stage_name?: string;
  author_id: string;
  author_name: string;
  author_email?: string;
  content: string;
  category: NoteCategory;
  priority: NotePriority;
  is_pinned?: boolean;

  // Tagged Team Members
  tagged_users: TaggedUser[];

  // Reminder & Alarm Specs
  has_reminder: boolean;
  reminder_datetime?: any; // Firestore Timestamp, Date, or ISO string
  reminder_status?: ReminderStatus;
  alarm_enabled?: boolean;
  alarm_sound?: 'chime' | 'digital' | 'bell' | 'urgent';
  snoozed_until?: any;
  completed_at?: any;
  completed_by?: string;

  // Checklist Action Items
  checklist?: NoteChecklistItem[];

  created_at: any;
  updated_at?: any;
}

export interface LeadIntakeEvent {
  id: string;
  event_id: string;
  source: string;
  platform: LeadPlatform;
  status: LeadIngestStatus;
  lead_id?: string;
  message?: string;
  error?: string;
  raw_payload?: unknown;
  created_at: Timestamp;
}

export interface LeadActivity {
  id: string;
  lead_id: string;
  type: 'lead.created' | 'lead.updated' | 'lead.matched' | 'lead.duplicate' | 'message.template.prepared' | 'message.template.queued';
  message: string;
  actor: 'system' | string;
  created_at: Timestamp;
}

export type MessageTemplateChannel = 'whatsapp' | 'email' | 'sms' | 'note';

export interface MessageTemplate {
  id: string;
  name: string;
  channel: MessageTemplateChannel;
  pipeline_id?: string;
  trigger_stage_id?: string;
  subject?: string;
  body: string;
  is_active: boolean;
  created_at: Timestamp;
  updated_at?: Timestamp;
}

export interface MessageQueueItem {
  id: string;
  lead_id: string;
  template_id: string;
  pipeline_id: string;
  channel: MessageTemplateChannel | 'note';
  subject?: string;
  body: string;
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'canceled' | 'skipped';
  created_by?: string;
  error?: string;
  created_at: Timestamp;
  updated_at?: Timestamp;
  // Automation fields (optional – only present for automation-sourced queue items)
  source?: 'automation' | 'manual';
  automationId?: string;
  enrollmentId?: string;
  templateLanguage?: string;
  variables?: Record<string, string>;
  scheduledAt?: Timestamp;
  idempotencyKey?: string;
  metaMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  attemptCount?: number;
  sentAt?: Timestamp;
  deliveredAt?: Timestamp;
  readAt?: Timestamp;
  failedAt?: Timestamp;
  recipient?: string;
  phone?: string;
}

export interface PipelineStage {
  id: string;
  label: string;
  required_fields?: string[]; // New: configurable stage validation requirements (e.g. ['phone', 'email'])
  move_prompt_mode?: StageMovePromptMode;
}

export interface Pipeline {
  id: string;
  name: string;
  scenario?: string;
  is_default?: boolean;
  pipeline_type?: 'sales' | 'design' | 'production';
  /** Tab position on the pipeline board (lower = further left). Set by dragging tabs. */
  sort_order?: number;
  stages: PipelineStage[];
  created_at: Timestamp;
  updated_at?: Timestamp;
  welcome_enabled?: boolean;
  welcome_stage_id?: string;
  welcome_template_id?: string;
}

export const DEFAULT_DESIGN_STAGES: PipelineStage[] = [
  { id: 'concept_creation', label: '1. Concept Creation' },
  { id: 'mockup_drafting', label: '2. Mockup Drafting (v1)' },
  { id: 'client_proofing', label: '3. Client Proofing' },
  { id: 'revision_needed', label: '4. Revision Needed' },
  { id: 'final_artwork_ready', label: '5. Final Artwork / Vector Ready' },
];

export const DEFAULT_DESIGN_PIPELINE: Pipeline = {
  id: 'design_pipeline',
  name: '🎨 Design Team Pipeline',
  scenario: 'Artwork, Concepts & Mockups',
  is_default: false,
  pipeline_type: 'design',
  stages: DEFAULT_DESIGN_STAGES,
  created_at: new Date() as any,
};

export const DEFAULT_PRODUCTION_STAGES: PipelineStage[] = [
  { id: 'material_prep', label: '1. Material Prep & Cutting' },
  { id: 'uv_laser_engraving', label: '2. UV Print & Laser Engraving' },
  { id: 'assembly_polish', label: '3. Assembly & Polishing' },
  { id: 'quality_check', label: '4. Quality Inspection (QC)' },
  { id: 'ready_for_dispatch', label: '5. Packing & Ready for Dispatch' },
];

export const DEFAULT_PRODUCTION_PIPELINE: Pipeline = {
  id: 'production_pipeline',
  name: '🏭 Production Team Pipeline',
  scenario: 'Cutting, Engraving, Assembly & QC',
  is_default: false,
  pipeline_type: 'production',
  stages: DEFAULT_PRODUCTION_STAGES,
  created_at: new Date() as any,
};

export const ECOTROPHY_SALES_STAGES: PipelineStage[] = [
  { id: 'new_enquiry', label: '1. New Enquiry' },
  { id: 'fits_qualification', label: '2. FITS Qualification' },
  { id: 'requirement_design_finalization', label: '3. Req & Design Finalization' },
  { id: 'quotation', label: '4. Quotation' },
  { id: 'follow_up', label: '5. Follow-up' },
  { id: 'payment', label: '6. Payment' },
  { id: 'order_confirmation', label: '7. Order Confirmation' },
  { id: 'won_lost', label: '8. Won / Lost', required_fields: ['reason'] },
];

export const STANDARD_CRM_STAGES: PipelineStage[] = [
  { id: 'new_enquiry', label: 'New Enquiry' },
  { id: 'requirement_collection', label: 'Requirement Collection' },
  { id: 'requirement_confirmed', label: 'Requirement Confirmed' },
  { id: 'design_stage', label: 'Design Stage' },
  { id: 'design_approval', label: 'Design Approval' },
  { id: 'quotation_sent', label: 'Quotation Sent' },
  { id: 'follow_up', label: 'Follow Up' },
  { id: 'advance_payment', label: 'Advance Payment' },
  { id: 'production', label: 'Production' },
  { id: 'quality_check', label: 'Quality Check' },
  { id: 'ready_for_dispatch', label: 'Ready for Dispatch' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'full_payment', label: 'Full Payment' },
  { id: 'completed', label: 'Completed' },
  { id: 'lost_cancelled', label: 'Lost / Cancelled', required_fields: ['reason'] },
];

export const DEFAULT_QUANTITY_PIPELINES: Pipeline[] = [
  {
    id: 'small_order',
    name: 'Small Order Pipeline',
    scenario: '1–9 Pieces',
    is_default: false,
    stages: STANDARD_CRM_STAGES,
    created_at: new Date() as any,
  },
  {
    id: 'regular_order',
    name: 'Regular Order Pipeline',
    scenario: '10–99 Pieces',
    is_default: true,
    stages: STANDARD_CRM_STAGES,
    created_at: new Date() as any,
  },
  {
    id: 'bulk_order',
    name: 'Bulk Order Pipeline',
    scenario: '100+ Pieces',
    is_default: false,
    stages: STANDARD_CRM_STAGES,
    created_at: new Date() as any,
  },
  {
    id: 'unclassified',
    name: 'Unclassified / Requirement Pending',
    scenario: 'Requirement Pending',
    is_default: false,
    stages: STANDARD_CRM_STAGES,
    created_at: new Date() as any,
  },
  DEFAULT_DESIGN_PIPELINE,
  DEFAULT_PRODUCTION_PIPELINE,
];

export interface Contact {
  id: string;
  organization_id?: string;
  name: string;
  email?: string;
  phone?: string;
  created_at: Timestamp;
  updated_at?: Timestamp;
}

export interface Organization {
  id: string;
  name: string;
  created_at: Timestamp;
  updated_at?: Timestamp;
}

export interface Opportunity {
  id: string;
  lead_id: string;
  contact_id?: string;
  organization_id?: string;
  value: number;
  expected_close_date?: Timestamp;
  status: 'open' | 'won' | 'lost';
  created_at: Timestamp;
  updated_at?: Timestamp;
}

export interface Automation {
  id: string;
  name: string;
  trigger_event: 'stage_change';
  pipeline_id: string;
  trigger_stage_id: string;
  action_type: 'whatsapp' | 'email' | 'sms' | 'stub';
  template_id: string;
  is_active: boolean;
  created_at: Timestamp;
}

export interface AutomationRun {
  id: string;
  lead_id: string;
  automation_id: string;
  trigger_type: string;
  stage_id: string;
  status: 'success' | 'failed' | 'skipped' | 'retry' | 'blocked';
  error_message?: string;
  run_at: Timestamp;
  idempotency_key: string; // combination of leadId_trigger_stage_template
}

export interface AuditLog {
  id: string;
  document_type: 'lead' | 'invoice' | 'cash_memo' | 'proforma_invoice' | 'quotation' | 'permission' | 'settings';
  document_id: string;
  action: 'create' | 'update' | 'delete' | 'permission_change' | 'price_change' | 'reconciliation' | 'automation_edit';
  user_id: string;
  timestamp: Timestamp;
  notes?: string;
}

export type CRMPermissionAction =
  | 'view_lead'
  | 'create_lead'
  | 'edit_lead'
  | 'assign_lead'
  | 'move_stage'
  | 'send_message'
  | 'manage_automation'
  | 'export_data'
  | 'view_audit_logs'
  | 'manage_users'
  | 'view_hr';

export const CRM_ROLE_PERMISSIONS: Record<UserRole, CRMPermissionAction[]> = {
  admin: [
    'view_lead',
    'create_lead',
    'edit_lead',
    'assign_lead',
    'move_stage',
    'send_message',
    'manage_automation',
    'export_data',
    'view_audit_logs',
    'manage_users',
    'view_hr',
  ],
  hr: [
    'export_data',
    'view_audit_logs',
    'manage_users',
    'view_hr',
  ],
  marketing: [
    'view_lead',
    'create_lead',
    'edit_lead',
    'export_data',
  ],
  accounts: [
    'view_lead',
    'move_stage',
    'send_message',
    'view_audit_logs',
  ],
  sales: [
    'view_lead',
    'create_lead',
    'edit_lead',
    'assign_lead',
    'move_stage',
    'send_message',
  ],
  design: [
    'view_lead',
    'edit_lead',
    'move_stage',
    'send_message',
  ],
  production: [
    'view_lead',
    'edit_lead',
    'move_stage',
  ],
  user: [],
};

// ─── WhatsApp Automation Types ────────────────────────────────────────────

export type AudienceMode = 'current_leads' | 'future_leads' | 'current_and_future';
export type ScheduleType = 'immediate' | 'fixed_date' | 'days_after_stage' | 'repeat_followup';
export type AutomationStatus = 'active' | 'paused' | 'draft';
export type EnrollmentStatus = 'scheduled' | 'processing' | 'completed' | 'cancelled' | 'failed';
export type WorkflowNodeType =
  | 'trigger'
  | 'condition'
  | 'delay'
  | 'whatsapp'
  | 'payment_condition'
  | 'production_condition'
  | 'dispatch_condition'
  | 'review_delay'
  | 'stop_condition'
  | 'end'
  | 'add';

export interface WorkflowNodeWarning {
  code: string;
  message: string;
  severity: 'warning' | 'error';
}

export interface WorkflowNodeData {
  title: string;
  summary: string;
  description?: string;
  icon?: string;
  config?: Record<string, any>;
  warnings?: WorkflowNodeWarning[];
}

export interface WorkflowNodeConfig {
  id: string;
  type: WorkflowNodeType;
  data: WorkflowNodeData;
  position?: { x: number; y: number };
}

export interface WorkflowEdgeConfig {
  id: string;
  source: string;
  target: string;
  label?: string;
  type?: string;
}

export interface WhatsAppAutomation {
  id: string;
  name: string;
  status: AutomationStatus;
  pipelineId: string;
  stageId: string;
  audienceMode: AudienceMode;
  scheduleType: ScheduleType;
  fixedScheduledAt?: Timestamp;
  delayDays?: number;
  sendTime?: string;           // HH:MM
  timezone: string;            // e.g. 'Asia/Kolkata'
  repeatEnabled?: boolean;
  repeatEveryDays?: number;
  maxMessagesPerLead?: number;
  // WhatsApp template
  templateId?: string;         // internal message_templates doc id (optional reference)
  metaTemplateName: string;    // exact name in Meta Business Manager
  templateLanguage: string;    // e.g. 'en_US'
  variableMappings?: Record<string, string>; // {{1}} -> 'name', etc.
  // Stop conditions
  stopOnReply: boolean;
  stopOnStageChange: boolean;
  skipWon: boolean;
  skipLost: boolean;
  skipOptedOut: boolean;
  preventDuplicate: boolean;
  workflowNodes?: WorkflowNodeConfig[];
  workflowEdges?: WorkflowEdgeConfig[];
  workflowVersion?: number;
  publishedVersion?: number;
  draftUpdatedAt?: Timestamp;
  publishedAt?: Timestamp;
  // Metadata
  createdBy: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface AutomationEnrollment {
  id: string;
  automationId: string;
  leadId: string;
  enrolledStageId: string;
  enrolledAt: Timestamp;
  scheduledAt: Timestamp;
  currentMessageNumber: number;
  maxMessages: number;
  status: EnrollmentStatus;
  cancelReason?: string;
  idempotencyKey: string;
  lastExecutionAt?: Timestamp;
  nextExecutionAt?: Timestamp;
  processingStartedAt?: Timestamp;
  processingBy?: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}
