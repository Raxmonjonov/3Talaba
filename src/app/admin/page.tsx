import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getCurrentUser, listAllUsersForAdmin } from "@/lib/auth/session";
import { listAllEnrollmentsForAdmin } from "@/lib/applications/store";
import { listAllPaymentOrdersForAdmin } from "@/lib/billing/orders";
import { AdminDashboardView } from "@/components/admin/AdminDashboardView";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/admin");
  }

  if (user.role !== "ADMIN") {
    return (
      <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
        <DynamicAmbientBackground isAuthenticated={true} />
        <CampusNavbar user={user} />

        <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-12">
          <section className="glass-panel max-w-lg space-y-4 rounded-[1.75rem] p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-black text-white sm:text-2xl">
              Administrator ruxsati talab qilinadi
            </h1>
            <p className="text-sm leading-relaxed text-zinc-300">
              Sizning joriy emailingiz (<strong className="text-white">{user.email}</strong>)
              administratorlar ro&apos;yxatiga kiritilmagan. Loyiha egasi sifatida kirish uchun{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#c6f432]">.env</code>{" "}
              fayliga{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#c6f432]">
                ADMIN_EMAILS=&quot;{user.email}&quot;
              </code>{" "}
              qatorini qo&apos;shing.
            </p>
            <div className="pt-2">
              <Link
                href="/kabinet"
                className="btn-neon inline-flex items-center justify-center rounded-2xl px-6 py-3 text-xs font-extrabold sm:text-sm"
              >
                Kabinetga qaytish
              </Link>
            </div>
          </section>
        </main>

        <CampusFooter />
      </div>
    );
  }

  const [orders, enrollments, users] = await Promise.all([
    listAllPaymentOrdersForAdmin(200),
    listAllEnrollmentsForAdmin(),
    listAllUsersForAdmin(),
  ]);

  return (
    <AdminDashboardView
      currentUser={user}
      initialOrders={orders}
      initialEnrollments={enrollments}
      initialUsers={users}
    />
  );
}
