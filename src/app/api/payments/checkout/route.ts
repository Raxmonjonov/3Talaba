import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import {
  createPaymentOrder,
  getPaymentOrderById,
  listUserPaymentOrders,
  markOrderPaidAndActivatePro,
  updatePaymentOrderFields,
} from "@/lib/billing/orders";
import {
  getOrderPricing,
  normalizeBillingCycle,
  PLAN_PRICING,
  QR_PAYMENT_METHODS,
} from "@/lib/billing/plans";
import { verifyPaymentReceiptHidden } from "@/lib/billing/receipt-verifier";
import { sendAdminOrderAlertEmail } from "@/lib/email/mailer";
import {
  getAppUrl,
  getClickConfig,
  getPaymeConfig,
  getSupportEmail,
  isPaymentSandboxEnabled,
} from "@/lib/env";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const createCheckoutSchema = z.object({
  plan: z.enum(["PRO", "MAX"]).default("PRO"),
  billingCycle: z.enum(["monthly", "yearly"]).default("monthly"),
  provider: z.enum([
    "click_qr",
    "uzum_qr",
    "click",
    "payme",
    "atmos",
    "manual",
    "sandbox",
  ]),
  paymentNumber: z.string().trim().max(64).optional(),
  acceptedTerms: z.boolean().optional().default(true),
  customerPhone: z.string().trim().max(30).optional(),
  receiptImageDataUrl: z
    .string()
    .max(950_000, "Chek rasmi hajmi juda katta")
    .refine(
      (v) => v.startsWith("data:image/"),
      "Faqat to'lov cheki rasmini yuklash mumkin",
    )
    .optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Tizimga kiring" }, { status: 401 });
  }

  const orderId = new URL(req.url).searchParams.get("order")?.trim();
  const specificOrder = orderId ? await getPaymentOrderById(orderId) : null;
  const orders = await listUserPaymentOrders(user.id);

  return NextResponse.json({
    ok: true,
    user,
    pricing: PLAN_PRICING,
    qrMethods: QR_PAYMENT_METHODS,
    supportEmail: getSupportEmail(),
    sandboxEnabled: isPaymentSandboxEnabled(),
    order: specificOrder && specificOrder.userId === user.id ? specificOrder : null,
    orders,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) {
    return NextResponse.json({ error: "Avval hisobingizga kiring" }, { status: 401 });
  }

  const rl = checkRateLimit({
    key: `checkout:${user.id}`,
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Juda ko'p urinish. Biroz kutib qaytadan urinib ko'ring." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ma'lumot formati xato" }, { status: 400 });
  }

  const parsed = createCheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "To'lov ma'lumotlarini tekshiring" },
      { status: 400 },
    );
  }

  const {
    plan,
    billingCycle: requestedCycle,
    provider,
    paymentNumber,
    customerPhone,
    receiptImageDataUrl,
  } = parsed.data;
  // MAX faqat yillik sotiladi: oylik so'rov kelsa ham 365 kunlik obuna sifatida rasmiylashtiriladi
  const billingCycle = normalizeBillingCycle(plan, requestedCycle);
  const appUrl = getAppUrl();

  // 1. QR + Payment Number + Receipt Instant Verification Flow (CLICK QR & UZUM BANK QR)
  if (provider === "click_qr" || provider === "uzum_qr") {
    if (!paymentNumber || paymentNumber.replace(/[^a-zA-Z0-9]/g, "").length < 4) {
      return NextResponse.json(
        { error: "Chekdagi to'lov (tranzaksiya) raqamini kiriting." },
        { status: 400 },
      );
    }

    if (!receiptImageDataUrl) {
      return NextResponse.json(
        { error: "Tasdiqlash uchun to'lov cheki skrinshotini yuklang." },
        { status: 400 },
      );
    }

    const pricing = getOrderPricing(plan, billingCycle);
    const verification = await verifyPaymentReceiptHidden({
      imageDataUrl: receiptImageDataUrl,
      paymentNumber,
      expectedAmountUzs: pricing.uzs,
      expectedAmountUsd: pricing.usd,
      planName: plan,
    });

    if (verification.decision === "REJECTED") {
      return NextResponse.json(
        { ok: false, error: verification.publicMessage },
        { status: 400 },
      );
    }

    if (verification.decision === "APPROVED") {
      const noteText =
        verification.extractedSummary ||
        `${plan} · #${paymentNumber}`;

      const created = await createPaymentOrder({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        plan,
        billingCycle,
        provider,
        status: "PENDING",
        customerPhone,
        paymentNumber,
        receiptNote: `${noteText} ||IMG:${receiptImageDataUrl}`,
      });

      const paidOrder = await markOrderPaidAndActivatePro({
        orderId: created.id,
        providerTxId: verification.providerTxMarker ?? `QR-${Date.now()}`,
      });

      void sendAdminOrderAlertEmail({
        orderId: created.id,
        userName: user.name,
        userEmail: user.email,
        customerPhone,
        amountUzs: created.amountUzs,
        billingCycle: `${plan} (${billingCycle})`,
        provider,
        status: "PAID",
        receiptNote: `${noteText} ||IMG:${receiptImageDataUrl}`,
      });

      return NextResponse.json({
        ok: true,
        mode: "instant_paid",
        order: paidOrder ?? created,
        notice: verification.publicMessage,
      });
    }

    const pendingOrder = await createPaymentOrder({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      plan,
      billingCycle,
      provider,
      status: "PENDING_APPROVAL",
      customerPhone,
      paymentNumber,
      receiptNote: `${plan} · #${paymentNumber} ||IMG:${receiptImageDataUrl}`,
    });

    // Chek markerlarini (to'lov raqami + rasm hash) saqlaymiz, aks holda xuddi shu chekni
    // admin tasdiqlashidan oldin yoki keyin qayta yuborib, ikkinchi obunani olish mumkin edi.
    const markedOrder = verification.providerTxMarker
      ? await updatePaymentOrderFields(pendingOrder.id, {
          providerTxId: verification.providerTxMarker,
        })
      : null;

    return NextResponse.json({
      ok: true,
      mode: "pending_approval",
      order: markedOrder ?? pendingOrder,
      notice: verification.publicMessage,
    });
  }

  // 2. Optional Sandbox mode
  if (provider === "sandbox") {
    if (!isPaymentSandboxEnabled()) {
      return NextResponse.json(
        { error: "Sandbox rejimi o'chirilgan." },
        { status: 403 },
      );
    }

    const order = await createPaymentOrder({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      plan,
      billingCycle,
      provider: "sandbox",
      status: "PENDING",
    });

    const paid = await markOrderPaidAndActivatePro({
      orderId: order.id,
      providerTxId: `SBX-${Date.now()}`,
    });

    return NextResponse.json({
      ok: true,
      mode: "instant_paid",
      order: paid ?? order,
    });
  }

  // 3. Optional API redirect gateways
  if (provider === "payme") {
    const payme = getPaymeConfig();
    if (payme.enabled) {
      const order = await createPaymentOrder({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        plan,
        billingCycle,
        provider: "payme",
        status: "PENDING",
      });
      const returnUrl = `${appUrl}/tolov?order=${encodeURIComponent(order.id)}`;
      const paramsRaw = `m=${payme.merchantId};ac.order_id=${order.id};a=${order.amountUzs * 100};c=${returnUrl};l=uz`;
      const redirectUrl = `${payme.checkoutBaseUrl}/${Buffer.from(paramsRaw, "utf8").toString("base64")}`;
      return NextResponse.json({ ok: true, mode: "redirect", order, redirectUrl });
    }
  }

  if (provider === "click") {
    const click = getClickConfig();
    if (click.enabled) {
      const order = await createPaymentOrder({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        plan,
        billingCycle,
        provider: "click",
        status: "PENDING",
      });
      const returnUrl = `${appUrl}/tolov?order=${encodeURIComponent(order.id)}`;
      const redirectUrl = `https://my.click.uz/services/pay?service_id=${encodeURIComponent(click.serviceId)}&merchant_id=${encodeURIComponent(click.merchantId)}&amount=${order.amountUzs}&transaction_param=${encodeURIComponent(order.id)}&return_url=${encodeURIComponent(returnUrl)}`;
      return NextResponse.json({ ok: true, mode: "redirect", order, redirectUrl });
    }
  }

  return NextResponse.json(
    { error: "Tanlangan to'lov usuli hozircha faol emas" },
    { status: 400 },
  );
}
