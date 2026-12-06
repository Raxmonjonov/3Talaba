export type BillingCycle = "monthly" | "yearly";
export type PaymentProvider =
  | "click_qr"
  | "uzum_qr"
  | "click"
  | "payme"
  | "atmos"
  | "manual"
  | "sandbox";
export type SubscriptionTier = "FREE" | "PRO" | "MAX";
export type PaidPlanTier = "PRO" | "MAX";

// Exchange benchmark for UZS QR transfers (1 USD = 12,800 UZS)
export const USD_TO_UZS_RATE = 12_800;

// MAX: faqat yillik, $25/yil (~$2.08/oy)
export const MAX_YEARLY_USD = 25;

// PRO oylik va yillikda mavjud; MAX faqat yillikda (oylik olib tashlandi)
export const PLAN_PRICING: Record<
  PaidPlanTier,
  Partial<Record<BillingCycle, { usd: number; uzs: number; perMonthUsd: number }>>
> = {
  PRO: {
    monthly: {
      usd: 5,
      uzs: 64_000,
      perMonthUsd: 5,
    },
    yearly: {
      usd: 48,
      uzs: 614_400,
      perMonthUsd: 4,
    },
  },
  MAX: {
    // Faqat yillik oylik tarif olib tashlandi
    yearly: {
      usd: MAX_YEARLY_USD,
      uzs: MAX_YEARLY_USD * USD_TO_UZS_RATE, // 320 000 so'm
      perMonthUsd: 2.08,
    },
  },
};

// PRO ($5/month, $48/year -20%)
export const PRO_MONTHLY_USD = 5;
export const PRO_YEARLY_USD = 48; // $4/mo
export const MONTHLY_PRO_PRICE_UZS = PRO_MONTHLY_USD * USD_TO_UZS_RATE; // 64,000 so'm
export const YEARLY_PRO_PRICE_UZS = PRO_YEARLY_USD * USD_TO_UZS_RATE; // 614,400 -> rounded below

// Lesson & AI Voice Quotas:
// - FREE: strictly 5 lessons (Days 1..5), minimal AI trial (3 questions/day)
// - PRO ($5/month): ALL lessons + all features, limited daily AI voice usage (15 questions/day)
// - MAX ($25/year only): ALL lessons + all features + FULL UNLIMITED AI voice & deep mentoring (500/day)
export const FREE_MAX_LESSON_DAY = 5;
export const FREE_DAILY_VOICE_QUESTIONS = 3;
export const PRO_DAILY_VOICE_QUESTIONS = 15;
export const MAX_DAILY_VOICE_QUESTIONS = 500;

export function isPaidPlan(plan: SubscriptionTier | string | null | undefined): boolean {
  return plan === "PRO" || plan === "MAX";
}

export function getDailyVoiceLimitForPlan(plan: SubscriptionTier): number {
  if (plan === "MAX") return MAX_DAILY_VOICE_QUESTIONS;
  if (plan === "PRO") return PRO_DAILY_VOICE_QUESTIONS;
  return FREE_DAILY_VOICE_QUESTIONS;
}

export const QR_PAYMENT_METHODS = {
  click_qr: {
    id: "click_qr" as const,
    title: "CLICK Up",
    subtitle: "Click ilovasidagi QR-skaner orqali",
    qrImageSrc: "/payments/click-qr.jpg",
  },
  uzum_qr: {
    id: "uzum_qr" as const,
    title: "Uzum Bank",
    subtitle: "Uzum Bank ilovasidagi QR-skaner orqali",
    qrImageSrc: "/payments/uzum-qr.jpg",
  },
} as const;

export function formatProviderLabel(provider: string): string {
  switch (provider) {
    case "click_qr":
      return "CLICK QR";
    case "uzum_qr":
      return "UZUM BANK QR";
    case "click":
      return "CLICK";
    case "payme":
      return "PAYME";
    case "atmos":
      return "ATMOS";
    case "manual":
      return "KARTA";
    case "sandbox":
      return "SANDBOX";
    default:
      return provider.toUpperCase();
  }
}

/** MAX faqat yillik sotiladi: MAX uchun har doim "yearly" qaytaradi. */
export function normalizeBillingCycle(plan: PaidPlanTier, cycle: BillingCycle): BillingCycle {
  return plan === "MAX" ? "yearly" : cycle;
}

export function getOrderPricing(
  plan: PaidPlanTier,
  cycle: BillingCycle,
): { usd: number; uzs: number; perMonthUsd: number } {
  if (plan === "MAX") return PLAN_PRICING.MAX!.yearly!;
  return PLAN_PRICING[plan]![cycle]!;
}

export function getOrderAmountUzs(
  cycle: BillingCycle,
  plan: PaidPlanTier = "PRO",
): number {
  if (plan === "MAX") return PLAN_PRICING.MAX!.yearly!.uzs;
  return PLAN_PRICING[plan]![cycle]!.uzs;
}

export function getCycleDurationDays(cycle: BillingCycle): number {
  return cycle === "yearly" ? 365 : 30;
}

export function formatUzs(amount: number): string {
  return `${Math.round(amount).toLocaleString("ru-RU").replace(/,/g, " ")} so'm`;
}

export function formatUsd(amount: number): string {
  return `$${amount}`;
}

export function getTashkentDateKey(now: Date = new Date()): string {
  const tashkentMs = now.getTime() + 5 * 60 * 60 * 1000;
  return new Date(tashkentMs).toISOString().slice(0, 10);
}
