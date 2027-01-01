import type { Invoice, Quotation, CashMemo, ProformaInvoice } from '../types';

// Bill PDFs are sent through the WhatsApp logged in inside Bill Pro (see whatsappDocumentSend.ts).
// The old Meta Cloud send, with its access token in browser code, was removed from here.

export function formatIndianPhoneNumber(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits;
}

export function generateDefaultShareMessage(
  docData: Invoice | Quotation | CashMemo | ProformaInvoice,
  customerName: string,
  docType: 'Invoice' | 'Quotation' | 'Cash Memo' | 'Proforma Invoice'
): string {
  const docNumber = (docData as any).number || (docData as any).quote_number || '';
  const total = Number((docData as any).grand_total || 0).toLocaleString('en-IN');
  const status = ((docData as any).payment_status || 'unpaid').toUpperCase();
  const balance = Number((docData as any).balance_amount ?? (docData as any).grand_total ?? 0);

  let statusText = `Status: ${status}`;
  if (status !== 'PAID' && balance > 0) {
    statusText += ` (Pending Balance: ₹${balance.toLocaleString('en-IN')})`;
  }

  return `Dear ${customerName || 'Valued Customer'},\n\nPlease find attached your ${docType} #${docNumber} from EcoTrophy.\n\n• Total Amount: ₹${total}\n• ${statusText}\n\nThank you for your business! If you have any questions, feel free to reply directly here.`;
}
