// Pricing calculator, server side.
//
// The browser works out the price itself (the rate card is readable by
// everyone who quotes), but costs are admin-only, so the margin check happens
// here. Sales get back only "OK" or "Needs approval"; admin also gets the
// real margin. Nothing here sends anything to a customer or saves a quotation.
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../config.js";
import {
  computeQuote, costPerPiece, emptyRateCard, latestPurchasePrice, quoteKey,
  type ItemCost, type QuoteInput, type RateCard, type ResolvedCosts,
} from "./engine.js";

const REGION = "asia-south1";
const QUOTING_ROLES = new Set(["admin", "sales", "accounts", "user"]);

type CostsDoc = { items?: Record<string, ItemCost>; extras?: Record<string, number> };

async function me(uid: string | undefined) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first");
  const u = await db.collection("users").doc(uid).get();
  const role = String(u.get("role") || "");
  if (!u.exists || u.get("is_active") !== true || !QUOTING_ROLES.has(role)) {
    throw new HttpsError("permission-denied", "Your role can't make quotations");
  }
  return { uid, role, name: String(u.get("name") || u.get("displayName") || u.get("email") || "Someone") };
}

async function loadCard(): Promise<RateCard> {
  const s = await db.collection("pricing").doc("rate_card").get();
  return s.exists ? { ...emptyRateCard(), ...(s.data() as Partial<RateCard>) } : emptyRateCard();
}

async function resolveCosts(card: RateCard, itemId: string): Promise<ResolvedCosts> {
  const s = await db.collection("pricing").doc("costs").get();
  const doc = (s.exists ? s.data() : {}) as CostsDoc;
  const itemCost = doc.items?.[itemId];
  const productIds = [...new Set((itemCost?.parts ?? []).map((p) => p.productId).filter((x): x is string => !!x))];
  const live = new Map<string, number>();
  if (productIds.length) {
    const snaps = await db.getAll(...productIds.map((id) => db.collection("products").doc(id)));
    for (const p of snaps) {
      const price = p.exists ? latestPurchasePrice(p.data() as Parameters<typeof latestPurchasePrice>[0]) : undefined;
      if (price !== undefined) live.set(p.id, price);
    }
  }
  const piece = costPerPiece(itemCost, (id) => live.get(id));
  const extraCost: Record<string, number> = {};
  for (const ex of card.extras) extraCost[ex.id] = Number(doc.extras?.[ex.id]) || 0;
  return { itemCostPerPiece: piece === undefined ? {} : { [itemId]: piece }, extraCost };
}

function cleanInput(raw: unknown): QuoteInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const input: QuoteInput = {
    itemId: String(r.itemId ?? ""),
    quantity: Math.floor(Number(r.quantity) || 0),
    extraIds: Array.isArray(r.extraIds) ? r.extraIds.map(String).slice(0, 20) : [],
    discountPct: Number(r.discountPct) || 0,
  };
  if (typeof r.deliveryZoneId === "string" && r.deliveryZoneId) input.deliveryZoneId = r.deliveryZoneId;
  if (r.daysToDelivery !== undefined && r.daysToDelivery !== null && Number.isFinite(Number(r.daysToDelivery))) {
    input.daysToDelivery = Math.floor(Number(r.daysToDelivery));
  }
  return input;
}

/**
 * Check a quote. With `requestApproval: true` and a quote that needs approval,
 * it also files an approval request for admin and notifies them.
 */
export const priceQuote = onCall({ region: REGION }, async (req) => {
  const who = await me(req.auth?.uid);
  const data = (req.data ?? {}) as { input?: unknown; requestApproval?: boolean; note?: string; customerName?: string; leadId?: string };
  const input = cleanInput(data.input);
  const card = await loadCard();
  const isAdmin = who.role === "admin";
  const costs = await resolveCosts(card, input.itemId);
  const result = computeQuote(card, input, { uid: who.uid, isAdmin, costs });

  const key = quoteKey(input);
  let approval: { id: string; status: string } | undefined;
  if (result.ok && result.needsApproval) {
    const prior = await db.collection("price_approvals")
      .where("requested_by", "==", who.uid).where("key", "==", key)
      .orderBy("created_at", "desc").limit(1).get();
    const doc = prior.docs[0];
    if (doc) approval = { id: doc.id, status: String(doc.get("status")) };

    if (data.requestApproval && (!doc || doc.get("status") === "rejected")) {
      const item = card.items.find((i) => i.id === input.itemId);
      const ref = await db.collection("price_approvals").add({
        requested_by: who.uid,
        requested_by_name: who.name,
        key,
        input,
        item_name: item?.name ?? input.itemId,
        quantity: input.quantity,
        discount_pct: input.discountPct,
        total: result.total,
        per_piece: result.perPiece,
        reasons: result.reasons,
        note: String(data.note ?? "").slice(0, 500),
        customer_name: String(data.customerName ?? "").slice(0, 120),
        lead_id: String(data.leadId ?? "").slice(0, 80),
        status: "pending",
        created_at: FieldValue.serverTimestamp(),
      });
      approval = { id: ref.id, status: "pending" };
      const admins = await db.collection("users").where("role", "==", "admin").get();
      const batch = db.batch();
      for (const a of admins.docs) {
        if (a.get("is_active") !== true) continue;
        batch.set(db.collection("notifications").doc(), {
          user_id: a.id, type: "price_approval",
          title: "Price needs your approval",
          message: `${who.name}: ${input.quantity} × ${item?.name ?? "item"}, ₹${result.total.toLocaleString("en-IN")}${input.discountPct ? `, ${input.discountPct}% discount` : ""}`,
          link: "/pricing?tab=approvals", is_read: false, created_at: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }
  }

  // Sales never see cost or margin.
  const safe = { ...result };
  delete safe.cost;
  delete safe.marginPct;
  delete safe.minMarginPct;
  return { result: isAdmin ? result : safe, key, approval: approval ?? null };
});
