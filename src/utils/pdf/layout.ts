import type { DocumentKind, DocumentData, DocumentCustomer, PdfRenderContext } from './types';

export function getDocumentNumber(docData: DocumentData) {
  const baseNum = 'number' in docData ? docData.number : 'Draft';
  const ver = (docData as any).version;
  if (ver && ver > 1) {
    return `${baseNum} (Rev ${ver})`;
  }
  return baseNum;
}

export function getDocumentDate(docData: DocumentData) {
  const custom = (docData as any).custom_date || (docData as any).date;
  if (custom) {
    const d = new Date(custom);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-GB');
    }
  }
  return docData.created_at?.toDate ? docData.created_at.toDate().toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB');
}

export function getDocumentPrefix(docType: DocumentKind) {
  if (docType.includes('Quotation')) return 'Quotation';
  if (docType.includes('Invoice')) return 'Invoice';
  if (docType.includes('Memo')) return 'CashMemo';
  return 'Doc';
}

export function getBuyerName(customer: DocumentCustomer) {
  return typeof customer === 'object' && customer !== null ? customer.name : (customer || 'Unknown Customer');
}

export function getBuyerAddress(customer: DocumentCustomer, docData: DocumentData) {
  if (typeof customer !== 'object' || customer === null) return docData.customer_id ? '' : '';

  const addrParts: string[] = [];
  if (customer.billing_address) addrParts.push(customer.billing_address);
  if (customer.phone) addrParts.push(`Phone: ${customer.phone}`);
  if (customer.email) addrParts.push(`Email: ${customer.email}`);
  if (customer.gst_number) addrParts.push(`GSTIN: ${customer.gst_number}`);
  return addrParts.join('\n');
}

export function getDocumentMode(ctx: PdfRenderContext) {
  return {
    buyerName: getBuyerName(ctx.customer),
    buyerAddr: getBuyerAddress(ctx.customer, ctx.docData),
    docNumber: getDocumentNumber(ctx.docData),
    dateStr: getDocumentDate(ctx.docData),
    prefix: getDocumentPrefix(ctx.docType),
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What the customer has already paid and what is still due, for the totals box.
 * Bills: paid = total − balance (balance falls back to total − advance when the saved
 * balance is missing or was saved as the full total by mistake). Quotations: the advance.
 */
export function getPrintedPayment(docData: any, grandTotal: number, docType: DocumentKind): { received: number; balanceDue: number } {
  const grand = round2(Number(grandTotal) || 0);
  if (!(grand > 0)) return { received: 0, balanceDue: 0 };
  const advance = Math.max(0, Number(docData?.advance_received_total) || Number(docData?.advance_amount) || 0);
  if (docType === 'Quotation') {
    const got = round2(Math.min(grand, advance));
    return { received: got, balanceDue: round2(grand - got) };
  }
  if (docData?.payment_status === 'paid') return { received: grand, balanceDue: 0 };
  const rawBal = docData?.balance_amount;
  const hasBal = rawBal !== undefined && rawBal !== null && rawBal !== '' && !isNaN(Number(rawBal));
  let balance = hasBal ? Math.max(0, Number(rawBal)) : grand;
  balance = Math.min(balance, grand, Math.max(0, grand - advance));
  balance = round2(balance);
  return { received: round2(grand - balance), balanceDue: balance };
}
