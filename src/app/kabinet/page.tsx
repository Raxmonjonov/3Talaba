import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import {
  dispatchDueLessonStartEmails,
  evaluateEnrollmentStatus,
  getSingleUserEnrollment,
} from "@/lib/applications/store";
import { StudentCabinetView } from "@/components/cabinet/StudentCabinetView";
import { listUserPaymentOrders } from "@/lib/billing/orders";

export const dynamic = "force-dynamic";

export default async function KabinetPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  await dispatchDueLessonStartEmails();
  const enrollment = await getSingleUserEnrollment(user.id);
  const status = enrollment
    ? evaluateEnrollmentStatus(enrollment, user.plan ?? "FREE")
    : null;

  const orders = await listUserPaymentOrders(user.id);
  const pendingOrder = orders.find((o) => o.status === "PENDING_APPROVAL");

  return (
    <StudentCabinetView
      user={user}
      status={status}
      pendingPaymentPlan={pendingOrder ? pendingOrder.plan : null}
    />
  );
}
