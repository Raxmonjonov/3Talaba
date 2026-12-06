import { describe, expect, it } from "vitest";
import {
  buildPaywallOffers,
  buildPaywallSummary,
  buildVoiceQuotaPaywall,
} from "@/lib/billing/paywall";
import {
  FREE_DAILY_VOICE_QUESTIONS,
  PLAN_PRICING,
  PRO_DAILY_VOICE_QUESTIONS,
  formatUzs,
} from "@/lib/billing/plans";

describe("paywall summary", () => {
  const base = {
    currentDayNumber: 6,
    questionsAsked: 14,
    completedTasks: [0, 2, 3],
    universityName: "MIT",
  };

  it("counts the 5 completed free lessons when the student is on day 6", () => {
    const s = buildPaywallSummary(base);
    expect(s.lessonsCompleted).toBe(5);
    expect(s.freeLessonLimit).toBe(5);
    expect(s.questionsAsked).toBe(14);
    expect(s.tasksCompleted).toBe(3);
    expect(s.universityName).toBe("MIT");
  });

  it("clamps lessons completed to the free limit and never goes negative", () => {
    expect(buildPaywallSummary({ ...base, currentDayNumber: 40 }).lessonsCompleted).toBe(5);
    expect(buildPaywallSummary({ ...base, currentDayNumber: 0 }).lessonsCompleted).toBe(0);
    expect(buildPaywallSummary({ ...base, questionsAsked: -3 }).questionsAsked).toBe(0);
  });
});

describe("paywall offers", () => {
  const offers = buildPaywallOffers();

  it("highlights exactly one offer: Max yearly, listed first", () => {
    expect(offers.filter((o) => o.highlighted).map((o) => o.id)).toEqual(["max-yearly"]);
    expect(offers[0].id).toBe("max-yearly");
  });

  it("prices Max at $25 per year (320 000 so'm)", () => {
    const max = offers.find((o) => o.id === "max-yearly")!;
    expect(max.priceUsdLabel).toBe("$25");
    expect(max.priceUzsLabel).toBe(formatUzs(320_000));
    expect(PLAN_PRICING.MAX.yearly!.uzs).toBe(320_000);
  });

  it("links each offer to checkout with matching plan and cycle", () => {
    for (const o of offers) {
      const url = new URL(o.href, "https://flux.test");
      expect(url.pathname).toBe("/tolov");
      expect(url.searchParams.get("plan")).toBe(o.plan);
      expect(url.searchParams.get("cycle")).toBe(o.cycle);
    }
    expect(offers.find((o) => o.plan === "MAX")?.cycle).toBe("yearly");
  });

  it("derives prices and savings from PLAN_PRICING", () => {
    const yearly = offers.find((o) => o.id === "pro-yearly")!;
    const saving = PLAN_PRICING.PRO.monthly!.uzs * 12 - PLAN_PRICING.PRO.yearly!.uzs;
    expect(yearly.priceUzsLabel).toBe(formatUzs(614_400));
    expect(yearly.savingsLabel).toBe(`${formatUzs(saving)} tejaysiz`);
    expect(offers.find((o) => o.id === "pro-monthly")!.priceUsdLabel).toBe("$5");
  });
});

describe("voice quota paywall", () => {
  it("offers every paid plan to a FREE student and names the free limit", () => {
    const p = buildVoiceQuotaPaywall("FREE");
    expect(p.dailyLimit).toBe(FREE_DAILY_VOICE_QUESTIONS);
    expect(p.title).toContain(`${FREE_DAILY_VOICE_QUESTIONS} ta bepul savol`);
    expect(p.offers.map((o) => o.id)).toEqual(["max-yearly", "pro-yearly", "pro-monthly"]);
  });

  it("offers only Max to a PRO student, since Pro is what they already have", () => {
    const p = buildVoiceQuotaPaywall("PRO");
    expect(p.dailyLimit).toBe(PRO_DAILY_VOICE_QUESTIONS);
    expect(p.title).toContain(`${PRO_DAILY_VOICE_QUESTIONS} ta`);
    expect(p.offers.map((o) => o.plan)).toEqual(["MAX"]);
  });
});
