import type { PaidPlanTier, SubscriptionTier } from "@/lib/billing/plans";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Obuna tugashiga shuncha kun qolganda kabinetda yangilash eslatmasi ko'rsatiladi. */
export const RENEWAL_WARNING_DAYS = 7;

/** Obuna tugashiga shuncha kun qolganda bir martalik email eslatma yuboriladi. */
export const RENEWAL_REMINDER_DAYS = 3;

const PLAN_RANK: Record<SubscriptionTier, number> = { FREE: 0, PRO: 1, MAX: 2 };

function remainingMs(expiresAt: Date | string | null | undefined, nowMs: number): number {
  if (!expiresAt) return 0;
  const expMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expMs)) return 0;
  return Math.max(0, expMs - nowMs);
}

/**
 * To'lovdan keyingi obuna holatini hisoblaydi. Qolgan muddat hech qachon kuyib ketmaydi:
 * - o'sha tarifni uzaytirish: joriy tugash sanasiga qo'shiladi;
 * - yuqoriroq tarifga o'tish (PRO → MAX): eski tarifning qolgan kunlari yangisiga o'tkaziladi;
 * - faol yuqori tarif ustidan pastrog'ini olish (MAX ustidan PRO): yuqori tarif saqlanib,
 *   muddati uzaytiriladi, foydalanuvchi pastga tushirilmaydi.
 */
export function computeNextSubscription(params: {
  currentPlan: SubscriptionTier | null | undefined;
  currentExpiresAt: Date | string | null | undefined;
  purchasedPlan: PaidPlanTier;
  purchasedDays: number;
  nowMs?: number;
}): { plan: PaidPlanTier; expiresAt: Date } {
  const nowMs = params.nowMs ?? Date.now();
  const current: SubscriptionTier = params.currentPlan ?? "FREE";
  const carryMs = current === "FREE" ? 0 : remainingMs(params.currentExpiresAt, nowMs);
  const plan: PaidPlanTier =
    carryMs > 0 && PLAN_RANK[current] > PLAN_RANK[params.purchasedPlan]
      ? (current as PaidPlanTier)
      : params.purchasedPlan;

  return {
    plan,
    expiresAt: new Date(nowMs + carryMs + params.purchasedDays * DAY_MS),
  };
}

export type SubscriptionState =
  | { kind: "none" }
  | { kind: "active"; plan: PaidPlanTier; daysLeft: number }
  | { kind: "expiring"; plan: PaidPlanTier; daysLeft: number }
  | { kind: "expired"; expiredAt: string };

/**
 * Kabinet uchun obuna holati. `plan` sessiyadagi effektiv tarif (muddati o'tgan bo'lsa FREE),
 * shuning uchun "expired" holati FREE + o'tgan proExpiresAt orqali aniqlanadi.
 */
export function getSubscriptionState(
  plan: SubscriptionTier | null | undefined,
  proExpiresAt: string | null | undefined,
  nowMs: number = Date.now(),
): SubscriptionState {
  const expMs = proExpiresAt ? new Date(proExpiresAt).getTime() : Number.NaN;

  if (plan === "PRO" || plan === "MAX") {
    if (Number.isNaN(expMs)) return { kind: "active", plan, daysLeft: Infinity };
    const daysLeft = Math.max(0, Math.ceil((expMs - nowMs) / DAY_MS));
    return daysLeft <= RENEWAL_WARNING_DAYS
      ? { kind: "expiring", plan, daysLeft }
      : { kind: "active", plan, daysLeft };
  }

  if (!Number.isNaN(expMs) && expMs <= nowMs) {
    return { kind: "expired", expiredAt: new Date(expMs).toISOString() };
  }
  return { kind: "none" };
}

/** Faol MAX egasi PRO sotib olmoqchi bo'lsa true: bu pul uchun hech narsa bermaydi. */
export function isRedundantDowngradePurchase(
  currentPlan: SubscriptionTier | null | undefined,
  purchasedPlan: PaidPlanTier,
): boolean {
  return currentPlan === "MAX" && purchasedPlan === "PRO";
}

/**
 * Email eslatma kerakmi: obuna faol, tugashiga RENEWAL_REMINDER_DAYS yoki kamroq qolgan va
 * aynan shu tugash sanasi uchun hali eslatma yuborilmagan. Uzaytirilganda tugash sanasi
 * o'zgaradi, shuning uchun keyingi muddat uchun eslatma yana yuboriladi.
 */
export function isDueForRenewalReminder(params: {
  storedPlan: string | null | undefined;
  proExpiresAt: Date | string | null | undefined;
  renewalReminderFor: Date | string | null | undefined;
  nowMs?: number;
}): boolean {
  if (params.storedPlan !== "PRO" && params.storedPlan !== "MAX") return false;
  if (!params.proExpiresAt) return false;
  const nowMs = params.nowMs ?? Date.now();
  const expMs = new Date(params.proExpiresAt).getTime();
  if (Number.isNaN(expMs) || expMs <= nowMs) return false;
  if (expMs - nowMs > RENEWAL_REMINDER_DAYS * DAY_MS) return false;
  const sentForMs = params.renewalReminderFor
    ? new Date(params.renewalReminderFor).getTime()
    : Number.NaN;
  return sentForMs !== expMs;
}
