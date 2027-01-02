// Reads purchase bills, expense receipts and bank statements with Gemini,
// through the server (see src/lib/geminiServer.ts). No API key in the website.
import { geminiJson } from '../lib/geminiServer';

export async function extractDataFromDocument(
  base64Data: string,
  mimeType: string,
  type: 'purchase' | 'expense' | 'statement'
): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any -- callers read many shapes
  try {
    return await geminiJson(getPromptForType(type), { file: { data: base64Data, mimeType }, temperature: 0.1 });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error('AI extraction failed:', msg);
    if (msg.includes('Daily AI limit')) throw new Error(msg);
    if (msg.includes('too large') || msg.includes('Only PDF')) throw new Error(msg);
    throw new Error('Could not read this document. Please try again, or enter the details by hand.');
  }
}

function getPromptForType(type: 'purchase' | 'expense' | 'statement'): string {
  if (type === 'purchase') {
    return `
      You are an expert OCR and data extraction system.
      Extract the details from this purchase invoice/receipt.
      Return the output as a JSON object matching this schema exactly:
      {
        "vendor": {
          "name": "Vendor/Company Name",
          "address": "Full Address",
          "gst_number": "GSTIN or Tax ID if present",
          "phone": "Phone number if present"
        },
        "invoice": {
          "invoice_number": "Invoice or Bill Number",
          "invoice_date": "YYYY-MM-DD",
          "payment_method": "Cash, Card, Bank Transfer, UPI, etc"
        },
        "items": [
          {
            "itemName": "Item Name",
            "quantity": 1,
            "unitPrice": 10.50,
            "amount": 10.50
          }
        ],
        "taxAmount": 0.00,
        "grandTotal": 0.00,
        "category": "Expenses",
        "overallConfidence": 0.95,
        "manualReviewRequired": false
      }
      Important: Ensure numeric values are numbers, not strings.
    `;
  } else if (type === 'expense') {
    return `
      You are an expert OCR and data extraction system.
      Extract the key details from this expense receipt or handwritten list.
      If there are multiple individual expenses listed (like a handwritten daily ledger), extract each one separately as its own item.
      Return the output as a JSON object matching this schema exactly:
      {
        "expenses": [
          {
            "date": "YYYY-MM-DD",
            "billNo": "Bill number, Invoice number, or Receipt number if present, otherwise empty string",
            "vendor": "Vendor, Store, Shop, or Member name if present, otherwise empty string",
            "description": "Short description of what was purchased or service rendered",
            "amount": 0.00,
            "category": "General",
            "taxStatus": "GST or Non-GST",
            "gstPercent": 18,
            "paymentMode": "Cash, UPI, Bank, or Card",
            "notes": "Any extra details"
          }
        ]
      }
      Important: Ensure amount is a number. If a date is written once at the top of a page, apply it to all items below it. Assume the current year is ${new Date().getFullYear()} if no year is specified.
    `;
  } else if (type === 'statement') {
    return `
      You are an expert financial data extraction system.
      Extract all individual bank transactions from this bank statement document.
      Return the output as a valid JSON object matching this schema exactly:
      {
        "transactions": [
          {
            "date": "YYYY-MM-DD",
            "description": "Transaction Description or Narration",
            "amount": 100.00,
            "type": "credit",
            "reference": "Reference number, UTR, or cheque number if any"
          }
        ]
      }
      Important Rules:
      1. Ensure amount is always a positive number (e.g. 1500.50, never negative).
      2. The "type" field must be exactly "credit" for deposits/inward money, or "debit" for withdrawals/outward expenses.
      3. Format all dates as YYYY-MM-DD.
      4. Ensure valid strict JSON output matching the schema.
    `;
  }
  return '';
}
