import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getPaymentOrderById, listUserPaymentOrders } from "@/lib/billing/orders";
import type { BillingCycle, PaidPlanTier } from "@/lib/billing/plans";
import { CheckoutView } from "@/components/billing/CheckoutView";
import { getSupportEmail } from "@/lib/env";

export const dynamic = "force-dynamic";

interface TolovPageProps {
  searchParams: Promise<{
    plan?: string;
    cycle?: string;
    order?: string;
  }>;
}

export default async function TolovPage({ searchParams }: TolovPageProps) {
  const params = await searchParams;
  const initialPlan: PaidPlanTier =
    params.plan?.toUpperCase() === "MAX" ? "MAX" : "PRO";
  // MAX faqat yillik tarifda mavjud
  const initialCycle: BillingCycle =
    initialPlan === "MAX" || params.cycle === "yearly" ? "yearly" : "monthly";

  const user = await getCurrentUser();
  if (!user) {
    const qs = new URLSearchParams();
    if (initialPlan === "MAX") qs.set("plan", "MAX");
    if (initialCycle === "yearly") qs.set("cycle", "yearly");
    const target = `/tolov${qs.toString() ? `?${qs.toString()}` : ""}`;
    redirect(`/register?next=${encodeURIComponent(target)}`);
  }

  const orders = await listUserPaymentOrders(user.id);
  const candidateOrder = params.order ? await getPaymentOrderById(params.order) : null;
  const returnOrder =
    candidateOrder && candidateOrder.userId === user.id ? candidateOrder : null;

  return (
    <CheckoutView
      user={user}
      initialPlan={initialPlan}
      initialCycle={initialCycle}
      initialOrders={orders}
      returnOrder={returnOrder}
      supportEmail={getSupportEmail()}
    />
  );
}
