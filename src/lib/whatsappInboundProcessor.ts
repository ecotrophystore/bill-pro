import { collection, query, where, getDocs, addDoc, doc, setDoc, updateDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { analyzeIncomingWhatsAppMessage, type WhatsAppAiAnalysisResult } from './whatsappAiAnalyzer';
import { resolveLeadAssignment } from '../services/leadAssignmentService';
import {
  extractCustomerAndCompanyInfo,
  isCustomerEnquiryLead,
  isRealContactName,
} from '../utils/whatsappEnquiryQualifier';
import {
  findExistingCustomer,
  findLeadForWhatsAppContact,
  getKnownStaffPhones,
} from '../services/whatsappCrmSyncService';
import { extractLast10Digits } from '../utils/whatsappNumberUtils';

export interface InboundMessagePayload {
  senderPhone: string;
  senderName?: string;
  messageText: string;
  metaMessageId?: string;
  timestamp?: any;
  mediaUrl?: string;
  mediaType?: 'image' | 'document' | 'audio' | 'video';
}

export interface InboundProcessingOutcome {
  leadId: string;
  isNewLead: boolean;
  leadName: string;
  pipelineStage: string;
  qualificationStatus: string;
  aiAnalysis: WhatsAppAiAnalysisResult;
}

function cleanPhone(raw: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Automatically processes incoming WhatsApp message, runs AI qualification,
 * de-duplicates, and syncs directly into the CRM pipeline.
 */
export async function processInboundWhatsAppMessage(
  payload: InboundMessagePayload
): Promise<InboundProcessingOutcome> {
  if (!db) {
    throw new Error('Firestore database is not initialized.');
  }

  const { senderPhone, senderName = '', messageText, metaMessageId } = payload;
  const formattedPhone = cleanPhone(senderPhone);
  const phone10 = extractLast10Digits(formattedPhone);

  // 0. Exclude messages from known EcoTrophy staff / internal numbers
  if (phone10.length >= 7) {
    const staffPhones = await getKnownStaffPhones();
    if (staffPhones.has(phone10)) {
      const skippedAi = await analyzeIncomingWhatsAppMessage(messageText, formattedPhone, senderName, []);
      return {
        leadId: '',
        isNewLead: false,
        leadName: '',
        pipelineStage: 'skipped_staff',
        qualificationStatus: 'Not Qualified',
        aiAnalysis: { ...skippedAi, is_business_lead: false },
      };
    }
  }

  // 1. Fetch recent INBOUND conversation history for context (never scan outgoing staff replies)
  let history: Array<{ direction: 'inbound' | 'outbound'; content: string }> = [];
  try {
    const msgQuery = query(
      collection(db, 'messages'),
      where('senderPhone', '==', formattedPhone)
    );
    const msgSnap = await getDocs(msgQuery);
    history = msgSnap.docs
      .map(d => ({
        direction: (d.data().direction || 'inbound') as 'inbound' | 'outbound',
        content: d.data().content || '',
      }))
      .filter(m => m.direction === 'inbound' && m.content)
      .slice(-5);
  } catch (e) {
    console.warn('[Inbound Processor] Could not fetch chat history for context:', e);
  }

  // 2. Run AI Sales Qualification & Intent Analysis
  const aiAnalysis = await analyzeIncomingWhatsAppMessage(
    messageText,
    formattedPhone,
    senderName,
    history
  );

  // 3. De-duplication: Match existing lead by normalized phone number
  let leadId = '';
  let isNewLead = false;
  let existingLeadData: any = null;

  try {
    const matched = await findLeadForWhatsAppContact({
      phone: formattedPhone || senderPhone,
      name: senderName,
      email: aiAnalysis.extracted_details.email,
    });
    if (matched) {
      leadId = matched.id;
      existingLeadData = matched.data;
    }
  } catch (e) {
    console.warn('[Inbound Processor] Error during lead de-duplication check:', e);
  }

  const existingCustomer = await findExistingCustomer(
    Array.from(new Set([formattedPhone, senderPhone, phone10].filter(Boolean)))
  );

  const identity = extractCustomerAndCompanyInfo({
    text: messageText,
    senderName,
    pushname: senderName,
    phone: formattedPhone,
    aiName: aiAnalysis.extracted_details.name,
    aiCompany: aiAnalysis.extracted_details.company,
    existingName: existingLeadData?.name || existingCustomer?.name,
    existingCompany: existingLeadData?.company || existingCustomer?.company,
  });

  const leadName = identity.name || (isRealContactName(existingLeadData?.name) ? existingLeadData.name : '');
  const initialStage = 'new_enquiry';

  const isGenuineEnquiry = isCustomerEnquiryLead({
    latestText: messageText,
    combinedText: [...history.map(h => h.content), messageText].join('\n'),
    quantity: aiAnalysis.extracted_details.quantity,
    budget: aiAnalysis.extracted_details.budget,
    aiIsBusinessLead: aiAnalysis.is_business_lead,
    aiClassification: aiAnalysis.classification,
    aiQualificationStatus: aiAnalysis.qualification_status,
    aiRecommendedStage: aiAnalysis.recommended_pipeline_stage,
  });

  if (!leadId && (!aiAnalysis.is_business_lead || !isGenuineEnquiry)) {
    return {
      leadId: '',
      isNewLead: false,
      leadName,
      pipelineStage: 'skipped',
      qualificationStatus: aiAnalysis.qualification_status,
      aiAnalysis,
    };
  }

  // Keep genuine enquiries pending if no confirmed customer name or company is available
  if (!leadId && (!identity.hasSpecificName || !isRealContactName(leadName))) {
    return {
      leadId: '',
      isNewLead: false,
      leadName: '',
      pipelineStage: 'pending_name',
      qualificationStatus: aiAnalysis.qualification_status,
      aiAnalysis,
    };
  }

  if (!leadId) {
    // 4A. CREATE NEW LEAD - Auto-assign pipeline based on quantity, start at initial stage
    isNewLead = true;
    const qty = Number(aiAnalysis.extracted_details.quantity) || 0;
    const initialPipelineId = qty >= 100 ? 'bulk_order' : qty >= 10 ? 'regular_order' : 'small_order';
    const autoAssignment = await resolveLeadAssignment({
      source: 'whatsapp_inbound',
      platform: 'meta',
      pipelineId: initialPipelineId,
      requiredQuantity: aiAnalysis.extracted_details.quantity || '',
      location: aiAnalysis.extracted_details.location || '',
      name: leadName,
      company: aiAnalysis.extracted_details.company || '',
      requirement: aiAnalysis.extracted_details.requirement || messageText,
    }).catch(() => ({ assigned: false, ownerId: '', ownerName: '', ruleName: undefined, mode: 'unassigned' as const }));

    const phone10 = formattedPhone.replace(/\D/g, '').slice(-10);
    const deterministicLeadId = phone10 ? `lead_wa_${phone10}` : `lead_wa_${formattedPhone.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const leadDocRef = doc(db, 'leads', deterministicLeadId);

    // Concurrency check: if another team member created this lead milliseconds ago, merge instead of duplicating
    const existingSnap = await getDoc(leadDocRef).catch(() => null);
    if (existingSnap && existingSnap.exists()) {
      isNewLead = false;
      leadId = deterministicLeadId;
      await updateDoc(leadDocRef, {
        updated_at: serverTimestamp(),
        last_message: messageText,
        lastCustomerReplyAt: serverTimestamp()
      }).catch(() => {});
    } else {
      const newLeadData = {
        name: leadName,
        phone: formattedPhone,
        normalized_phone: formattedPhone,
        whatsapp_number: formattedPhone,
        email: aiAnalysis.extracted_details.email || '',
        company: aiAnalysis.extracted_details.company || '',
        location: aiAnalysis.extracted_details.location || '',
        requirement: aiAnalysis.extracted_details.requirement || messageText,
        required_quantity: aiAnalysis.extracted_details.quantity || '',
        budget: aiAnalysis.extracted_details.budget || '',
        timeline: aiAnalysis.extracted_details.timeline || '',
        priority: aiAnalysis.extracted_details.urgency || 'medium',
        urgency: aiAnalysis.extracted_details.urgency || 'medium',
        pipeline_id: initialPipelineId,
        status: initialStage,
        owner_id: autoAssignment.assigned ? autoAssignment.ownerId : '',
        ownerId: autoAssignment.assigned ? autoAssignment.ownerId : '',
        sales_person: autoAssignment.assigned ? autoAssignment.ownerName : '',
        ...(autoAssignment.assigned
          ? {
              assigned_at: serverTimestamp(),
              assigned_by: 'auto_assignment',
              assignment_rule_name: autoAssignment.ruleName || autoAssignment.mode,
            }
          : {}),
        source: 'whatsapp_inbound',
        sourceType: 'whatsapp',
        platform: 'meta',
        notes: `[AI Qualification] ${aiAnalysis.qualification_reason}\nRecommended Action: ${aiAnalysis.extracted_details.recommended_next_action}`,
        qualification_status: aiAnalysis.qualification_status,
        qualification_reason: aiAnalysis.qualification_reason,
        confidence_score: aiAnalysis.confidence_score,
        suggested_reply: aiAnalysis.suggested_reply,
        next_action: aiAnalysis.extracted_details.recommended_next_action,
        flag_for_review: aiAnalysis.flag_for_review,
        ai_qualification: aiAnalysis.qualification_status,
        ai_confidence: aiAnalysis.confidence_score,
        ai_classification: aiAnalysis.classification,
        ai_summary: aiAnalysis.internal_audit_log,
        ai_suggested_reply: aiAnalysis.suggested_reply,
        ai_flag_for_review: aiAnalysis.flag_for_review,
        stage_history: [
          {
            from_stage: 'Inbound Inquiry',
            to_stage: 'New Enquiry',
            changed_by: 'system',
            changed_by_name: 'WhatsApp AI Inbound',
            changed_at: new Date(),
            note: `Inbound WhatsApp message captured from ${formattedPhone}`,
            notification_triggered: false,
          },
        ],
        notification_history: [],
        notifications_sent: {},
        last_contacted_at: serverTimestamp(),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      };

      await setDoc(leadDocRef, newLeadData, { merge: true });
      leadId = deterministicLeadId;
    }

    // Create corresponding Customer record
    try {
      await addDoc(collection(db, 'customers'), {
        name: leadName,
        phone: formattedPhone,
        email: aiAnalysis.extracted_details.email || '',
        company: aiAnalysis.extracted_details.company || '',
        type: 'individual',
        notes: `Created from inbound WhatsApp lead. Requirement: ${aiAnalysis.extracted_details.requirement}`,
        created_at: serverTimestamp(),
      });
    } catch (e) {
      console.warn('[Inbound Processor] Could not create customer document:', e);
    }
  } else {
    // 4B. UPDATE EXISTING LEAD - Update details and AI notes, but NEVER change existing lead stage automatically!
    isNewLead = false;
    const updatePayload: any = {
      updated_at: serverTimestamp(),
      last_contacted_at: serverTimestamp(),
      qualification_status: aiAnalysis.qualification_status,
      qualification_reason: aiAnalysis.qualification_reason,
      confidence_score: aiAnalysis.confidence_score,
      suggested_reply: aiAnalysis.suggested_reply,
      next_action: aiAnalysis.extracted_details.recommended_next_action,
      flag_for_review: aiAnalysis.flag_for_review,
      ai_qualification: aiAnalysis.qualification_status,
      ai_confidence: aiAnalysis.confidence_score,
      ai_classification: aiAnalysis.classification,
      ai_summary: aiAnalysis.internal_audit_log,
      ai_suggested_reply: aiAnalysis.suggested_reply,
      ai_flag_for_review: aiAnalysis.flag_for_review,
    };

    if (aiAnalysis.extracted_details.name && !existingLeadData?.name) {
      updatePayload.name = aiAnalysis.extracted_details.name;
    }
    if (aiAnalysis.extracted_details.company) {
      updatePayload.company = aiAnalysis.extracted_details.company;
    }
    if (aiAnalysis.extracted_details.requirement) {
      updatePayload.requirement = aiAnalysis.extracted_details.requirement;
    }
    if (aiAnalysis.extracted_details.budget) {
      updatePayload.budget = aiAnalysis.extracted_details.budget;
    }
    if (aiAnalysis.extracted_details.timeline) {
      updatePayload.timeline = aiAnalysis.extracted_details.timeline;
    }
    if (aiAnalysis.extracted_details.location) {
      updatePayload.location = aiAnalysis.extracted_details.location;
    }
    if (aiAnalysis.extracted_details.urgency) {
      updatePayload.priority = aiAnalysis.extracted_details.urgency;
      updatePayload.urgency = aiAnalysis.extracted_details.urgency;
    }

    // Auto-grab artwork/logo links from message text or mediaUrl
    const urlRegex = /(https?:\/\/[^\s]+(?:drive\.google\.com|dropbox\.com|canva\.com|wetransfer\.com|onedrive\.live\.com)[^\s]*)/i;
    const detectedUrl = messageText.match(urlRegex)?.[0] || payload.mediaUrl;
    if (detectedUrl && !existingLeadData?.artwork_url) {
      updatePayload.artwork_url = detectedUrl;
    }

    // Auto-grab citation/engraving text if client shared award wording
    if (
      !existingLeadData?.design_notes &&
      /(presented to|awardee|award|citation|engrav|in honor of|appreciation|winner|runner|trophy for)/i.test(messageText)
    ) {
      updatePayload.design_notes = messageText.trim();
    }

    await updateDoc(doc(db, 'leads', leadId), updatePayload);
  }

  // 5. Store message in `messages` collection
  const messageDocRef = await addDoc(collection(db, 'messages'), {
    leadId,
    senderPhone: formattedPhone,
    senderName: leadName,
    direction: 'inbound',
    type: payload.mediaType || (payload.mediaUrl ? 'image' : 'text'),
    mediaUrl: payload.mediaUrl || null,
    content: messageText,
    metaMessageId: metaMessageId || `local_${Date.now()}`,
    platform: 'whatsapp',
    aiProcessed: true,
    aiProcessedAt: serverTimestamp(),
    created_at: serverTimestamp(),
  });

  // 6. Update or create `conversations` document
  try {
    const convId = `whatsapp_${formattedPhone}`;
    await setDoc(doc(db, 'conversations', convId), {
      leadId,
      participantPhone: formattedPhone,
      participantName: leadName,
      platform: 'whatsapp',
      status: 'open',
      lastMessage: messageText,
      lastMessageAt: serverTimestamp(),
      lastCustomerReplyAt: serverTimestamp(),
      ai_qualification: aiAnalysis.qualification_status,
      ai_classification: aiAnalysis.classification,
      ai_suggested_reply: aiAnalysis.suggested_reply,
      ai_flag_for_review: aiAnalysis.flag_for_review,
      updated_at: serverTimestamp(),
    }, { merge: true });
  } catch (e) {
    console.warn('[Inbound Processor] Error updating conversation doc:', e);
  }

  // 7. Log structured Audit Activity in `activities` collection
  try {
    await addDoc(collection(db, 'activities'), {
      lead_id: leadId,
      leadId: leadId,
      type: 'whatsapp_ai_qualification',
      title: `WhatsApp Inbound: ${aiAnalysis.classification.toUpperCase()} (${aiAnalysis.qualification_status})`,
      message: aiAnalysis.internal_audit_log,
      description: `Inbound WhatsApp message analyzed. Status marked as "${aiAnalysis.qualification_status}". Suggested next step: ${aiAnalysis.extracted_details.recommended_next_action}`,
      actor: 'AI Qualification Assistant',
      ai_suggested_reply: aiAnalysis.suggested_reply,
      created_at: serverTimestamp(),
      date: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('[Inbound Processor] Error writing activity log:', e);
  }

  return {
    leadId,
    isNewLead,
    leadName,
    pipelineStage: isNewLead ? initialStage : (existingLeadData?.status || initialStage),
    qualificationStatus: aiAnalysis.qualification_status,
    aiAnalysis,
  };
}
