import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  cancelOrRefundOrder,
  getPaymentOrderById,
  markOrderPaidAndActivatePro,
  updatePaymentOrderFields,
} from "@/lib/billing/orders";
import { getClickConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

function computeClickSign(params: {
  clickTransId: string;
  serviceId: string;
  secretKey: string;
  merchantTransId: string;
  merchantPrepareId?: string;
  amount: string;
  action: string;
  signTime: string;
}): string {
  const raw =
    params.action === "1"
      ? `${params.clickTransId}${params.serviceId}${params.secretKey}${params.merchantTransId}${params.merchantPrepareId ?? ""}${params.amount}${params.action}${params.signTime}`
      : `${params.clickTransId}${params.serviceId}${params.secretKey}${params.merchantTransId}${params.amount}${params.action}${params.signTime}`;
  return createHash("md5").update(raw, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bufB = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

async function parseClickBody(req: Request): Promise<Record<string, string>> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const json = (await req.json()) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json)) {
      out[k] = v === undefined || v === null ? "" : String(v);
    }
    return out;
  }

  if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
    const text = await req.text();
    if (ct.includes("application/x-www-form-urlencoded")) {
      const sp = new URLSearchParams(text);
      const out: Record<string, string> = {};
      sp.forEach((v, k) => {
        out[k] = v;
      });
      return out;
    }
  }

  try {
    const form = await req.formData();
    const out: Record<string, string> = {};
    form.forEach((v, k) => {
      if (typeof v === "string") out[k] = v;
    });
    return out;
  } catch {
    return {};
  }
}

export async function handleClickWebhook(req: Request) {
  const cfg = getClickConfig();
  if (!cfg.enabled) {
    return NextResponse.json({
      error: -8,
      error_note: "Click merchant is not configured",
    });
  }

  const body = await parseClickBody(req);
  const clickTransId = body.click_trans_id ?? "";
  const serviceId = body.service_id ?? "";
  const merchantTransId = body.merchant_trans_id ?? "";
  const merchantPrepareId = body.merchant_prepare_id ?? "";
  const amountRaw = body.amount ?? "0";
  const action = body.action ?? "";
  const errorCode = Number(body.error ?? 0);
  const signTime = body.sign_time ?? "";
  const signString = body.sign_string ?? "";

  if (!clickTransId || !merchantTransId || (action !== "0" && action !== "1")) {
    return NextResponse.json({
      error: -8,
      error_note: "Error in request from click",
    });
  }

  const expectedSign = computeClickSign({
    clickTransId,
    serviceId,
    secretKey: cfg.secretKey,
    merchantTransId,
    merchantPrepareId,
    amount: amountRaw,
    action,
    signTime,
  });

  if (!signString || !safeEqualHex(signString, expectedSign)) {
    return NextResponse.json({
      error: -1,
      error_note: "SIGN CHECK FAILED!",
    });
  }

  const order = await getPaymentOrderById(merchantTransId);
  if (!order) {
    return NextResponse.json({
      error: -5,
      error_note: "User/Order does not exist",
    });
  }

  if (order.status === "PAID") {
    return NextResponse.json({
      error: -4,
      error_note: "Already paid",
    });
  }

  if (order.status === "CANCELLED" || order.status === "REFUNDED") {
    return NextResponse.json({
      error: -9,
      error_note: "Transaction cancelled",
    });
  }

  const numericAmount = Math.round(Number(amountRaw));
  if (numericAmount !== order.amountUzs) {
    return NextResponse.json({
      error: -2,
      error_note: "Incorrect parameter amount",
    });
  }

  // Action 0: Prepare
  if (action === "0") {
    await updatePaymentOrderFields(order.id, {
      providerTxId: clickTransId,
    });

    return NextResponse.json({
      click_trans_id: clickTransId,
      merchant_trans_id: order.id,
      merchant_prepare_id: order.numericId,
      error: 0,
      error_note: "Success",
    });
  }

  // Action 1: Complete
  if (Number(merchantPrepareId) !== order.numericId) {
    return NextResponse.json({
      error: -6,
      error_note: "Transaction does not exist",
    });
  }

  if (errorCode < 0) {
    await cancelOrRefundOrder({
      orderId: order.id,
      reason: errorCode,
      revokeProIfPaid: false,
    });
    return NextResponse.json({
      click_trans_id: clickTransId,
      merchant_trans_id: order.id,
      merchant_confirm_id: order.numericId,
      error: -9,
      error_note: "Transaction cancelled",
    });
  }

  await markOrderPaidAndActivatePro({
    orderId: order.id,
    providerTxId: clickTransId,
  });

  return NextResponse.json({
    click_trans_id: clickTransId,
    merchant_trans_id: order.id,
    merchant_confirm_id: order.numericId,
    error: 0,
    error_note: "Success",
  });
}

export async function POST(req: Request) {
  return handleClickWebhook(req);
}
