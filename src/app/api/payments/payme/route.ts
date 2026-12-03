import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  cancelOrRefundOrder,
  getPaymentOrderById,
  getPaymentOrderByProviderTx,
  listPaymeStatementOrders,
  markOrderPaidAndActivatePro,
  updatePaymentOrderFields,
} from "@/lib/billing/orders";
import { getPaymeConfig } from "@/lib/env";

export const dynamic = "force-dynamic";

const PAYME_TIMEOUT_MS = 12 * 60 * 60 * 1000; // 12 hours per Payme spec

interface LocalizedMsg {
  uz: string;
  ru: string;
  en: string;
}

function rpcError(
  id: unknown,
  code: number,
  message: LocalizedMsg,
  data?: string,
) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: {
        code,
        message,
        ...(data ? { data } : {}),
      },
    },
    { status: 200 },
  );
}

function rpcResult(id: unknown, result: Record<string, unknown>) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    { status: 200 },
  );
}

function verifyPaymeBasicAuth(authHeader: string | null, secretKey: string): boolean {
  if (!secretKey || !authHeader || !authHeader.startsWith("Basic ")) {
    return false;
  }
  const b64 = authHeader.slice(6).trim();
  let decoded = "";
  try {
    decoded = Buffer.from(b64, "base64").toString("utf8");
  } catch {
    return false;
  }
  const expected = `Paycom:${secretKey}`;
  const a = Buffer.from(decoded, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  let payload: {
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  };

  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return rpcError(null, -32700, {
      uz: "JSON formati noto'g'ri",
      ru: "Ошибка парсинга JSON",
      en: "Parse error",
    });
  }

  const rpcId = payload?.id ?? null;
  const cfg = getPaymeConfig();

  if (!cfg.enabled || !verifyPaymeBasicAuth(req.headers.get("authorization"), cfg.secretKey)) {
    return rpcError(rpcId, -32504, {
      uz: "Avtorizatsiya xatosi",
      ru: "Недостаточно привилегий для выполнения метода",
      en: "Insufficient privileges",
    });
  }

  const method = payload.method ?? "";
  const params = payload.params ?? {};

  // 1. CheckPerformTransaction
  if (method === "CheckPerformTransaction") {
    const account = (params.account as Record<string, unknown> | undefined) ?? {};
    const orderId = String(account.order_id ?? "").trim();
    const amountTiyin = Number(params.amount ?? 0);

    if (!orderId) {
      return rpcError(
        rpcId,
        -31050,
        {
          uz: "Buyurtma raqami ko'rsatilmagan",
          ru: "Не указан номер заказа",
          en: "Order ID is missing",
        },
        "order_id",
      );
    }

    const order = await getPaymentOrderById(orderId);
    if (!order) {
      return rpcError(
        rpcId,
        -31050,
        {
          uz: "Buyurtma topilmadi",
          ru: "Заказ не найден",
          en: "Order not found",
        },
        "order_id",
      );
    }

    if (order.status !== "PENDING" && order.status !== "PENDING_APPROVAL") {
      return rpcError(
        rpcId,
        -31051,
        {
          uz: "Buyurtma allaqachon yakunlangan yoki bekor qilingan",
          ru: "Неверный статус заказа",
          en: "Invalid order state",
        },
        "order_id",
      );
    }

    const expectedTiyin = order.amountUzs * 100;
    if (amountTiyin !== expectedTiyin) {
      return rpcError(rpcId, -31001, {
        uz: "To'lov summasi noto'g'ri",
        ru: "Неверная сумма",
        en: "Incorrect amount",
      });
    }

    return rpcResult(rpcId, {
      allow: true,
      additional: {
        order_id: order.id,
        plan: order.billingCycle,
      },
    });
  }

  // 2. CreateTransaction
  if (method === "CreateTransaction") {
    const paymeTxId = String(params.id ?? "").trim();
    const paymeTime = Number(params.time ?? Date.now());
    const amountTiyin = Number(params.amount ?? 0);
    const account = (params.account as Record<string, unknown> | undefined) ?? {};
    const orderId = String(account.order_id ?? "").trim();

    const existingByTx = await getPaymentOrderByProviderTx("payme", paymeTxId);
    if (existingByTx) {
      if (existingByTx.paymeState !== 1) {
        return rpcError(rpcId, -31008, {
          uz: "Operatsiyani bajarib bo'lmaydi",
          ru: "Невозможно выполнить операцию",
          en: "Unable to perform operation",
        });
      }

      const createdAtMs = existingByTx.paymeCreateTime ?? paymeTime;
      if (Date.now() - createdAtMs > PAYME_TIMEOUT_MS) {
        await cancelOrRefundOrder({
          orderId: existingByTx.id,
          reason: 4,
          revokeProIfPaid: false,
        });
        return rpcError(rpcId, -31008, {
          uz: "Tranzaksiya vaqti tugagan",
          ru: "Тайм-аут транзакции",
          en: "Transaction timed out",
        });
      }

      return rpcResult(rpcId, {
        create_time: createdAtMs,
        transaction: existingByTx.id,
        state: 1,
      });
    }

    const order = await getPaymentOrderById(orderId);
    if (!order) {
      return rpcError(
        rpcId,
        -31050,
        {
          uz: "Buyurtma topilmadi",
          ru: "Заказ не найден",
          en: "Order not found",
        },
        "order_id",
      );
    }

    // Reject if order is already locked by another Payme transaction or already completed
    if (
      (order.providerTxId && order.providerTxId !== paymeTxId) ||
      (order.status !== "PENDING" && order.status !== "PENDING_APPROVAL")
    ) {
      return rpcError(
        rpcId,
        -31051,
        {
          uz: "Buyurtma boshqa tranzaksiya tomonidan band qilingan",
          ru: "Заказ уже обрабатывается другой транзакцией",
          en: "Order is occupied by another transaction",
        },
        "order_id",
      );
    }

    if (amountTiyin !== order.amountUzs * 100) {
      return rpcError(rpcId, -31001, {
        uz: "To'lov summasi noto'g'ri",
        ru: "Неверная сумма",
        en: "Incorrect amount",
      });
    }

    await updatePaymentOrderFields(order.id, {
      providerTxId: paymeTxId,
      paymeState: 1,
      paymeCreateTime: paymeTime,
    });

    return rpcResult(rpcId, {
      create_time: paymeTime,
      transaction: order.id,
      state: 1,
    });
  }

  // 3. PerformTransaction
  if (method === "PerformTransaction") {
    const paymeTxId = String(params.id ?? "").trim();
    const order = await getPaymentOrderByProviderTx("payme", paymeTxId);
    if (!order) {
      return rpcError(rpcId, -31003, {
        uz: "Tranzaksiya topilmadi",
        ru: "Транзакция не найдена",
        en: "Transaction not found",
      });
    }

    if (order.paymeState === 1) {
      const createdAtMs = order.paymeCreateTime ?? Date.now();
      if (Date.now() - createdAtMs > PAYME_TIMEOUT_MS) {
        await cancelOrRefundOrder({
          orderId: order.id,
          reason: 4,
          revokeProIfPaid: false,
        });
        return rpcError(rpcId, -31008, {
          uz: "Tranzaksiya vaqti tugagan",
          ru: "Тайм-аут транзакции",
          en: "Transaction timed out",
        });
      }

      const performTime = Date.now();
      await markOrderPaidAndActivatePro({
        orderId: order.id,
        providerTxId: paymeTxId,
        paymePerformTime: performTime,
      });

      return rpcResult(rpcId, {
        transaction: order.id,
        perform_time: performTime,
        state: 2,
      });
    }

    if (order.paymeState === 2) {
      return rpcResult(rpcId, {
        transaction: order.id,
        perform_time: order.paymePerformTime ?? Date.now(),
        state: 2,
      });
    }

    return rpcError(rpcId, -31008, {
      uz: "Tranzaksiyani tasdiqlab bo'lmaydi",
      ru: "Невозможно выполнить операцию",
      en: "Unable to perform transaction",
    });
  }

  // 4. CancelTransaction
  if (method === "CancelTransaction") {
    const paymeTxId = String(params.id ?? "").trim();
    const reason = Number(params.reason ?? 1);
    const order = await getPaymentOrderByProviderTx("payme", paymeTxId);

    if (!order) {
      return rpcError(rpcId, -31003, {
        uz: "Tranzaksiya topilmadi",
        ru: "Транзакция не найдена",
        en: "Transaction not found",
      });
    }

    if (order.paymeState === -1 || order.paymeState === -2) {
      return rpcResult(rpcId, {
        transaction: order.id,
        cancel_time: order.paymeCancelTime ?? Date.now(),
        state: order.paymeState,
      });
    }

    const updated = await cancelOrRefundOrder({
      orderId: order.id,
      reason,
      revokeProIfPaid: true,
    });

    return rpcResult(rpcId, {
      transaction: order.id,
      cancel_time: updated?.paymeCancelTime ?? Date.now(),
      state: updated?.paymeState ?? -1,
    });
  }

  // 5. CheckTransaction
  if (method === "CheckTransaction") {
    const paymeTxId = String(params.id ?? "").trim();
    const order = await getPaymentOrderByProviderTx("payme", paymeTxId);
    if (!order) {
      return rpcError(rpcId, -31003, {
        uz: "Tranzaksiya topilmadi",
        ru: "Транзакция не найдена",
        en: "Transaction not found",
      });
    }

    return rpcResult(rpcId, {
      create_time: order.paymeCreateTime ?? 0,
      perform_time: order.paymePerformTime ?? 0,
      cancel_time: order.paymeCancelTime ?? 0,
      transaction: order.id,
      state: order.paymeState ?? 1,
      reason: order.paymeReason ?? null,
    });
  }

  // 6. GetStatement
  if (method === "GetStatement") {
    const fromMs = Number(params.from ?? 0);
    const toMs = Number(params.to ?? Date.now());
    const list = await listPaymeStatementOrders(fromMs, toMs);

    return rpcResult(rpcId, {
      transactions: list.map((o) => ({
        id: o.providerTxId ?? o.id,
        time: o.paymeCreateTime ?? new Date(o.createdAt).getTime(),
        amount: o.amountUzs * 100,
        account: { order_id: o.id },
        create_time: o.paymeCreateTime ?? 0,
        perform_time: o.paymePerformTime ?? 0,
        cancel_time: o.paymeCancelTime ?? 0,
        transaction: o.id,
        state: o.paymeState ?? 1,
        reason: o.paymeReason ?? null,
      })),
    });
  }

  return rpcError(rpcId, -32601, {
    uz: "Metod topilmadi",
    ru: "Метод не найден",
    en: "Method not found",
  });
}
