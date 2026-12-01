/**
 * Shared WhatsApp business number normalization, matching, and display formatting helpers.
 */

export function normalizeWhatsAppDigits(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function extractLast10Digits(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function doesWhatsAppNumberMatch(a?: string | null, b?: string | null): boolean {
  const a10 = extractLast10Digits(a);
  const b10 = extractLast10Digits(b);
  if (!a10 || !b10) return false;
  return a10 === b10;
}

export function formatWhatsAppNumberDisplay(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return `+${digits}`;
}

/**
 * Checks whether a lead's name is just a phone number, lead phone placeholder, or empty.
 * Returns true if the lead has no real contact name and only shows a phone number.
 */
export function isOnlyPhoneNumber(name?: string | null, phone?: string | null): boolean {
  if (!name || !name.trim()) return true;
  const trimmed = name.trim();
  if (phone && trimmed === phone.trim()) return true;

  // Strip generic prefix like "Lead", "Lead #", "Lead:"
  const strippedLeadPrefix = trimmed.replace(/^lead\s*[:#-]?\s*/i, '').trim();
  if (!strippedLeadPrefix) return true;

  const digitsOnly = strippedLeadPrefix.replace(/\D/g, '');
  const nonPhoneChars = strippedLeadPrefix.replace(/[\d\s+\-()]/g, '');

  // If there are no alphabetical/word characters other than standard phone formatting symbols
  if (nonPhoneChars.length === 0 && digitsOnly.length >= 7) {
    return true;
  }

  // If phone exists, compare digits
  if (phone) {
    const phoneDigits = phone.replace(/\D/g, '');
    if (
      phoneDigits.length >= 7 &&
      (digitsOnly === phoneDigits || (phoneDigits.length >= 10 && digitsOnly.endsWith(phoneDigits.slice(-10))))
    ) {
      if (nonPhoneChars.length === 0) return true;
    }
  }

  return false;
}

