import { describe, expect, it } from "vitest";
import {
  computeNextSubscription,
  getSubscriptionState,
  isDueForRenewalReminder,
  isRedundantDowngradePurchase,
} from "@/lib/billing/subscription";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 7, 12);
const inDays = (d: number) => new Date(NOW + d * DAY).toISOString();

describe("computeNextSubscription", () => {
  it("starts a fresh subscription from now for a free user", () => {
    const r = computeNextSubscription({
      currentPlan: "FREE",
      currentExpiresAt: null,
      purchasedPlan: "PRO",
      purchasedDays: 30,
      nowMs: NOW,
    });
    expect(r.plan).toBe("PRO");
    expect(r.expiresAt.getTime()).toBe(NOW + 30 * DAY);
  });

  it("extends the same plan from its current expiry", () => {
    const r = computeNextSubscription({
      currentPlan: "PRO",
      currentExpiresAt: inDays(10),
      purchasedPlan: "PRO",
      purchasedDays: 30,
      nowMs: NOW,
    });
    expect(r.plan).toBe("PRO");
    expect(r.expiresAt.getTime()).toBe(NOW + 40 * DAY);
  });

  it("carries remaining PRO days over when upgrading to MAX", () => {
    const r = computeNextSubscription({
      currentPlan: "PRO",
      currentExpiresAt: inDays(12),
      purchasedPlan: "MAX",
      purchasedDays: 365,
      nowMs: NOW,
    });
    expect(r.plan).toBe("MAX");
    expect(r.expiresAt.getTime()).toBe(NOW + 377 * DAY);
  });

  it("never downgrades an active MAX when PRO is paid for", () => {
    const r = computeNextSubscription({
      currentPlan: "MAX",
      currentExpiresAt: inDays(100),
      purchasedPlan: "PRO",
      purchasedDays: 30,
      nowMs: NOW,
    });
    expect(r.plan).toBe("MAX");
    expect(r.expiresAt.getTime()).toBe(NOW + 130 * DAY);
  });

  it("ignores an already expired plan", () => {
    const r = computeNextSubscription({
      currentPlan: "MAX",
      currentExpiresAt: inDays(-5),
      purchasedPlan: "PRO",
      purchasedDays: 30,
      nowMs: NOW,
    });
    expect(r.plan).toBe("PRO");
    expect(r.expiresAt.getTime()).toBe(NOW + 30 * DAY);
  });
});

describe("getSubscriptionState", () => {
  it("reports active with plenty of time left", () => {
    expect(getSubscriptionState("PRO", inDays(20), NOW)).toEqual({
      kind: "active",
      plan: "PRO",
      daysLeft: 20,
    });
  });

  it("warns within the last 7 days", () => {
    expect(getSubscriptionState("MAX", inDays(3), NOW)).toEqual({
      kind: "expiring",
      plan: "MAX",
      daysLeft: 3,
    });
  });

  it("detects a lapsed subscription on a free effective plan", () => {
    expect(getSubscriptionState("FREE", inDays(-2), NOW)).toEqual({
      kind: "expired",
      expiredAt: inDays(-2),
    });
  });

  it("returns none for a user who never paid", () => {
    expect(getSubscriptionState("FREE", null, NOW)).toEqual({ kind: "none" });
  });
});

describe("isRedundantDowngradePurchase", () => {
  it("flags only PRO bought over an active MAX", () => {
    expect(isRedundantDowngradePurchase("MAX", "PRO")).toBe(true);
    expect(isRedundantDowngradePurchase("MAX", "MAX")).toBe(false);
    expect(isRedundantDowngradePurchase("PRO", "MAX")).toBe(false);
    expect(isRedundantDowngradePurchase("FREE", "PRO")).toBe(false);
  });
});

describe("isDueForRenewalReminder", () => {
  const base = { storedPlan: "PRO", renewalReminderFor: null, nowMs: NOW };

  it("is due inside the 3-day window when not yet sent", () => {
    expect(isDueForRenewalReminder({ ...base, proExpiresAt: inDays(2) })).toBe(true);
  });

  it("is not due too early, after expiry, or on the free plan", () => {
    expect(isDueForRenewalReminder({ ...base, proExpiresAt: inDays(5) })).toBe(false);
    expect(isDueForRenewalReminder({ ...base, proExpiresAt: inDays(-1) })).toBe(false);
    expect(
      isDueForRenewalReminder({ ...base, storedPlan: "FREE", proExpiresAt: inDays(2) }),
    ).toBe(false);
  });

  it("is sent once per expiry date and again after a renewal", () => {
    expect(
      isDueForRenewalReminder({ ...base, proExpiresAt: inDays(2), renewalReminderFor: inDays(2) }),
    ).toBe(false);
    expect(
      isDueForRenewalReminder({ ...base, proExpiresAt: inDays(2), renewalReminderFor: inDays(-28) }),
    ).toBe(true);
  });
});
