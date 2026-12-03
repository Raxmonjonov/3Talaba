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

// PRO ($20/month, $192/year -20%)
export const PRO_MONTHLY_USD = 20;
export const PRO_YEARLY_USD = 192; // $16/mo
export const MONTHLY_PRO_PRICE_UZS = PRO_MONTHLY_USD * USD_TO_UZS_RATE; // 256,000 so'm
export const YEARLY_PRO_PRICE_UZS = PRO_YEARLY_USD * USD_TO_UZS_RATE; // 2,457,600 -> rounded below

// MAX ($100/month, $960/year -20%)
export const MAX_MONTHLY_USD = 100;
export const MAX_YEARLY_USD = 960; // $80/mo

export const PLAN_PRICING: Record<
  PaidPlanTier,
  Record<BillingCycle, { usd: number; uzs: number; perMonthUsd: number }>
> = {
  PRO: {
    monthly: {
      usd: 20,
      uzs: 256_000,
      perMonthUsd: 20,
    },
    yearly: {
      usd: 192,
      uzs: 2_450_000,
      perMonthUsd: 16,
    },
  },
  MAX: {
    monthly: {
      usd: 100,
      uzs: 1_280_000,
      perMonthUsd: 100,
    },
    yearly: {
      usd: 960,
      uzs: 12_290_000,
      perMonthUsd: 80,
    },
  },
};

// Lesson & AI Voice Quotas:
// - FREE: strictly 3 lessons (Days 1..3), minimal AI trial (3 questions/day)
// - PRO ($20): ALL lessons + all features, limited daily AI voice usage (15 questions/day)
// - MAX ($100): ALL lessons + all features + FULL UNLIMITED AI voice & deep mentoring (500/day)
export const FREE_MAX_LESSON_DAY = 3;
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

export function getOrderPricing(
  plan: PaidPlanTier,
  cycle: BillingCycle,
): { usd: number; uzs: number; perMonthUsd: number } {
  return PLAN_PRICING[plan][cycle];
}

export function getOrderAmountUzs(
  cycle: BillingCycle,
  plan: PaidPlanTier = "PRO",
): number {
  return PLAN_PRICING[plan][cycle].uzs;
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
