/**
 * Shared WhatsApp enquiry qualification helpers so only genuine customer
 * enquiries and commercial order/payment follow-ups enter CRM pipelines.
 * Personal chats, greetings, media-only previews, IndiaMART broadcasts,
 * and vendor/supplier sales pitches are strictly filtered out.
 */

export const WHATSAPP_MEDIA_OR_SYSTEM_RE =
  /^(\[new whatsapp message\]|photo|photos|video|videos|audio|voice\s*message|ptt|sticker|gif|document|image|contact\s*card|location|live\s*location|missed\s*(?:voice|video)\s*call|incoming\s*(?:voice|video)\s*call|this message was deleted|you deleted this message|waiting for this message\.?)$/i;

export const WHATSAPP_SPAM_OR_ALERT_RE =
  /(click here|earn money|lottery|work from home|\b(?:otp|one time password|verification code|debited|credited|a\/c\s*x+|unsubscribe|sebi|stock market|win cash|congratulations.*winner|instant loan|credit card offer)\b)/i;

/**
 * Strict regex to identify Vendor / Supplier / IndiaMART pitches and unwanted B2B marketing broadcasts.
 * EcoTrophy is the manufacturer/seller of trophies; suppliers trying to SELL raw materials,
 * acrylic sheets, machinery, SEO, or IndiaMART leads must NEVER enter the CRM as customer leads.
 */
export const WHATSAPP_VENDOR_OR_INDIAMART_RE =
  /\b(indiamart|india\s*mart|tradeindia|trade\s*india|justdial|just\s*dial|exportersindia|exporters\s*india|udaan|sulekha|b2b\s*portal|buy\s*lead(?:s)?|view\s*enquir(?:y|ies)\s*on\s*indiamart|seller\s*on\s*indiamart|indiamart\.com|tradeindia\.com|justdial\.com|we\s*(?:are|r)\s*(?:a\s*)?(?:leading\s*)?(?:manufacturer|manufacturers|mfrs?|supplier|suppliers|dealer|dealers|wholesaler|wholesalers|distributor|distributors|stockist|stockists|importer|importers|trader|traders)\b|we\s*(?:deal|deals|specialize|supply|provide|offer|manufacture|fabricate)\s*(?:in|all\s*kinds\s*of|raw\s*materials?|laser|acrylic|sheets?|machines?|trophies|mementos)\b|raw\s*material(?:s)?\s*(?:supplier|available|price|for\s*sale)|acrylic\s*(?:sheet|sheets|offcut|board|scrap|raw\s*material)|mdf\s*(?:sheet|sheets|board|boards|cutouts?)|laser\s*(?:cutting|engraving|marking)?\s*machine(?:s)?|uv\s*(?:printer|flatbed|ink)|fiber\s*laser|co2\s*laser|cnc\s*router|sublimation\s*(?:machine|heat\s*press|paper|ink)|medal\s*ribbon\s*manufacturer|lanyard\s*manufacturer|digital\s*marketing|seo\s*services?|website\s*design|web\s*development|google\s*ads\s*service|bulk\s*sms|whatsapp\s*marketing\s*service|business\s*loan|msme\s*loan|unsecured\s*loan|packaging\s*box\s*manufacturer|corrugated\s*box(?:es)?\s*manufacturer|courier\s*(?:service|partner)|transport\s*(?:service|logistics)\s*(?:provider|pan\s*india)|catalogue\s*attached\s*for\s*your\s*reference.*dealership|dealer\s*price\s*list|wholesale\s*rate\s*for\s*dealers)\b/i;

export const WHATSAPP_CASUAL_CHAT_RE =
  /^(hi+|hlo|hello+|hey+|hai|vanakkam|namaste|good\s*(?:morning|afternoon|evening|night)|gm|gn|happy\s+[\w\s]+|ok+|okay+|kk|k|done|sure|yes|no|nope|yeah|yup|thanks?|thank\s*you(?:\s*so\s*much)?|tq|ty|noted|welcome|fine|super|nice|cool|great|call\s*me(?:\s*back)?|call\s*later|busy|in\s*(?:a\s*)?meeting|where\s*(?:are|r)\s*you|how\s*(?:are|r)\s*you|what(?:'s|s)?\s*up|coming|reached|left|on\s*the\s*way|check\s*(?:this|it)|see\s*(?:this|you)|(?:ok|yes|no|thanks?|thank\s*you|noted|sure)\s+(?:sir|madam|mam|bro|anna|ji)|👍+|🙏+|👌+|❤️+)[.!?\s]*$/i;

export const WHATSAPP_PRODUCT_NOUN_RE =
  /\b(troph(?:y|ies)|award(?:s)?|medal(?:s)?|memento(?:s)?|momento(?:s|es)?|shield(?:s)?|plaque(?:s)?|crystal|acrylic|wooden|corporate\s*gift(?:s)?|souvenir(?:s)?|crest(?:s)?|badge(?:s)?|ecotrophy)\b/i;

export const WHATSAPP_COMMERCIAL_INTENT_RE =
  /\b(enquir(?:y|ies)|inquir(?:y|ies)|quot(?:e|ation)|proforma|pric(?:e|ing)|rate(?:s)?|cost|budget|estimat(?:e|ion)|catalog(?:ue)?|brochure|sample(?:s)?|mockup(?:s)?|engrav(?:e|ing)|moq|minimum\s*order|bulk\s*order|custom(?:ized|ised)?\s+(?:troph(?:y|ies)|award(?:s)?|medal(?:s)?|memento(?:s)?|plaque(?:s)?|gift(?:s)?|cup(?:s)?|badge(?:s)?|order)|(?:place|new|want\s*to|need(?:\s*to)?|confirm)\s+(?:\w+\s+)?order|how\s*much|rate\s*enna|price\s*enna|evlo|evalavu|order\s*(?:pannanum|podanum)|(?:catalog|brochure|model|rate|price|quot(?:e|ation))\s*anupunga)\b/i;

export const WHATSAPP_PAYMENT_TERM_RE =
  /\b(payment|paid|gpay|google\s*pay|phonepe|paytm|upi|bank\s*transfer|neft|rtgs|imps|utr|transaction\s*id|invoice|advance\s*(?:paid|payment|amount)|panniten)\b/i;

export const WHATSAPP_NUMBERED_QTY_RE =
  /\b\d{1,5}(?:\s+(?!inch|inches|cm|mm|ft|rs|inr|rupees|budget|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]+){0,2}\s*(?:pcs|pieces|nos\.?|units|sets|troph(?:y|ies)|awards?|medals?|mementos?|momento(?:s|es)?|plaques?|shields?)\b|\b(?:qty|quantity)\s*[:=-]?\s*\d{1,5}\b/i;

export const WHATSAPP_EVENT_AWARD_RE =
  /(?:sports\s*day|annual\s*day|convocation|prize\s*distribution|felicitation).*(?:troph(?:y|ies)|award(?:s)?|medal(?:s)?|memento(?:s)?|shield(?:s)?|plaque(?:s)?|prize|cup(?:s)?|gift(?:s)?|order|need|want|require|looking|pric(?:e|ing)|quot(?:e|ation)|enquir|inquir)|(?:need|want|require|looking\s*for|order).*(?:sports\s*day|annual\s*day|convocation|prize\s*distribution|felicitation)/i;

export function isMediaOrSystemNoise(text: string): boolean {
  const trimmed = String(text || '').trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (WHATSAPP_MEDIA_OR_SYSTEM_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  if (WHATSAPP_SPAM_OR_ALERT_RE.test(lower)) return true;
  if (WHATSAPP_VENDOR_OR_INDIAMART_RE.test(lower)) return true;
  return false;
}

export const MINIMUM_ORDER_VALUE = 10000;

export const WHATSAPP_ARTWORK_OR_LOGO_RE =
  /\b(logo|artwork|cdr|corel\s*draw|vector|ai\s*file|illustrator|eps|svg|high\s*res\s*pdf|png\s*file|design\s*file|attached\s*(?:our\s*)?logo|sending\s*(?:the\s*)?logo|sharing\s*(?:our\s*)?logo|logo\s*attached)\b/i;

export function hasArtworkOrLogoSignal(text?: string): boolean {
  if (!text) return false;
  return WHATSAPP_ARTWORK_OR_LOGO_RE.test(text);
}

function parseRealisticBudget(rawBudget?: string): number {
  if (!rawBudget) return 0;
  const match = String(rawBudget).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k)?/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (isNaN(num)) return 0;
  return match[2] ? Math.round(num * 1000) : Math.round(num);
}

export function hasCommercialEnquirySignal(
  text: string,
  extra?: { quantity?: string; budget?: string }
): boolean {
  const trimmed = String(text || '').trim();
  if (!trimmed || isMediaOrSystemNoise(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  // Vendor pitches and IndiaMART broadcasts must never be treated as commercial buyer enquiries
  if (WHATSAPP_VENDOR_OR_INDIAMART_RE.test(lower)) {
    return false;
  }

  // Realistic quantity with units or significant number (>= 2)
  if (extra?.quantity && (/\b\d+\s*(?:pcs|pieces|nos|units|sets|troph|award|medal|memento)/i.test(extra.quantity) || parseInt(extra.quantity, 10) >= 2)) {
    return true;
  }
  // Realistic commercial budget (>= ₹50)
  if (extra?.budget && parseRealisticBudget(extra.budget) >= 50) {
    return true;
  }

  if (
    WHATSAPP_PRODUCT_NOUN_RE.test(lower) ||
    WHATSAPP_COMMERCIAL_INTENT_RE.test(lower) ||
    WHATSAPP_PAYMENT_TERM_RE.test(lower) ||
    WHATSAPP_NUMBERED_QTY_RE.test(lower) ||
    WHATSAPP_EVENT_AWARD_RE.test(lower)
  ) {
    return true;
  }

  // Support explicit currency figures when combined with buy/need verbs
  if (
    /(?:rs\.?|inr|₹|\b\d+\s*k\b)/i.test(lower) &&
    /\b(need|want|looking|order|around|under|within|for|troph|award|medal|memento|gift)\b/i.test(lower)
  ) {
    return true;
  }

  // Support Tanglish buy verbs ("venum" / "theva" / "anupunga") only when paired with a number or commercial cue
  if (
    /\b(venum|theva|anupunga|kulla)\b/i.test(lower) &&
    (/\d/.test(lower) || /\b(model|design|gift|cup|school|college|event|company|office|advance|balance)\b/i.test(lower))
  ) {
    return true;
  }

  return false;
}

export function hasRequiredLeadFields(params: {
  text?: string;
  eventName?: string;
  quantity?: string | number;
  budget?: string | number;
}): boolean {
  const text = String(params.text || '').trim();
  const lower = text.toLowerCase();

  const hasEvent =
    Boolean(String(params.eventName || '').trim()) ||
    WHATSAPP_EVENT_AWARD_RE.test(lower);

  const qtyStr = String(params.quantity || '').trim();
  const hasPieces =
    Boolean(qtyStr && /\d+/.test(qtyStr)) ||
    WHATSAPP_NUMBERED_QTY_RE.test(lower) ||
    /\b\d+\s*(?:pcs|pieces|nos|units|sets|troph(?:y|ies)|awards?|medals?|mementos?)\b/i.test(lower);

  const budgetStr = String(params.budget || '').trim();
  const hasPrice =
    (Boolean(budgetStr) && parseRealisticBudget(budgetStr) >= 50) ||
    /(?:rs\.?|inr|₹|\b\d+\s*k\b|\bprice\b|\brate\b|\bcost\b|\bbudget\b)/i.test(lower);

  return hasEvent || hasPieces || hasPrice;
}

export function isCasualConversationOnly(text: string): boolean {
  const trimmed = String(text || '').trim();
  if (!trimmed) return true;
  if (isMediaOrSystemNoise(trimmed)) return true;
  if (hasCommercialEnquirySignal(trimmed)) return false;
  return WHATSAPP_CASUAL_CHAT_RE.test(trimmed);
}

/**
 * Final decision gate used before creating a new lead or placing a chat in CRM pipelines.
 * Never qualifies unread status, unsaved numbers, vendor pitches, or IndiaMART broadcasts.
 */
export function isCustomerEnquiryLead(params: {
  latestText: string;
  combinedText?: string;
  quantity?: string;
  budget?: string;
  aiIsBusinessLead?: boolean;
  aiClassification?: string;
  aiQualificationStatus?: string;
  aiRecommendedStage?: string;
  isRepeatCustomer?: boolean;
  hasArtworkOrLogo?: boolean;
}): boolean {
  const latest = String(params.latestText || '').trim();
  const contextText = String(params.combinedText || latest).trim();

  if (isMediaOrSystemNoise(latest) || isMediaOrSystemNoise(contextText)) return false;
  if (WHATSAPP_VENDOR_OR_INDIAMART_RE.test(latest) || WHATSAPP_VENDOR_OR_INDIAMART_RE.test(contextText)) return false;
  if (params.aiClassification === 'spam' || params.aiClassification === 'other') return false;
  if (params.aiQualificationStatus === 'Not Qualified') return false;
  if (params.aiRecommendedStage === 'lost') return false;

  // Rule 3: Repeat Customer Auto-Qualify
  // Repeat clients communicating a new inquiry automatically qualify as SQL
  if (params.isRepeatCustomer) {
    if (!isCasualConversationOnly(latest) || !isCasualConversationOnly(contextText)) {
      return true;
    }
  }

  // Rule 4: Ready Logo / Artwork File
  // Inquiries with ready design/vector/logo files possess immediate commercial intent
  const hasArtwork =
    Boolean(params.hasArtworkOrLogo) ||
    hasArtworkOrLogoSignal(latest) ||
    hasArtworkOrLogoSignal(contextText);

  if (hasArtwork && (hasCommercialEnquirySignal(latest) || hasCommercialEnquirySignal(contextText))) {
    return true;
  }

  // Rule 1: Minimum Order Value (MOV >= ₹10,000)
  // For new customer inquiries, if an explicit total order budget is provided,
  // it must meet the ₹10,000 minimum threshold. (Unit rates like "Rs 300 per trophy" are exempt).
  const rawBudget = params.budget || '';
  const parsedBudget = parseRealisticBudget(rawBudget);
  const isUnitRate = /(?:per|each|\/|-)\s*(?:trophy|piece|pc|item)/i.test(rawBudget);
  if (parsedBudget > 0 && !isUnitRate && parsedBudget < MINIMUM_ORDER_VALUE && !params.isRepeatCustomer) {
    return false;
  }

  if (isCasualConversationOnly(latest) && !hasCommercialEnquirySignal(contextText, params)) return false;

  const hasKeywordSignal =
    hasCommercialEnquirySignal(latest, { quantity: params.quantity, budget: params.budget }) ||
    hasCommercialEnquirySignal(contextText, { quantity: params.quantity, budget: params.budget });

  // Strict requirement gate: A lead must have a genuine commercial requirement signal
  // (products, pricing, catalog, budget, or event award specifications).
  // Option B: If quantity is not yet specified, but commercial intent is present,
  // it qualifies for CRM entry into the "Requirement Pending" pipeline stage.
  return Boolean(hasKeywordSignal);
}

/**
 * Intelligent extraction of Customer Name and Company/Institution Name from message text,
 * push names, or prior lead details, preventing raw phone numbers from displaying as lead names.
 */
export interface ExtractedContactIdentity {
  name: string;
  company: string;
  hasSpecificName: boolean;
  hasSpecificCompany: boolean;
}

const GENERIC_CONTACT_TERMS = new Set([
  'unknown',
  'customer',
  'new customer',
  'contact',
  'lead',
  'inquiry',
  'enquiry',
  'whatsapp lead',
  'whatsapp user',
  'whatsapp contact',
  'prospective lead',
  'prospective client',
  'valued customer',
  'meta ai',
  'whatsapp',
  'whatsapp business',
  'user',
  'client',
  'sir',
  'madam',
  'admin',
  'you',
  'agent',
  'staff'
]);

const INTERNAL_BRAND_RE = /\b(ecotrophy|eco\s*trophy|ecobill|eco\s*bill|ecotrophy\.?\s*we)\b/i;

const CHAT_SNIPPET_OR_PHRASE_RE =
  /\b(looking\s+for|need\s+\d+|want\s+\d+|send\s+(?:me|us|the)|share\s+(?:me|us|the)|how\s+much|price\s+of|rate\s+of|quot(?:e|ation)|troph(?:y|ies)|memento(?:s)?|momento(?:s)?|acrylic\s+(?:trophy|sheet|award)|we\s+manufacture|we\s+are|from\s+ecotrophy|regards|thank\s*you|good\s*(?:morning|afternoon|evening))\b/i;

const INVALID_PERSON_PREFIX_RE =
  /^(from|for|to|at|in|on|with|looking|asking|calling|messaging|sending|interested|checking|need|want|requiring|we|our|my|the|a|an)\b/i;

export function isRealContactName(raw?: string | null): boolean {
  if (!raw) return false;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 3 || cleaned.length > 60) return false;
  // Reject phone numbers (e.g. +91 98765 43210 or digits only)
  if (/^\+?[\d\s\-()]{7,}$/.test(cleaned)) return false;
  if (/^(lead\s*\+?[\d\s]+)$/i.test(cleaned)) return false;
  if (GENERIC_CONTACT_TERMS.has(cleaned.toLowerCase())) return false;
  // Reject internal EcoTrophy / staff strings
  if (INTERNAL_BRAND_RE.test(cleaned)) return false;
  // Reject chat snippets / requirement phrases / sentences
  if (CHAT_SNIPPET_OR_PHRASE_RE.test(cleaned)) return false;
  if (INVALID_PERSON_PREFIX_RE.test(cleaned)) return false;
  // Reject multi-sentence fragments or too many words (names/companies rarely exceed 6 words)
  if (cleaned.split(/\s+/).length > 6) return false;
  if (/[?!]/.test(cleaned)) return false;
  return true;
}

export interface SuspiciousLeadFlag {
  isSuspicious: boolean;
  category: 'internal_staff' | 'phone_as_name' | 'chat_snippet' | 'invalid_name' | null;
  reason: string;
}

/**
 * Evaluates an existing lead record to flag suspicious names, chat snippets,
 * phone-only names, or likely internal EcoTrophy staff contacts for manual review.
 */
export function detectSuspiciousLead(
  lead: { name?: string; company?: string; phone?: string; normalized_phone?: string; whatsapp_number?: string },
  knownStaffPhones?: Set<string>
): SuspiciousLeadFlag {
  const name = String(lead.name || '').replace(/\s+/g, ' ').trim();
  const company = String(lead.company || '').replace(/\s+/g, ' ').trim();

  // 1. Check if phone matches a known EcoTrophy staff / internal number
  if (knownStaffPhones && knownStaffPhones.size > 0) {
    const candidates = [lead.phone, lead.normalized_phone, lead.whatsapp_number]
      .map((p) => String(p || '').replace(/\D/g, '').slice(-10))
      .filter((d) => d.length >= 7);
    if (candidates.some((d) => knownStaffPhones.has(d))) {
      return {
        isSuspicious: true,
        category: 'internal_staff',
        reason: 'Phone matches known EcoTrophy staff / internal WhatsApp number'
      };
    }
  }

  // 2. Check for EcoTrophy / internal text in name or company
  if (INTERNAL_BRAND_RE.test(name) || INTERNAL_BRAND_RE.test(company)) {
    return {
      isSuspicious: true,
      category: 'internal_staff',
      reason: 'Contains internal EcoTrophy staff/brand text'
    };
  }

  // 3. Phone number used as lead name
  if (!name || /^\+?[\d\s\-()]{7,}$/.test(name) || /^(lead\s*\+?[\d\s]+)$/i.test(name)) {
    return {
      isSuspicious: true,
      category: 'phone_as_name',
      reason: 'Phone number saved instead of customer name'
    };
  }

  // 4. Chat snippet / requirement phrase saved as lead name
  if (CHAT_SNIPPET_OR_PHRASE_RE.test(name) || INVALID_PERSON_PREFIX_RE.test(name) || name.split(/\s+/).length > 6) {
    return {
      isSuspicious: true,
      category: 'chat_snippet',
      reason: 'Message snippet saved as customer name'
    };
  }

  if (!isRealContactName(name)) {
    return {
      isSuspicious: true,
      category: 'invalid_name',
      reason: 'Generic or unverified lead name'
    };
  }

  return { isSuspicious: false, category: null, reason: '' };
}

export function extractCustomerAndCompanyInfo(params: {
  text?: string;
  senderName?: string;
  pushname?: string;
  phone?: string;
  aiName?: string;
  aiCompany?: string;
  existingName?: string;
  existingCompany?: string;
}): ExtractedContactIdentity {
  const text = String(params.text || '').trim();
  const rawSender = String(params.senderName || '').trim();
  const rawPushname = String(params.pushname || '').trim();
  const rawAiName = String(params.aiName || '').trim();
  const rawAiCompany = String(params.aiCompany || '').trim();
  const rawExistingName = String(params.existingName || '').trim();
  const rawExistingCompany = String(params.existingCompany || '').trim();

  let identifiedName = '';
  let identifiedCompany = '';

  // 1. Existing verified company or AI-extracted company
  if (isRealContactName(rawExistingCompany)) {
    identifiedCompany = rawExistingCompany;
  } else if (isRealContactName(rawAiCompany)) {
    identifiedCompany = rawAiCompany;
  }

  // 2. Company / Institution name patterns in message text
  if (!identifiedCompany && text) {
    const orgPatterns = [
      /\b(?:company|organization|institution|school|college|firm|academy|trust|foundation)\s*(?:name)?\s*[:=-]\s*([A-Za-z0-9\s&'\-]{2,50})/i,
      /\b(?:from|for|at|representing|on behalf of)\s+([A-Z][A-Za-z0-9\s&'\.]+(?:school|college|academy|university|pvt\s+ltd|limited|corp|institute|club|trust|foundation|solutions|technologies|enterprises|associates|group|industries|sports\s+club|society|association|hospital))\b/i,
      /\b(?:calling from|we are from|contacting from|messaging from)\s+([A-Za-z0-9\s&'\-]{3,40})/i
    ];
    for (const pat of orgPatterns) {
      const match = text.match(pat);
      if (match && match[1] && isRealContactName(match[1])) {
        const candidate = match[1].trim().replace(/[,\.;]+$/, '');
        if (!GENERIC_CONTACT_TERMS.has(candidate.toLowerCase())) {
          identifiedCompany = candidate;
          break;
        }
      }
    }
  }

  // 3. Customer's own name:
  // Priority:
  // a) Existing verified customer name in database
  // b) Customer's own WhatsApp display name (pushname) - NEVER sales-entered contact name
  // c) Self-introduction in message text ("I am Rajesh", "My name is ...")
  // d) AI-extracted name from message content
  // Note: rawSender (the name entered/saved by the sales team in WhatsApp) is intentionally NOT used.
  if (isRealContactName(rawExistingName)) {
    identifiedName = rawExistingName;
  } else if (isRealContactName(rawPushname)) {
    identifiedName = rawPushname;
  }

  // 4. Person's name self-introduction patterns in message text
  if (!identifiedName && text) {
    const personPatterns = [
      /\b(?:[Ii] am|[Ii]'m|[Mm]y name is|[Tt]his is|[Mm]yself|[Ss]peaking is)\s+([A-Z][a-zA-Z\.]+(?:\s+[A-Z][a-zA-Z\.]+){0,2})\b/,
      /\b(?:name|contact person|poc|enquirer|caller)\s*[:=-]\s*([A-Za-z\s\.]{2,30})/i,
      /\b(?:regards|thanks & regards|warm regards|with regards|cheers|sincerely)\s*,?\s*[\r\n]+\s*([A-Za-z\s\.]{2,30})/i,
      /\b(?:en peyar|naan)\s+([A-Z][a-z]+)\b/i
    ];
    for (const pat of personPatterns) {
      const match = text.match(pat);
      if (match && match[1]) {
        const candidate = match[1].trim().replace(/[,\.;]+$/, '');
        if (isRealContactName(candidate)) {
          identifiedName = candidate;
          break;
        }
      }
    }
  }

  // 5. Fallback to AI-extracted name if verified as real contact name
  if (!identifiedName && isRealContactName(rawAiName)) {
    identifiedName = rawAiName;
  }

  const hasSpecificName = isRealContactName(identifiedName);
  const hasSpecificCompany = isRealContactName(identifiedCompany);

  // Determine final lead display name:
  // ONLY use a confirmed customer name or company name.
  // NEVER fall back to a phone number or generic placeholder.
  let finalName = '';
  if (hasSpecificName) {
    finalName = identifiedName;
  } else if (hasSpecificCompany) {
    finalName = identifiedCompany;
  }

  return {
    name: finalName,
    company: hasSpecificCompany ? identifiedCompany : '',
    hasSpecificName: hasSpecificName || hasSpecificCompany,
    hasSpecificCompany,
  };
}
