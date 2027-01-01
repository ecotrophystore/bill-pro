// Turns a calculator result into the quotation form's prefill, line by line,
// with the exact description, rate, HSN and GST from the rate card.
import type { QuoteResult } from './pricingEngine';

export type ExactPrefillItem = {
  exact: true;
  productSearch: string;
  description: string;
  quantity: number;
  rate: number;
  hsn_code: string;
  tax_percentage: number;
  unit: string;
};

export function quotationPrefill(result: QuoteResult, customerName: string) {
  const items: ExactPrefillItem[] = result.lines.map((l) => ({
    exact: true,
    productSearch: l.description,
    description: l.description,
    quantity: l.quantity,
    rate: l.rate,
    hsn_code: l.hsn,
    tax_percentage: l.gst,
    unit: l.unit,
  }));
  return { ...(customerName.trim() ? { customerSearch: customerName.trim(), customerName: customerName.trim() } : {}), items, source: 'pricing_calculator' };
}
