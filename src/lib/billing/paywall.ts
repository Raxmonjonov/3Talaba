import {
  FREE_MAX_LESSON_DAY,
  PLAN_PRICING,
  PRO_DAILY_VOICE_QUESTIONS,
  MAX_DAILY_VOICE_QUESTIONS,
  formatUzs,
  getDailyVoiceLimitForPlan,
  type BillingCycle,
  type PaidPlanTier,
} from "./plans";

/** Paywall'da ko'rsatiladigan o'quvchi natijasi (faqat client-safe maydonlar). */
export interface PaywallProgressInput {
  currentDayNumber: number;
  questionsAsked: number;
  completedTasks: number[];
  universityName: string;
}

export interface PaywallOffer {
  id: "pro-yearly" | "pro-monthly" | "max-yearly";
  plan: PaidPlanTier;
  cycle: BillingCycle;
  title: string;
  priceUzsLabel: string;
  priceUsdLabel: string;
  periodLabel: string;
  perDayUzsLabel: string;
  badge: string | null;
  savingsLabel: string | null;
  features: string[];
  highlighted: boolean;
  href: string;
}

export interface PaywallSummary {
  lessonsCompleted: number;
  freeLessonLimit: number;
  questionsAsked: number;
  tasksCompleted: number;
  universityName: string;
  offers: PaywallOffer[];
}

function perDayUzs(uzs: number, cycle: BillingCycle): number {
  const days = cycle === "yearly" ? 365 : 30;
  return Math.round(uzs / days / 100) * 100;
}

export function buildPaywallOffers(): PaywallOffer[] {
  const proMonthly = PLAN_PRICING.PRO.monthly!;
  const proYearly = PLAN_PRICING.PRO.yearly!;
  const maxYearly = PLAN_PRICING.MAX.yearly!;
  const yearlySavingUzs = proMonthly.uzs * 12 - proYearly.uzs;

  return [
    {
      id: "max-yearly",
      plan: "MAX",
      cycle: "yearly",
      title: "Max · Yillik",
      priceUzsLabel: formatUzs(maxYearly.uzs),
      priceUsdLabel: `$${maxYearly.usd}`,
      periodLabel: "yiliga",
      perDayUzsLabel: `kuniga ~${formatUzs(perDayUzs(maxYearly.uzs, "yearly"))}`,
      badge: "ENG FOYDALI",
      savingsLabel: "Cheksiz AI · Pro yillikdan ham arzon",
      features: [
        "Barcha darslar + chuqur mentorlik",
        `Kuniga ${MAX_DAILY_VOICE_QUESTIONS} tagacha ovozli AI savol`,
        "Eng faol o'quvchilar uchun",
      ],
      highlighted: true,
      href: "/tolov?plan=MAX&cycle=yearly",
    },
    {
      id: "pro-yearly",
      plan: "PRO",
      cycle: "yearly",
      title: "Pro · Yillik",
      priceUzsLabel: formatUzs(proYearly.uzs),
      priceUsdLabel: `$${proYearly.usd}`,
      periodLabel: "yiliga",
      perDayUzsLabel: `kuniga ~${formatUzs(perDayUzs(proYearly.uzs, "yearly"))}`,
      badge: null,
      savingsLabel: `${formatUzs(yearlySavingUzs)} tejaysiz`,
      features: [
        "Barcha kunlik darslar ochiladi",
        `Kuniga ${PRO_DAILY_VOICE_QUESTIONS} ta ovozli AI savol`,
        "Ariza va hujjatlar bo'yicha yo'l xaritasi",
      ],
      highlighted: false,
      href: "/tolov?plan=PRO&cycle=yearly",
    },
    {
      id: "pro-monthly",
      plan: "PRO",
      cycle: "monthly",
      title: "Pro · Oylik",
      priceUzsLabel: formatUzs(proMonthly.uzs),
      priceUsdLabel: `$${proMonthly.usd}`,
      periodLabel: "oyiga",
      perDayUzsLabel: `kuniga ~${formatUzs(perDayUzs(proMonthly.uzs, "monthly"))}`,
      badge: null,
      savingsLabel: null,
      features: [
        "Barcha kunlik darslar ochiladi",
        `Kuniga ${PRO_DAILY_VOICE_QUESTIONS} ta ovozli AI savol`,
        "Bir oylik sinov uchun qulay",
      ],
      highlighted: false,
      href: "/tolov?plan=PRO&cycle=monthly",
    },
  ];
}

export function buildPaywallSummary(input: PaywallProgressInput): PaywallSummary {
  const lessonsCompleted = Math.min(
    FREE_MAX_LESSON_DAY,
    Math.max(0, input.currentDayNumber - 1),
  );
  return {
    lessonsCompleted,
    freeLessonLimit: FREE_MAX_LESSON_DAY,
    questionsAsked: Math.max(0, input.questionsAsked),
    tasksCompleted: input.completedTasks.length,
    universityName: input.universityName,
    offers: buildPaywallOffers(),
  };
}

/** Kunlik ovozli savol limiti tugaganda ko'rsatiladigan paywall ma'lumoti. */
export interface VoiceQuotaPaywall {
  plan: "FREE" | "PRO";
  dailyLimit: number;
  title: string;
  description: string;
  offers: PaywallOffer[];
}

export function buildVoiceQuotaPaywall(plan: "FREE" | "PRO"): VoiceQuotaPaywall {
  const dailyLimit = getDailyVoiceLimitForPlan(plan);
  const all = buildPaywallOffers();
  if (plan === "PRO") {
    return {
      plan,
      dailyLimit,
      title: `Bugungi ${dailyLimit} ta ovozli savol tugadi`,
      description: `Max tarifida AI ustozga kuniga ${MAX_DAILY_VOICE_QUESTIONS} tagacha savol berasiz. Hozircha darsni tinglashda davom etishingiz mumkin.`,
      offers: all.filter((o) => o.plan === "MAX"),
    };
  }
  return {
    plan,
    dailyLimit,
    title: `Bugungi ${dailyLimit} ta bepul savol tugadi`,
    description: `Pro tarifida kuniga ${PRO_DAILY_VOICE_QUESTIONS} ta, Max tarifida ${MAX_DAILY_VOICE_QUESTIONS} tagacha savol berasiz. Hozircha darsni tinglashda davom etishingiz mumkin.`,
    offers: all,
  };
}
