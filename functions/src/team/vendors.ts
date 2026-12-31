// Vendor onboarding the way large companies do it (modelled on how RRD
// registered EcoTrophy): accounts creates a one-time link, the vendor fills
// their legal details, uploads documents, enters their own bank details and
// signs our agreements. Accounts then approves.
//
// The vendor has no Bill Pro login, so the public form talks only to these
// functions, which check the link's secret token on every call. The link is
// shared by a person (copy / WhatsApp); nothing is sent automatically.
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../config.js";

const REGION = "asia-south1";
const APP_ORIGIN = "https://ecotrophy-inventory.web.app";
const LINK_DAYS = 14;
const DOC_IDS = ["incorporation", "pan", "gst", "cheque", "msme"] as const;
const MAX_FILE = 4 * 1024 * 1024;
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// First drafts. EcoTrophy (and its CA) should review these; an admin can
// replace them by saving vendor_settings/agreements { nda, conduct, terms, version }.
export const DEFAULT_AGREEMENTS = {
  version: "draft-2026-12",
  nda:
    "Confidentiality. The vendor will keep confidential all designs, artwork, customer names, logos, prices and order details shared by EcoTrophy Innovations, use them only to fulfil EcoTrophy's orders, not share them with anyone else, and return or destroy them when asked. This continues for 3 years after the last order.",
  conduct:
    "Code of conduct. The vendor will not offer or accept bribes, gifts or commissions from EcoTrophy staff; will not use child or forced labour; will pay workers at least the legal minimum wage and keep workplaces safe; will follow environmental and tax laws; and will tell EcoTrophy at once about any conflict of interest.",
  terms:
    "Supply terms. Goods must match the approved sample, artwork and quantity on the purchase order, and be delivered by the agreed date. Defective or wrong items are replaced at the vendor's cost. Payment is made against a valid GST tax invoice quoting the PO number, within the agreed credit days (within 45 days for registered MSME vendors). Prices are fixed for the PO once accepted.",
};

const hash = (t: string) => createHash("sha256").update(t).digest();

async function roleOf(uid?: string): Promise<string | null> {
  if (!uid) return null;
  const u = await db.collection("users").doc(uid).get();
  return u.exists && u.get("is_active") !== false ? String(u.get("role") || "") : null;
}

async function openVendor(id: unknown, token: unknown) {
  if (typeof id !== "string" || typeof token !== "string" || !id || token.length < 20) throw new HttpsError("permission-denied", "This link is not valid");
  const ref = db.collection("vendors").doc(id);
  const snap = await ref.get();
  const inv = snap.get("invite") as { token_hash?: string; expires_at?: Timestamp } | undefined;
  if (!snap.exists || !inv?.token_hash) throw new HttpsError("permission-denied", "This link is not valid any more. Ask EcoTrophy for a new one.");
  const a = Buffer.from(inv.token_hash, "hex");
  const b = hash(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpsError("permission-denied", "This link is not valid");
  if (inv.expires_at && inv.expires_at.toMillis() < Date.now()) throw new HttpsError("permission-denied", "This link has expired. Ask EcoTrophy for a new one.");
  if (snap.get("status") === "verified" || snap.get("status") === "blocked") throw new HttpsError("failed-precondition", "These details are already closed. Contact EcoTrophy to change anything.");
  return { ref, snap };
}

async function agreements() {
  const s = await db.collection("vendor_settings").doc("agreements").get();
  return s.exists ? { ...DEFAULT_AGREEMENTS, ...(s.data() as Partial<typeof DEFAULT_AGREEMENTS>) } : DEFAULT_AGREEMENTS;
}

/** Accounts/admin: create (or renew) the vendor's private form link. */
export const vendorCreateLink = onCall({ region: REGION }, async (req) => {
  const role = await roleOf(req.auth?.uid);
  if (role !== "admin" && role !== "accounts") throw new HttpsError("permission-denied", "Only accounts or admin can request vendor details");
  const id = String((req.data as { vendorId?: string })?.vendorId || "");
  const ref = db.collection("vendors").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "Vendor not found");
  if (snap.get("status") === "blocked") throw new HttpsError("failed-precondition", "Unblock the vendor first");
  const token = randomBytes(24).toString("base64url");
  const expires = Timestamp.fromMillis(Date.now() + LINK_DAYS * 86400_000);
  const keepStatus = ["submitted", "verified", "sent_back"].includes(String(snap.get("status")));
  await ref.update({
    invite: { token_hash: hash(token).toString("hex"), expires_at: expires, created_by: req.auth!.uid, created_at: FieldValue.serverTimestamp() },
    ...(keepStatus ? {} : { status: "invited" }),
    updated_at: FieldValue.serverTimestamp(),
  });
  return { url: `${APP_ORIGIN}/vendor-form/${id}?t=${token}`, expiresAt: expires.toMillis() };
});

/** Public: what the form needs to show. */
export const vendorFormLoad = onCall({ region: REGION }, async (req) => {
  const { snap } = await openVendor(req.data?.id, req.data?.t);
  const v = snap.data() || {};
  return {
    status: v.status,
    sent_back_reason: v.status === "sent_back" ? v.sent_back_reason || "" : "",
    fields: {
      legal_name: v.legal_name || v.name || "", trade_name: v.trade_name || "", company_type: v.company_type || "",
      contact_person: v.contact_person || "", phone: v.phone || "", email: v.email || "", address: v.address || "",
      gstin: v.gstin || "", pan: v.pan || "", msme_number: v.msme_number || "", category: v.category || "",
    },
    documents: Object.fromEntries(DOC_IDS.map((d) => [d, !!v.documents?.[d]])),
    bank_saved: !!v.bank_last4,
    agreements: await agreements(),
  };
});

/** Public: upload one document. */
export const vendorFormUpload = onCall({ region: REGION, memory: "512MiB" }, async (req) => {
  const { ref } = await openVendor(req.data?.id, req.data?.t);
  const d = req.data as { docId?: string; mimeType?: string; base64?: string };
  if (!DOC_IDS.includes(d.docId as (typeof DOC_IDS)[number])) throw new HttpsError("invalid-argument", "Unknown document");
  const ext = TYPES[String(d.mimeType)];
  if (!ext) throw new HttpsError("invalid-argument", "Upload a PDF, JPG or PNG");
  const buf = Buffer.from(String(d.base64 || ""), "base64");
  if (buf.length === 0 || buf.length > MAX_FILE) throw new HttpsError("invalid-argument", "File must be under 4 MB");
  const path = `vendor_docs/${ref.id}/${d.docId}-${Date.now()}.${ext}`;
  await getStorage().bucket().file(path).save(buf, { contentType: String(d.mimeType), resumable: false });
  await ref.update({ [`documents.${d.docId}`]: path, updated_at: FieldValue.serverTimestamp() });
  return { ok: true };
});

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const str = (v: unknown, max = 300) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const up = (v: unknown) => str(v, 40).toUpperCase().replace(/\s+/g, "");

/** Public: submit the form for approval. */
export const vendorFormSubmit = onCall({ region: REGION }, async (req) => {
  const { ref, snap } = await openVendor(req.data?.id, req.data?.t);
  const f = (req.data?.fields || {}) as Record<string, unknown>;
  const bank = (req.data?.bank || {}) as Record<string, unknown>;
  const sign = (req.data?.signature || {}) as { name?: string; accepted?: boolean };

  const legal = str(f.legal_name, 160);
  const gstin = up(f.gstin);
  const pan = up(f.pan);
  if (!legal) throw new HttpsError("invalid-argument", "Enter the legal name");
  if (!PAN.test(pan)) throw new HttpsError("invalid-argument", "Enter a valid PAN");
  if (gstin && !GSTIN.test(gstin)) throw new HttpsError("invalid-argument", "Enter a valid GSTIN");
  if (!sign.accepted || str(sign.name, 120).length < 3) throw new HttpsError("invalid-argument", "Type your full name and accept the agreements");

  const updates: Record<string, unknown> = {
    legal_name: legal, name: snap.get("name") || legal, trade_name: str(f.trade_name, 160), company_type: str(f.company_type, 60),
    contact_person: str(f.contact_person, 120), phone: str(f.phone, 20), email: str(f.email, 160).toLowerCase(), address: str(f.address, 500),
    gstin, pan, state_code: gstin.slice(0, 2) || null, msme_number: up(f.msme_number), category: str(f.category, 40),
    status: "submitted", submitted_at: FieldValue.serverTimestamp(), sent_back_reason: FieldValue.delete(), updated_at: FieldValue.serverTimestamp(),
  };

  const acct = str(bank.account_number, 30).replace(/\s+/g, "");
  if (acct || !snap.get("bank_last4")) {
    const ifsc = up(bank.ifsc);
    if (!/^[0-9]{6,20}$/.test(acct)) throw new HttpsError("invalid-argument", "Enter the bank account number (numbers only)");
    if (!IFSC.test(ifsc)) throw new HttpsError("invalid-argument", "Enter a valid IFSC code");
    const accountName = str(bank.account_name, 160);
    await ref.collection("private").doc("bank").set({ account_name: accountName, account_number: acct, ifsc, bank_name: str(bank.bank_name, 120), saved_at: FieldValue.serverTimestamp() });
    updates.bank_last4 = acct.slice(-4);
    updates.bank_account_name = accountName;
    updates.ifsc = ifsc;
  }

  const ag = await agreements();
  updates.agreements = {
    version: ag.version, signed_name: str(sign.name, 120), accepted: true, signed_at: FieldValue.serverTimestamp(),
    ip: str(req.rawRequest.headers["x-forwarded-for"] || req.rawRequest.ip, 80), user_agent: str(req.rawRequest.headers["user-agent"], 200),
    text_hash: createHash("sha256").update(`${ag.nda}\n${ag.conduct}\n${ag.terms}`).digest("hex"),
  };
  updates.agreements_signed = true;
  await ref.update(updates);

  // Tell accounts and admin that a vendor is waiting.
  const staff = await db.collection("users").where("role", "in", ["admin", "accounts"]).get();
  await Promise.all(staff.docs.filter((u) => u.get("is_active") !== false).map((u) => db.collection("notifications").add({
    user_id: u.id, type: "vendor", title: `Vendor details received: ${legal}`, message: "Check the documents and approve or send back.",
    link: `/vendors?open=${ref.id}`, is_read: false, created_at: FieldValue.serverTimestamp(),
  })));
  return { ok: true };
});
