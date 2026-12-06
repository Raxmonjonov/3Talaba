import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import {
  assertLocalFileStoreAllowed,
  getLocalDataDir,
  isLocalFileStoreAllowed,
  isPostgresConfigured,
} from "@/lib/env";
import { activateUserProSubscription, setUserPlanAndRoleByAdmin } from "@/lib/auth/session";
import {
  getOrderAmountUzs,
  normalizeBillingCycle,
  type BillingCycle,
  type PaidPlanTier,
  type PaymentProvider,
} from "@/lib/billing/plans";
import { sendAdminOrderAlertEmail } from "@/lib/email/mailer";
import { notifyPaymentEventTelegram } from "@/lib/notifications/telegram";

export type OrderStatus =
  | "PENDING"
  | "PENDING_APPROVAL"
  | "PAID"
  | "CANCELLED"
  | "REFUNDED";

export interface PaymentOrderRecord {
  id: string;
  numericId: number;
  userId: string;
  userEmail: string;
  userName: string;
  plan: PaidPlanTier;
  billingCycle: BillingCycle;
  amountUzs: number;
  provider: PaymentProvider;
  status: OrderStatus;
  providerTxId: string | null;
  paymeState: number | null;
  paymeCreateTime: number | null;
  paymePerformTime: number | null;
  paymeCancelTime: number | null;
  paymeReason: number | null;
  customerPhone: string | null;
  paymentNumber: string | null;
  receiptNote: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

let billingTablesEnsured = false;

export async function ensureBillingTables(): Promise<void> {
  if (billingTablesEnsured || !isPostgresConfigured()) return;
  try {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PaymentOrder" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "numericId" SERIAL UNIQUE,
        "userId" TEXT NOT NULL,
        "userEmail" TEXT NOT NULL,
        "userName" TEXT NOT NULL,
        "plan" TEXT NOT NULL DEFAULT 'PRO',
        "billingCycle" TEXT NOT NULL DEFAULT 'monthly',
        "amountUzs" INTEGER NOT NULL,
        "provider" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'PENDING',
        "providerTxId" TEXT,
        "paymeState" INTEGER,
        "paymeCreateTime" BIGINT,
        "paymePerformTime" BIGINT,
        "paymeCancelTime" BIGINT,
        "paymeReason" INTEGER,
        "customerPhone" TEXT,
        "paymentNumber" TEXT,
        "receiptNote" TEXT,
        "paidAt" TIMESTAMP(3),
        "cancelledAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await db.$executeRawUnsafe(
      `ALTER TABLE "PaymentOrder" ADD COLUMN IF NOT EXISTS "paymentNumber" TEXT;`,
    );
    billingTablesEnsured = true;
  } catch {
    // fallback handles gracefully
  }
}

interface RawDbOrderRow {
  id: string;
  numericId: number;
  userId: string;
  userEmail: string;
  userName: string;
  plan: string;
  billingCycle: string;
  amountUzs: number;
  provider: string;
  status: string;
  providerTxId: string | null;
  paymeState: number | null;
  paymeCreateTime: bigint | number | null;
  paymePerformTime: bigint | number | null;
  paymeCancelTime: bigint | number | null;
  paymeReason: number | null;
  customerPhone: string | null;
  paymentNumber?: string | null;
  receiptNote: string | null;
  paidAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function mapRawOrder(r: RawDbOrderRow): PaymentOrderRecord {
  return {
    id: r.id,
    numericId: Number(r.numericId),
    userId: r.userId,
    userEmail: r.userEmail,
    userName: r.userName,
    plan: r.plan === "MAX" ? "MAX" : "PRO",
    billingCycle: r.billingCycle === "yearly" ? "yearly" : "monthly",
    amountUzs: Number(r.amountUzs),
    provider: r.provider as PaymentProvider,
    status: r.status as OrderStatus,
    providerTxId: r.providerTxId ?? null,
    paymeState: r.paymeState !== null ? Number(r.paymeState) : null,
    paymeCreateTime: r.paymeCreateTime !== null ? Number(r.paymeCreateTime) : null,
    paymePerformTime: r.paymePerformTime !== null ? Number(r.paymePerformTime) : null,
    paymeCancelTime: r.paymeCancelTime !== null ? Number(r.paymeCancelTime) : null,
    paymeReason: r.paymeReason !== null ? Number(r.paymeReason) : null,
    customerPhone: r.customerPhone ?? null,
    paymentNumber: r.paymentNumber ?? null,
    receiptNote: r.receiptNote ?? null,
    paidAt: r.paidAt ? new Date(r.paidAt).toISOString() : null,
    cancelledAt: r.cancelledAt ? new Date(r.cancelledAt).toISOString() : null,
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
  };
}

async function readFallbackOrders(): Promise<PaymentOrderRecord[]> {
  // Productionda fayldan o'qilmaydi: ma'lumot faqat PostgreSQL'da
  if (!isLocalFileStoreAllowed()) return [];
  try {
    const raw = await readFile(path.join(getLocalDataDir(), "orders.json"), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeFallbackOrders(orders: PaymentOrderRecord[]): Promise<void> {
  assertLocalFileStoreAllowed("orders");
  const dir = getLocalDataDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "orders.json"), JSON.stringify(orders, null, 2), "utf8");
}

function generateOrderId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `FLX-${stamp}-${suffix}`;
}

export async function createPaymentOrder(params: {
  userId: string;
  userEmail: string;
  userName: string;
  plan?: PaidPlanTier;
  billingCycle: BillingCycle;
  provider: PaymentProvider;
  status?: OrderStatus;
  customerPhone?: string;
  paymentNumber?: string;
  receiptNote?: string;
}): Promise<PaymentOrderRecord> {
  const id = generateOrderId();
  const targetPlan: PaidPlanTier = params.plan === "MAX" ? "MAX" : "PRO";
  const billingCycle = normalizeBillingCycle(targetPlan, params.billingCycle);
  const amountUzs = getOrderAmountUzs(billingCycle, targetPlan);
  const status: OrderStatus = params.status ?? "PENDING";
  const now = new Date();

  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        INSERT INTO "PaymentOrder" (
          "id", "userId", "userEmail", "userName", "plan", "billingCycle",
          "amountUzs", "provider", "status", "customerPhone", "paymentNumber", "receiptNote",
          "createdAt", "updatedAt"
        ) VALUES (
          ${id}, ${params.userId}, ${params.userEmail}, ${params.userName},
          ${targetPlan}, ${billingCycle}, ${amountUzs}, ${params.provider},
          ${status}, ${params.customerPhone ?? null}, ${params.paymentNumber ?? null}, ${params.receiptNote ?? null},
          CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
        RETURNING *
      `;
      if (rows[0]) {
        const created = mapRawOrder(rows[0]);
        if (status === "PENDING_APPROVAL") {
          void notifyPaymentEventTelegram({
            event: "PENDING_APPROVAL",
            orderId: created.id,
            userName: created.userName,
            userEmail: created.userEmail,
            customerPhone: created.customerPhone,
            amountUzs: created.amountUzs,
            billingCycle: created.billingCycle,
            provider: created.provider,
            receiptNote: created.receiptNote,
          });
          void sendAdminOrderAlertEmail({
            orderId: created.id,
            userName: created.userName,
            userEmail: created.userEmail,
            customerPhone: created.customerPhone,
            amountUzs: created.amountUzs,
            billingCycle: created.billingCycle,
            provider: created.provider,
            status: created.status,
            receiptNote: created.receiptNote,
          });
        }
        return created;
      }
    } catch {
      // fallback below
    }
  }

  const orders = await readFallbackOrders();
  const maxNumeric = orders.reduce((acc, o) => Math.max(acc, o.numericId || 1000), 1000);
  const created: PaymentOrderRecord = {
    id,
    numericId: maxNumeric + 1,
    userId: params.userId,
    userEmail: params.userEmail,
    userName: params.userName,
    plan: targetPlan,
    billingCycle,
    amountUzs,
    provider: params.provider,
    status,
    providerTxId: null,
    paymeState: null,
    paymeCreateTime: null,
    paymePerformTime: null,
    paymeCancelTime: null,
    paymeReason: null,
    customerPhone: params.customerPhone ?? null,
    paymentNumber: params.paymentNumber ?? null,
    receiptNote: params.receiptNote ?? null,
    paidAt: null,
    cancelledAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  orders.unshift(created);
  try {
    await writeFallbackOrders(orders);
  } catch {
    // ignore
  }

  if (status === "PENDING_APPROVAL") {
    void notifyPaymentEventTelegram({
      event: "PENDING_APPROVAL",
      orderId: created.id,
      userName: created.userName,
      userEmail: created.userEmail,
      customerPhone: created.customerPhone,
      amountUzs: created.amountUzs,
      billingCycle: created.billingCycle,
      provider: created.provider,
      receiptNote: created.receiptNote,
    });
    void sendAdminOrderAlertEmail({
      orderId: created.id,
      userName: created.userName,
      userEmail: created.userEmail,
      customerPhone: created.customerPhone,
      amountUzs: created.amountUzs,
      billingCycle: created.billingCycle,
      provider: created.provider,
      status: created.status,
      receiptNote: created.receiptNote,
    });
  }

  return created;
}

export async function getPaymentOrderById(
  orderId: string,
): Promise<PaymentOrderRecord | null> {
  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        SELECT * FROM "PaymentOrder" WHERE "id" = ${orderId} LIMIT 1
      `;
      if (rows[0]) return mapRawOrder(rows[0]);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return orders.find((o) => o.id === orderId) ?? null;
}

export async function getPaymentOrderByProviderTx(
  provider: PaymentProvider,
  providerTxId: string,
): Promise<PaymentOrderRecord | null> {
  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        SELECT * FROM "PaymentOrder"
        WHERE "provider" = ${provider} AND "providerTxId" = ${providerTxId}
        LIMIT 1
      `;
      if (rows[0]) return mapRawOrder(rows[0]);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return (
    orders.find((o) => o.provider === provider && o.providerTxId === providerTxId) ?? null
  );
}

export async function updatePaymentOrderFields(
  orderId: string,
  patch: Partial<
    Pick<
      PaymentOrderRecord,
      | "status"
      | "providerTxId"
      | "paymeState"
      | "paymeCreateTime"
      | "paymePerformTime"
      | "paymeCancelTime"
      | "paymeReason"
      | "paidAt"
      | "cancelledAt"
      | "receiptNote"
    >
  >,
): Promise<PaymentOrderRecord | null> {
  const current = await getPaymentOrderById(orderId);
  if (!current) return null;

  const merged: PaymentOrderRecord = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        UPDATE "PaymentOrder"
        SET "status" = ${merged.status},
            "providerTxId" = ${merged.providerTxId},
            "paymeState" = ${merged.paymeState},
            "paymeCreateTime" = ${merged.paymeCreateTime},
            "paymePerformTime" = ${merged.paymePerformTime},
            "paymeCancelTime" = ${merged.paymeCancelTime},
            "paymeReason" = ${merged.paymeReason},
            "receiptNote" = ${merged.receiptNote},
            "paidAt" = ${merged.paidAt ? new Date(merged.paidAt) : null},
            "cancelledAt" = ${merged.cancelledAt ? new Date(merged.cancelledAt) : null},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${orderId}
        RETURNING *
      `;
      if (rows[0]) return mapRawOrder(rows[0]);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  const next = orders.map((o) => (o.id === orderId ? merged : o));
  try {
    await writeFallbackOrders(next);
  } catch {
    // ignore
  }
  return merged;
}

export async function markOrderPaidAndActivatePro(params: {
  orderId: string;
  providerTxId?: string;
  paymePerformTime?: number;
}): Promise<PaymentOrderRecord | null> {
  const existing = await getPaymentOrderById(params.orderId);
  if (!existing) return null;

  if (existing.status === "PAID") {
    return existing;
  }

  const nowMs = params.paymePerformTime ?? Date.now();
  const updated = await updatePaymentOrderFields(params.orderId, {
    status: "PAID",
    providerTxId: params.providerTxId ?? existing.providerTxId,
    paymeState: existing.provider === "payme" ? 2 : existing.paymeState,
    paymePerformTime:
      existing.provider === "payme" ? nowMs : existing.paymePerformTime,
    paidAt: new Date(nowMs).toISOString(),
  });

  if (updated) {
    await activateUserProSubscription({
      userId: updated.userId,
      billingCycle: updated.billingCycle,
      plan: updated.plan,
    });

    void notifyPaymentEventTelegram({
      event: "PAID",
      orderId: updated.id,
      userName: updated.userName,
      userEmail: updated.userEmail,
      customerPhone: updated.customerPhone,
      amountUzs: updated.amountUzs,
      billingCycle: updated.billingCycle,
      provider: updated.provider,
      receiptNote: updated.receiptNote,
    });
  }

  return updated;
}

export async function cancelOrRefundOrder(params: {
  orderId: string;
  reason?: number;
  revokeProIfPaid?: boolean;
}): Promise<PaymentOrderRecord | null> {
  const existing = await getPaymentOrderById(params.orderId);
  if (!existing) return null;

  const wasPaid = existing.status === "PAID" || existing.paymeState === 2;
  const nextStatus: OrderStatus = wasPaid ? "REFUNDED" : "CANCELLED";
  const nextPaymeState =
    existing.provider === "payme" ? (wasPaid ? -2 : -1) : existing.paymeState;
  const cancelMs = Date.now();

  const updated = await updatePaymentOrderFields(params.orderId, {
    status: nextStatus,
    paymeState: nextPaymeState,
    paymeCancelTime: existing.provider === "payme" ? cancelMs : existing.paymeCancelTime,
    paymeReason: params.reason ?? existing.paymeReason,
    cancelledAt: new Date(cancelMs).toISOString(),
  });

  if (wasPaid && params.revokeProIfPaid !== false) {
    await setUserPlanAndRoleByAdmin({
      userId: existing.userId,
      plan: "FREE",
    });
  }

  return updated;
}

export async function listPaymeStatementOrders(
  fromMs: number,
  toMs: number,
): Promise<PaymentOrderRecord[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        SELECT * FROM "PaymentOrder"
        WHERE "provider" = 'payme'
          AND "paymeCreateTime" IS NOT NULL
          AND "paymeCreateTime" >= ${fromMs}
          AND "paymeCreateTime" <= ${toMs}
        ORDER BY "paymeCreateTime" ASC
      `;
      return rows.map(mapRawOrder);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return orders
    .filter(
      (o) =>
        o.provider === "payme" &&
        o.paymeCreateTime !== null &&
        o.paymeCreateTime >= fromMs &&
        o.paymeCreateTime <= toMs,
    )
    .sort((a, b) => (a.paymeCreateTime ?? 0) - (b.paymeCreateTime ?? 0));
}

export async function listAllPaymentOrdersForAdmin(
  limit = 200,
): Promise<PaymentOrderRecord[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        SELECT * FROM "PaymentOrder"
        ORDER BY "createdAt" DESC
        LIMIT ${limit}
      `;
      return rows.map(mapRawOrder);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return orders
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}

export async function listUserPaymentOrders(
  userId: string,
): Promise<PaymentOrderRecord[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<RawDbOrderRow[]>`
        SELECT * FROM "PaymentOrder"
        WHERE "userId" = ${userId}
        ORDER BY "createdAt" DESC
        LIMIT 20
      `;
      return rows.map(mapRawOrder);
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return orders.filter((o) => o.userId === userId).slice(0, 20);
}

export async function hasUsedReceiptMarker(marker: string): Promise<boolean> {
  const clean = marker.trim();
  if (!clean) return false;
  // Markerlar providerTxId ichida "|" bilan ajratilib saqlanadi (masalan "PAYNUM:123|SHA:abc").
  // Faqat to'liq segment mosligini tekshiramiz: "PAYNUM:123" endi "PAYNUM:1234" ga mos kelmaydi.
  // PENDING_APPROVAL buyurtmalar ham hisobga olinadi — aks holda bitta chekni admin tasdiqlashini
  // kutayotgan paytda qayta yuborish mumkin bo'lardi.
  const pattern = `%|${clean}|%`;

  if (isPostgresConfigured()) {
    try {
      await ensureBillingTables();
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PaymentOrder"
        WHERE "status" IN ('PAID', 'PENDING_APPROVAL')
          AND ('|' || "providerTxId" || '|') LIKE ${pattern}
        LIMIT 1
      `;
      if (rows.length > 0) return true;
    } catch {
      // fallback
    }
  }

  const orders = await readFallbackOrders();
  return orders.some(
    (o) =>
      (o.status === "PAID" || o.status === "PENDING_APPROVAL") &&
      Boolean(o.providerTxId?.split("|").includes(clean)),
  );
}
