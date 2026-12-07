import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as paymePost } from "@/app/api/payments/payme/route";
import { POST as clickPost } from "@/app/api/payments/click/route";
import { POST as checkoutPost } from "@/app/api/payments/checkout/route";
import { PATCH as adminPatch } from "@/app/api/admin/route";
import { GET as cronGet } from "@/app/api/cron/lesson-notifications/route";
import { POST as ttsPost } from "@/app/api/tts/route";
import { POST as voiceTurnPost } from "@/app/api/ai/voice-turn/route";
import { dispatchRenewalReminders } from "@/lib/billing/renewal-reminders";
import {
  activateUserProSubscription,
  createSessionToken,
  getUserProfileById,
  isEmailConfiguredAdmin,
  registerUserAccount,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { createPaymentOrder, getPaymentOrderById } from "@/lib/billing/orders";
import {
  MONTHLY_PRO_PRICE_UZS,
  PLAN_PRICING,
  QR_PAYMENT_METHODS,
} from "@/lib/billing/plans";
import { getLocalDataDir } from "@/lib/env";
import {
  checkRateLimit,
  resetRateLimitsForTests,
} from "@/lib/security/rate-limit";

// tests/setup.ts har bir test fayliga vaqtinchalik FLUX_DATA_DIR beradi
const dataDir = getLocalDataDir();
const usersPath = path.join(dataDir, "users.json");
const ordersPath = path.join(dataDir, "orders.json");

let originalUsersRaw: string | null = null;
let originalOrdersRaw: string | null = null;
const prevEnv = { ...process.env };

beforeAll(async () => {
  try {
    originalUsersRaw = await readFile(usersPath, "utf8");
  } catch {
    originalUsersRaw = null;
  }
  try {
    originalOrdersRaw = await readFile(ordersPath, "utf8");
  } catch {
    originalOrdersRaw = null;
  }

  // Force local JSON fallback during unit tests so external DB state is untouched
  process.env.DATABASE_URL = "";
  process.env.PAYME_MERCHANT_ID = "test_payme_merchant";
  process.env.PAYME_SECRET_KEY = "test_payme_secret_999";
  process.env.PAYME_TEST_MODE = "false";
  process.env.CLICK_SERVICE_ID = "77701";
  process.env.CLICK_MERCHANT_ID = "88801";
  process.env.CLICK_SECRET_KEY = "click_secret_xyz";
  process.env.CRON_SECRET = "cron_top_secret_2026";
});

afterAll(async () => {
  process.env = { ...prevEnv };
  if (originalUsersRaw !== null) {
    await writeFile(usersPath, originalUsersRaw, "utf8");
  } else {
    await rm(usersPath, { force: true });
  }
  if (originalOrdersRaw !== null) {
    await writeFile(ordersPath, originalOrdersRaw, "utf8");
  } else {
    await rm(ordersPath, { force: true });
  }
});

describe("SaaS Payment Gateways (Payme JSON-RPC 2.0 & Click SHOP API)", () => {
  it("completes full Payme Check -> Create -> Perform -> PRO activation -> Cancel refund lifecycle", async () => {
    const email = `payme-test-${Date.now()}@flux.uz`;
    const reg = await registerUserAccount({
      name: "Payme Mijoz",
      email,
      password: "Password123!",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const order = await createPaymentOrder({
      userId: reg.user.id,
      userEmail: reg.user.email,
      userName: reg.user.name,
      billingCycle: "monthly",
      provider: "payme",
    });

    const badAuthRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from("Paycom:wrong").toString("base64")}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "CheckPerformTransaction",
          params: { amount: MONTHLY_PRO_PRICE_UZS * 100, account: { order_id: order.id } },
        }),
      }),
    );
    const badAuthJson = (await badAuthRes.json()) as { error?: { code: number } };
    expect(badAuthRes.status).toBe(200);
    expect(badAuthJson.error?.code).toBe(-32504);

    const authHeader = `Basic ${Buffer.from("Paycom:test_payme_secret_999").toString("base64")}`;

    // 1. CheckPerformTransaction (wrong amount -> -31001)
    const wrongAmtRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "CheckPerformTransaction",
          params: { amount: 5000, account: { order_id: order.id } },
        }),
      }),
    );
    expect(((await wrongAmtRes.json()) as { error?: { code: number } }).error?.code).toBe(-31001);

    // 2. CheckPerformTransaction (exact tiyin -> allow: true)
    const checkOkRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "CheckPerformTransaction",
          params: { amount: MONTHLY_PRO_PRICE_UZS * 100, account: { order_id: order.id } },
        }),
      }),
    );
    expect(((await checkOkRes.json()) as { result?: { allow: boolean } }).result?.allow).toBe(true);

    // 3. CreateTransaction
    const txId = `payme_tx_${Date.now()}`;
    const createTime = Date.now();
    const createRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "CreateTransaction",
          params: {
            id: txId,
            time: createTime,
            amount: MONTHLY_PRO_PRICE_UZS * 100,
            account: { order_id: order.id },
          },
        }),
      }),
    );
    const createJson = (await createRes.json()) as { result?: { state: number } };
    expect(createJson.result?.state).toBe(1);

    // 4. PerformTransaction -> activates PRO!
    const performRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 5,
          method: "PerformTransaction",
          params: { id: txId },
        }),
      }),
    );
    const performJson = (await performRes.json()) as { result?: { state: number } };
    expect(performJson.result?.state).toBe(2);

    const upgradedProfile = await getUserProfileById(reg.user.id);
    expect(upgradedProfile?.plan).toBe("PRO");
    expect((await getPaymentOrderById(order.id))?.status).toBe("PAID");

    // 5. CancelTransaction (refunds state 2 -> -2 and revokes PRO)
    const cancelRes = await paymePost(
      new Request("http://localhost:3000/api/payments/payme", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authHeader },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 6,
          method: "CancelTransaction",
          params: { id: txId, reason: 5 },
        }),
      }),
    );
    const cancelJson = (await cancelRes.json()) as { result?: { state: number } };
    expect(cancelJson.result?.state).toBe(-2);

    const revokedProfile = await getUserProfileById(reg.user.id);
    expect(revokedProfile?.plan).toBe("FREE");
  });

  it("verifies Click MD5 signatures and activates PRO on Prepare + Complete", async () => {
    const email = `click-test-${Date.now()}@flux.uz`;
    const reg = await registerUserAccount({
      name: "Click Mijoz",
      email,
      password: "Password123!",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const order = await createPaymentOrder({
      userId: reg.user.id,
      userEmail: reg.user.email,
      userName: reg.user.name,
      billingCycle: "monthly",
      provider: "click",
    });

    const clickTransId = "99001122";
    const serviceId = "77701";
    const secret = "click_secret_xyz";
    const amount = String(MONTHLY_PRO_PRICE_UZS);
    const signTime = "2026-11-30 20:30:00";

    // Bad signature -> error: -1
    const badRes = await clickPost(
      new Request("http://localhost:3000/api/payments/click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          click_trans_id: clickTransId,
          service_id: serviceId,
          merchant_trans_id: order.id,
          amount,
          action: "0",
          sign_time: signTime,
          sign_string: "invalid_md5",
        }),
      }),
    );
    expect(((await badRes.json()) as { error: number }).error).toBe(-1);

    // Valid Prepare (action = 0)
    const prepareSign = createHash("md5")
      .update(`${clickTransId}${serviceId}${secret}${order.id}${amount}0${signTime}`)
      .digest("hex");

    const prepRes = await clickPost(
      new Request("http://localhost:3000/api/payments/click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          click_trans_id: clickTransId,
          service_id: serviceId,
          merchant_trans_id: order.id,
          amount,
          action: "0",
          sign_time: signTime,
          sign_string: prepareSign,
        }),
      }),
    );
    const prepJson = (await prepRes.json()) as {
      error: number;
      merchant_prepare_id: number;
    };
    expect(prepJson.error).toBe(0);
    expect(prepJson.merchant_prepare_id).toBe(order.numericId);

    // Valid Complete (action = 1)
    const completeSign = createHash("md5")
      .update(
        `${clickTransId}${serviceId}${secret}${order.id}${prepJson.merchant_prepare_id}${amount}1${signTime}`,
      )
      .digest("hex");

    const compRes = await clickPost(
      new Request("http://localhost:3000/api/payments/click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          click_trans_id: clickTransId,
          service_id: serviceId,
          merchant_trans_id: order.id,
          merchant_prepare_id: String(prepJson.merchant_prepare_id),
          amount,
          action: "1",
          error: "0",
          sign_time: signTime,
          sign_string: completeSign,
        }),
      }),
    );
    expect(((await compRes.json()) as { error: number }).error).toBe(0);

    const profile = await getUserProfileById(reg.user.id);
    expect(profile?.plan).toBe("PRO");
  });
});

describe("API Security Guards (Rate Limiting, AI Auth & Cron Secret)", () => {
  it("enforces sliding-window rate limits accurately", () => {
    resetRateLimitsForTests();
    const a = checkRateLimit({ key: "test:ip", limit: 2, windowMs: 60_000, now: 1000 });
    const b = checkRateLimit({ key: "test:ip", limit: 2, windowMs: 60_000, now: 2000 });
    const c = checkRateLimit({ key: "test:ip", limit: 2, windowMs: 60_000, now: 3000 });

    expect(a.allowed).toBe(true);
    expect(b.allowed).toBe(true);
    expect(c.allowed).toBe(false);
    expect(c.retryAfterSec).toBeGreaterThan(0);
  });

  it("blocks unauthenticated abuse on /api/ai/voice-turn, arbitrary /api/tts, and /api/cron", async () => {
    const cronUnauth = await cronGet(
      new Request("http://localhost:3000/api/cron/lesson-notifications"),
    );
    expect(cronUnauth.status).toBe(401);

    const cronAuth = await cronGet(
      new Request("http://localhost:3000/api/cron/lesson-notifications", {
        headers: { Authorization: "Bearer cron_top_secret_2026" },
      }),
    );
    expect(cronAuth.status).toBe(200);

    const voiceUnauth = await voiceTurnPost(
      new Request("http://localhost:3000/api/ai/voice-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ browserTranscript: "Salom" }),
      }),
    );
    expect(voiceUnauth.status).toBe(401);

    const ttsArbitraryGuest = await ttsPost(
      new Request("http://localhost:3000/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Begona bot matni o'qilmasin!" }),
      }),
    );
    expect(ttsArbitraryGuest.status).toBe(401);

    // Authenticated FREE user gets 3 voice questions per day, then 4th triggers requiresProUpgrade
    resetRateLimitsForTests();
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    process.env.GEMINI_API_KEY = "";
    process.env.OPENAI_API_KEY = "";

    const freeReg = await registerUserAccount({
      name: "Bepul O'quvchi",
      email: `free-voice-${Date.now()}@flux.uz`,
      password: "Password123!",
    });
    expect(freeReg.ok).toBe(true);
    if (freeReg.ok) {
      const sessionCookie = `${SESSION_COOKIE_NAME}=${createSessionToken(freeReg.user)}`;
      for (let i = 1; i <= 3; i++) {
        const res = await voiceTurnPost(
          new Request("http://localhost:3000/api/ai/voice-turn", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Cookie: sessionCookie,
            },
            body: JSON.stringify({ browserTranscript: "Grant qanday olinadi?" }),
          }),
        );
        const json = (await res.json()) as { requiresProUpgrade?: boolean };
        expect(res.status).toBe(200);
        expect(json.requiresProUpgrade).toBeUndefined();
      }

      const fourthRes = await voiceTurnPost(
        new Request("http://localhost:3000/api/ai/voice-turn", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: sessionCookie,
          },
          body: JSON.stringify({ browserTranscript: "To'rtinchi savol" }),
        }),
      );
      const fourthJson = (await fourthRes.json()) as { requiresProUpgrade?: boolean };
      expect(fourthRes.status).toBe(200);
      expect(fourthJson.requiresProUpgrade).toBe(true);
    }

    process.env.GEMINI_API_KEY = prevGemini;
    process.env.OPENAI_API_KEY = prevOpenAi;
  });

  it("verifies paymentNumber + receipt silently, auto-unlocks PRO ($20) and MAX ($100), and blocks duplicates", async () => {
    const clickBuf = await readFile(
      path.join(process.cwd(), "public", QR_PAYMENT_METHODS.click_qr.qrImageSrc),
    );
    const uzumBuf = await readFile(
      path.join(process.cwd(), "public", QR_PAYMENT_METHODS.uzum_qr.qrImageSrc),
    );
    expect(clickBuf.byteLength).toBeGreaterThan(10_000);
    expect(uzumBuf.byteLength).toBeGreaterThan(10_000);
    expect(isEmailConfiguredAdmin("Flux_companiy@protonmail.com")).toBe(true);

    const prevGeminiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-vision-key";

    const validDummyImgPro = `data:image/jpeg;base64,${Buffer.alloc(600, 11).toString("base64")}`;
    const validDummyImgMax = `data:image/jpeg;base64,${Buffer.alloc(600, 22).toString("base64")}`;
    const wrongAmtDummyImg = `data:image/jpeg;base64,${Buffer.alloc(600, 33).toString("base64")}`;

    const studentA = await registerUserAccount({
      name: "O'quvchi PRO",
      email: `rcpt-pro-${Date.now()}@flux.uz`,
      password: "Password123!",
    });
    const studentB = await registerUserAccount({
      name: "O'quvchi MAX",
      email: `rcpt-max-${Date.now()}@flux.uz`,
      password: "Password123!",
    });
    expect(studentA.ok && studentB.ok).toBe(true);
    if (!studentA.ok || !studentB.ok) return;

    const cookieA = `${SESSION_COOKIE_NAME}=${createSessionToken(studentA.user)}`;
    const cookieB = `${SESSION_COOKIE_NAME}=${createSessionToken(studentB.user)}`;

    // Missing paymentNumber -> 400
    const missingNumRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          plan: "PRO",
          billingCycle: "monthly",
          provider: "click_qr",
          receiptImageDataUrl: validDummyImgPro,
        }),
      }),
    );
    expect(missingNumRes.status).toBe(400);

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // Case 1: Wrong amount (10,000 UZS instead of $20 = 256,000 UZS) -> REJECTED without mentioning AI
    fetchSpy.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isBankReceipt: true,
                      isQrOrInputScreenOnly: false,
                      isPaidSuccess: true,
                      currency: "UZS",
                      transferAmount: 10000,
                      totalAmount: 10000,
                      transactionId: "TXWRONG10K",
                      allVisibleNumbers: "TXWRONG10K",
                      receiptDateTime: "01.12.2026 16:15",
                      paymentApp: "click",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const wrongRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          plan: "PRO",
          billingCycle: "monthly",
          provider: "click_qr",
          paymentNumber: "TXWRONG10K",
          receiptImageDataUrl: wrongAmtDummyImg,
        }),
      }),
    );
    const wrongJson = (await wrongRes.json()) as { error?: string };
    expect(wrongRes.status).toBe(400);
    expect(wrongJson.error).not.toMatch(/AI|Gemini|OpenAI/i);

    // Case 2: Valid PRO ($20 = 256,000 UZS) receipt + matching paymentNumber -> activates PRO!
    const proTx = `CLKPRO${Date.now()}`;
    fetchSpy.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isBankReceipt: true,
                      isQrOrInputScreenOnly: false,
                      isPaidSuccess: true,
                      currency: "UZS",
                      transferAmount: PLAN_PRICING.PRO.monthly!.uzs,
                      totalAmount: PLAN_PRICING.PRO.monthly!.uzs,
                      transactionId: proTx,
                      allVisibleNumbers: proTx,
                      receiptDateTime: "01.12.2026 16:16",
                      paymentApp: "click",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const proRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({
          plan: "PRO",
          billingCycle: "monthly",
          provider: "click_qr",
          paymentNumber: proTx,
          receiptImageDataUrl: validDummyImgPro,
        }),
      }),
    );
    expect(proRes.status).toBe(200);
    expect((await getUserProfileById(studentA.user.id))?.plan).toBe("PRO");

    // Case 3: Reusing the same paymentNumber -> immediately BLOCKED before Vision call!
    const dupPayNumRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({
          plan: "PRO",
          billingCycle: "monthly",
          provider: "click_qr",
          paymentNumber: proTx,
          receiptImageDataUrl: validDummyImgMax,
        }),
      }),
    );
    expect(dupPayNumRes.status).toBe(400);
    expect((await getUserProfileById(studentB.user.id))?.plan).toBe("FREE");

    // Case 4: Valid MAX ($100 = 1,280,000 UZS) receipt + matching paymentNumber -> activates MAX!
    const maxTx = `UZMMAX${Date.now()}`;
    fetchSpy.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isBankReceipt: true,
                      isQrOrInputScreenOnly: false,
                      isPaidSuccess: true,
                      currency: "UZS",
                      transferAmount: PLAN_PRICING.MAX.yearly!.uzs,
                      totalAmount: PLAN_PRICING.MAX.yearly!.uzs,
                      transactionId: maxTx,
                      allVisibleNumbers: maxTx,
                      receiptDateTime: "01.12.2026 16:18",
                      paymentApp: "uzum",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const maxRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({
          plan: "MAX",
          billingCycle: "monthly",
          provider: "uzum_qr",
          paymentNumber: maxTx,
          receiptImageDataUrl: validDummyImgMax,
        }),
      }),
    );
    expect(maxRes.status).toBe(200);
    expect((await getUserProfileById(studentB.user.id))?.plan).toBe("MAX");

    // Faol MAX egasidan PRO uchun pul olinmaydi (aks holda MAX'dan PRO'ga tushib qolardi)
    const redundantProRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({
          plan: "PRO",
          billingCycle: "monthly",
          provider: "click_qr",
          paymentNumber: "998877665",
          receiptImageDataUrl: validDummyImgPro,
        }),
      }),
    );
    expect(redundantProRes.status).toBe(409);
    expect((await getUserProfileById(studentB.user.id))?.plan).toBe("MAX");

    fetchSpy.mockRestore();
    process.env.GEMINI_API_KEY = prevGeminiKey;
  });

  it("sends a renewal reminder once per expiry date", async () => {
    const reg = await registerUserAccount({
      name: "Eslatma O'quvchi",
      email: `renew-${Date.now()}@flux.uz`,
      password: "Password123!",
    });
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const profile = await activateUserProSubscription({ userId: reg.user.id, billingCycle: "monthly" });
    const expMs = new Date(profile!.proExpiresAt!).getTime();
    const twoDaysBefore = expMs - 2 * 24 * 60 * 60 * 1000;

    expect(await dispatchRenewalReminders(twoDaysBefore)).toBeGreaterThanOrEqual(1);
    // Xuddi shu muddat uchun qayta yuborilmaydi
    expect(await dispatchRenewalReminders(twoDaysBefore + 60_000)).toBe(0);
  });

  it("emails the student when an admin approves or rejects a pending receipt", async () => {
    const stamp = Date.now();
    const adminEmail = `admin-${stamp}@flux.uz`;
    process.env.ADMIN_EMAILS = adminEmail;
    const admin = await registerUserAccount({ name: "Admin", email: adminEmail, password: "Password123!" });
    const student = await registerUserAccount({
      name: "Kutayotgan O'quvchi",
      email: `pending-${stamp}@flux.uz`,
      password: "Password123!",
    });
    expect(admin.ok && student.ok).toBe(true);
    if (!admin.ok || !student.ok) return;
    const adminCookie = `${SESSION_COOKIE_NAME}=${createSessionToken(admin.user)}`;

    const newPending = () =>
      createPaymentOrder({
        userId: student.user.id,
        userEmail: student.user.email,
        userName: student.user.name,
        plan: "PRO",
        billingCycle: "monthly",
        provider: "click_qr",
        status: "PENDING_APPROVAL",
        paymentNumber: `${stamp}`,
      });
    const patch = (body: unknown) =>
      adminPatch(
        new Request("http://localhost:3000/api/admin", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Cookie: adminCookie },
          body: JSON.stringify(body),
        }),
      );

    const rejected = await newPending();
    expect((await patch({ action: "cancel_order", orderId: rejected.id })).status).toBe(200);

    const approved = await newPending();
    expect((await patch({ action: "approve_order", orderId: approved.id })).status).toBe(200);
    expect((await getUserProfileById(student.user.id))?.plan).toBe("PRO");

    const outbox = JSON.parse(
      await readFile(path.join(dataDir, "outbox-emails.json"), "utf8"),
    ) as Array<{ toEmail: string; meta?: { type?: string } }>;
    const typesForStudent = outbox
      .filter((e) => e.toEmail === student.user.email)
      .map((e) => e.meta?.type);
    expect(typesForStudent).toContain("order-rejected");
    expect(typesForStudent).toContain("order-approved");

    // Allaqachon to'langan buyurtmani qayta tasdiqlash ikkinchi xat yubormaydi
    await patch({ action: "approve_order", orderId: approved.id });
    const outboxAfter = JSON.parse(
      await readFile(path.join(dataDir, "outbox-emails.json"), "utf8"),
    ) as Array<{ toEmail: string; meta?: { type?: string } }>;
    expect(
      outboxAfter.filter((e) => e.toEmail === student.user.email && e.meta?.type === "order-approved"),
    ).toHaveLength(1);
  });
});
