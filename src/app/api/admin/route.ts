import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/auth/admin";
import {
  getUserProfileById,
  listAllUsersForAdmin,
  setUserPlanAndRoleByAdmin,
} from "@/lib/auth/session";
import { sendOrderDecisionEmail } from "@/lib/email/mailer";
import { listAllEnrollmentsForAdmin } from "@/lib/applications/store";
import {
  cancelOrRefundOrder,
  getPaymentOrderById,
  listAllPaymentOrdersForAdmin,
  markOrderPaidAndActivatePro,
} from "@/lib/billing/orders";

export const dynamic = "force-dynamic";

const adminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("approve_order"),
    orderId: z.string().min(3),
  }),
  z.object({
    action: z.literal("cancel_order"),
    orderId: z.string().min(3),
  }),
  z.object({
    action: z.literal("set_user_plan"),
    userId: z.string().min(2),
    plan: z.enum(["FREE", "PRO", "MAX"]),
    durationDays: z.number().int().min(1).max(730).optional().default(30),
  }),
  z.object({
    action: z.literal("set_user_role"),
    userId: z.string().min(2),
    role: z.enum(["STUDENT", "ADMIN"]),
  }),
]);

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const [orders, enrollments, users] = await Promise.all([
    listAllPaymentOrdersForAdmin(200),
    listAllEnrollmentsForAdmin(),
    listAllUsersForAdmin(),
  ]);

  const paidRevenueUzs = orders
    .filter((o) => o.status === "PAID")
    .reduce((sum, o) => sum + o.amountUzs, 0);

  const pendingApprovalOrders = orders.filter(
    (o) => o.status === "PENDING_APPROVAL" || o.status === "PENDING",
  ).length;

  const proUsers = users.filter((u) => u.plan === "PRO" || u.plan === "MAX").length;

  return NextResponse.json({
    ok: true,
    summary: {
      totalUsers: users.length,
      proUsers,
      totalLeads: enrollments.length,
      paidRevenueUzs,
      pendingApprovalOrders,
    },
    orders,
    enrollments,
    users,
  });
}

export async function PATCH(req: Request) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Noto'g'ri JSON format" }, { status: 400 });
  }

  const parsed = adminActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parametrlar xato" },
      { status: 400 },
    );
  }

  const data = parsed.data;

  if (data.action === "approve_order") {
    // Mavjud providerTxId ni saqlab qolamiz: QR buyurtmalarda unda chekni qayta ishlatishdan
    // himoya qiluvchi markerlar (PAYNUM/SHA), Payme/Click'da esa provayder tranzaksiya ID si turadi.
    const current = await getPaymentOrderById(data.orderId);
    const order = await markOrderPaidAndActivatePro({
      orderId: data.orderId,
      providerTxId: current?.providerTxId ?? `ADMIN-${Date.now()}`,
    });
    if (!order) {
      return NextResponse.json({ error: "Buyurtma topilmadi" }, { status: 404 });
    }
    // Foydalanuvchi chek yuborib kutib turibdi: tasdiqlanganini darhol xabar qilamiz
    if (current && current.status !== "PAID" && order.status === "PAID") {
      const profile = await getUserProfileById(order.userId);
      await sendOrderDecisionEmail({
        toEmail: order.userEmail,
        studentName: order.userName,
        plan: profile?.plan ?? order.plan,
        approved: true,
        expiresAt: profile?.proExpiresAt,
      }).catch(() => {});
    }
    return NextResponse.json({ ok: true, order });
  }

  if (data.action === "cancel_order") {
    const before = await getPaymentOrderById(data.orderId);
    const order = await cancelOrRefundOrder({
      orderId: data.orderId,
      reason: 5,
      revokeProIfPaid: true,
    });
    if (!order) {
      return NextResponse.json({ error: "Buyurtma topilmadi" }, { status: 404 });
    }
    // Tekshiruvdagi chek rad etildi: foydalanuvchi nima qilishini bilishi kerak
    if (before?.status === "PENDING_APPROVAL" && order.status === "CANCELLED") {
      await sendOrderDecisionEmail({
        toEmail: order.userEmail,
        studentName: order.userName,
        plan: order.plan,
        approved: false,
      }).catch(() => {});
    }
    return NextResponse.json({ ok: true, order });
  }

  if (data.action === "set_user_plan") {
    const updatedUser = await setUserPlanAndRoleByAdmin({
      userId: data.userId,
      plan: data.plan,
      durationDays: data.durationDays,
    });
    return NextResponse.json({ ok: true, user: updatedUser });
  }

  if (data.action === "set_user_role") {
    if (data.userId === auth.user.id && data.role !== "ADMIN") {
      return NextResponse.json(
        { error: "O'zingizning admin huquqingizni o'chira olmaysiz" },
        { status: 400 },
      );
    }
    const updatedUser = await setUserPlanAndRoleByAdmin({
      userId: data.userId,
      role: data.role,
    });
    return NextResponse.json({ ok: true, user: updatedUser });
  }

  return NextResponse.json({ error: "Noma'lum amal" }, { status: 400 });
}
