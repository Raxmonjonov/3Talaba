"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Crown,
  Eye,
  GraduationCap,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type { FullUserProfile, SessionUser } from "@/lib/auth/session";
import type { StoredApplicationRecord } from "@/lib/applications/store";
import type { PaymentOrderRecord } from "@/lib/billing/orders";
import { formatProviderLabel, formatUzs } from "@/lib/billing/plans";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

interface AdminDashboardViewProps {
  currentUser: SessionUser;
  initialOrders: PaymentOrderRecord[];
  initialEnrollments: StoredApplicationRecord[];
  initialUsers: FullUserProfile[];
}

type AdminTab = "orders" | "leads" | "users";

export function AdminDashboardView({
  currentUser,
  initialOrders,
  initialEnrollments,
  initialUsers,
}: AdminDashboardViewProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("orders");
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<PaymentOrderRecord[]>(initialOrders);
  const [enrollments, setEnrollments] =
    useState<StoredApplicationRecord[]>(initialEnrollments);
  const [users, setUsers] = useState<FullUserProfile[]>(initialUsers);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [previewReceiptImg, setPreviewReceiptImg] = useState<string | null>(null);

  const splitReceiptNote = (raw: string | null) => {
    if (!raw) return { note: null as string | null, imageUrl: null as string | null };
    const idx = raw.indexOf("||IMG:");
    if (idx === -1) return { note: raw, imageUrl: null };
    const note = raw.slice(0, idx).trim() || null;
    const imageUrl = raw.slice(idx + 6).trim() || null;
    return { note, imageUrl };
  };

  const reloadSnapshot = async () => {
    setBusyKey("refresh");
    try {
      const res = await fetch("/api/admin");
      if (res.ok) {
        const json = (await res.json()) as {
          orders: PaymentOrderRecord[];
          enrollments: StoredApplicationRecord[];
          users: FullUserProfile[];
        };
        setOrders(json.orders);
        setEnrollments(json.enrollments);
        setUsers(json.users);
        router.refresh();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const runAction = async (key: string, payload: Record<string, unknown>) => {
    setBusyKey(key);
    try {
      const res = await fetch("/api/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await reloadSnapshot();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const paidRevenueUzs = orders
    .filter((o) => o.status === "PAID")
    .reduce((sum, o) => sum + o.amountUzs, 0);

  const pendingOrdersCount = orders.filter(
    (o) => o.status === "PENDING_APPROVAL" || o.status === "PENDING",
  ).length;

  const proUsersCount = users.filter((u) => u.plan === "PRO" || u.plan === "MAX").length;

  const q = query.trim().toLowerCase();

  const filteredOrders = orders.filter(
    (o) =>
      !q ||
      o.id.toLowerCase().includes(q) ||
      o.userEmail.toLowerCase().includes(q) ||
      o.userName.toLowerCase().includes(q) ||
      (o.customerPhone ?? "").toLowerCase().includes(q),
  );

  const filteredLeads = enrollments.filter(
    (e) =>
      !q ||
      e.fullName.toLowerCase().includes(q) ||
      e.phone.toLowerCase().includes(q) ||
      (e.userEmail ?? "").toLowerCase().includes(q) ||
      e.universityName.toLowerCase().includes(q),
  );

  const filteredUsers = users.filter(
    (u) =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q),
  );

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
      <DynamicAmbientBackground isAuthenticated={true} />
      <CampusNavbar user={currentUser} />

      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#c6f432]">
              <ShieldAlert className="h-3.5 w-3.5" />
              FLUX SOTUV VA BOSHQARUV MARKAZI (ADMIN CRM)
            </span>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              To&apos;lovlar, Arizalar va Obunalar
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void reloadSnapshot()}
            disabled={busyKey === "refresh"}
            className="glass-pill inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold text-white hover:text-[#c6f432]"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#c6f432] ${busyKey === "refresh" ? "animate-spin" : ""}`}
            />
            <span>Yangilash</span>
          </button>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-card rounded-2xl p-5">
            <span className="text-xs font-semibold text-zinc-400">Tasdiqlangan tushum</span>
            <p className="mt-2 font-mono text-2xl font-black text-[#c6f432]">
              {formatUzs(paidRevenueUzs)}
            </p>
          </div>

          <div className="glass-card rounded-2xl p-5">
            <span className="text-xs font-semibold text-zinc-400">Faol PRO obunachilar</span>
            <p className="mt-2 font-mono text-2xl font-black text-white">
              {proUsersCount}{" "}
              <span className="text-xs font-normal text-zinc-400">/ {users.length} jami</span>
            </p>
          </div>

          <div className="glass-card rounded-2xl p-5">
            <span className="text-xs font-semibold text-zinc-400">O&apos;quvchi arizalari (Leads)</span>
            <p className="mt-2 font-mono text-2xl font-black text-white">{enrollments.length}</p>
          </div>

          <div className="glass-card rounded-2xl p-5">
            <span className="text-xs font-semibold text-zinc-400">Tasdiq kutayotgan to&apos;lovlar</span>
            <p className="mt-2 font-mono text-2xl font-black text-amber-300">
              {pendingOrdersCount}
            </p>
          </div>
        </div>

        {/* Tabs & Search */}
        <div className="glass-panel flex flex-col justify-between gap-4 rounded-2xl p-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                tab === "orders"
                  ? "bg-[#c6f432] text-[#0b0b0c]"
                  : "border border-white/12 bg-white/5 text-zinc-200 hover:text-white"
              }`}
            >
              <CreditCard className="h-4 w-4" />
              <span>To&apos;lovlar ({orders.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("leads")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                tab === "leads"
                  ? "bg-[#c6f432] text-[#0b0b0c]"
                  : "border border-white/12 bg-white/5 text-zinc-200 hover:text-white"
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              <span>Arizalar / CRM ({enrollments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setTab("users")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                tab === "users"
                  ? "bg-[#c6f432] text-[#0b0b0c]"
                  : "border border-white/12 bg-white/5 text-zinc-200 hover:text-white"
              }`}
            >
              <Users className="h-4 w-4" />
              <span>Foydalanuvchilar ({users.length})</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ism, telefon, email, ID..."
              className="glass-input w-full rounded-xl py-2 pl-10 pr-3 text-xs text-white placeholder:text-zinc-400"
            />
          </div>
        </div>

        {/* TAB 1: ORDERS */}
        {tab === "orders" && (
          <section className="glass-panel overflow-x-auto rounded-[1.5rem] p-5">
            {filteredOrders.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-400">
                Hozircha to&apos;lov buyurtmalari mavjud emas.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400">
                    <th className="pb-3 pr-4">Buyurtma</th>
                    <th className="pb-3 pr-4">Mijoz</th>
                    <th className="pb-3 pr-4">Telefon / Izoh</th>
                    <th className="pb-3 pr-4">Summa</th>
                    <th className="pb-3 pr-4">Shlyuz</th>
                    <th className="pb-3 pr-4">Holati</th>
                    <th className="pb-3 text-right">Boshqaruv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 text-zinc-200">
                  {filteredOrders.map((ord) => {
                    const isWorking = busyKey === `ord-${ord.id}`;
                    const parsedReceipt = splitReceiptNote(ord.receiptNote);
                    return (
                      <tr key={ord.id}>
                        <td className="py-3.5 pr-4 font-mono">
                          <div className="font-bold text-white">{ord.id}</div>
                          <div className="text-[10px] text-zinc-400">
                            {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="font-bold text-white">{ord.userName}</div>
                          <div className="text-[11px] text-zinc-400">{ord.userEmail}</div>
                        </td>
                        <td className="py-3.5 pr-4">
                          {ord.customerPhone ? (
                            <a
                              href={`tel:${ord.customerPhone}`}
                              className="inline-flex items-center gap-1 font-mono font-bold text-[#c6f432] hover:underline"
                            >
                              <Phone className="h-3 w-3" />
                              {ord.customerPhone}
                            </a>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                          {parsedReceipt.note && (
                            <div className="mt-0.5 text-[11px] text-zinc-400">
                              {parsedReceipt.note}
                            </div>
                          )}
                          {parsedReceipt.imageUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewReceiptImg(parsedReceipt.imageUrl)}
                              className="mt-1 inline-flex items-center gap-1 rounded-lg border border-[#c6f432]/45 bg-[#c6f432]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#c6f432] hover:bg-[#c6f432]/25"
                            >
                              <Eye className="h-3 w-3" />
                              <span>Chek rasmini ko&apos;rish</span>
                            </button>
                          )}
                        </td>
                        <td className="py-3.5 pr-4 font-mono">
                          <div className="font-bold text-white">
                            {ord.plan} · {formatUzs(ord.amountUzs)}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {ord.billingCycle === "yearly" ? "Yillik (365 kun)" : "Oylik (30 kun)"}
                            {ord.paymentNumber ? ` · #${ord.paymentNumber}` : ""}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 font-mono text-zinc-200">
                          {formatProviderLabel(ord.provider)}
                        </td>
                        <td className="py-3.5 pr-4">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                              ord.status === "PAID"
                                ? "bg-[#c6f432]/20 text-[#c6f432]"
                                : ord.status === "PENDING_APPROVAL" || ord.status === "PENDING"
                                  ? "bg-amber-400/20 text-amber-300"
                                  : "bg-red-500/20 text-red-300"
                            }`}
                          >
                            {ord.status === "PAID" ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : ord.status === "PENDING" || ord.status === "PENDING_APPROVAL" ? (
                              <Clock className="h-3 w-3" />
                            ) : (
                              <XCircle className="h-3 w-3" />
                            )}
                            {ord.status}
                          </span>
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            {ord.status !== "PAID" && (
                              <button
                                type="button"
                                disabled={isWorking}
                                onClick={() =>
                                  void runAction(`ord-${ord.id}`, {
                                    action: "approve_order",
                                    orderId: ord.id,
                                  })
                                }
                                className="btn-neon inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-extrabold"
                              >
                                {isWorking ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                                <span>PRO Yoqish</span>
                              </button>
                            )}

                            {ord.status !== "CANCELLED" && ord.status !== "REFUNDED" && (
                              <button
                                type="button"
                                disabled={isWorking}
                                onClick={() =>
                                  void runAction(`ord-${ord.id}`, {
                                    action: "cancel_order",
                                    orderId: ord.id,
                                  })
                                }
                                className="rounded-xl border border-red-400/35 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-bold text-red-300 hover:bg-red-500/20"
                              >
                                Bekor qilish
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        )}

        {/* TAB 2: LEADS / ENROLLMENTS */}
        {tab === "leads" && (
          <section className="glass-panel overflow-x-auto rounded-[1.5rem] p-5">
            {filteredLeads.length === 0 ? (
              <p className="py-10 text-center text-sm text-zinc-400">
                Hozircha o&apos;quvchi arizalari yo&apos;q.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400">
                    <th className="pb-3 pr-4">O&apos;quvchi</th>
                    <th className="pb-3 pr-4">Telefon</th>
                    <th className="pb-3 pr-4">Maqsadli Universitet</th>
                    <th className="pb-3 pr-4">Sinf / Yo&apos;nalish</th>
                    <th className="pb-3 pr-4">Progress</th>
                    <th className="pb-3">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8 text-zinc-200">
                  {filteredLeads.map((lead) => (
                    <tr key={lead.id}>
                      <td className="py-3.5 pr-4">
                        <div className="font-bold text-white">{lead.fullName}</div>
                        <div className="text-[11px] text-zinc-400">{lead.userEmail ?? "—"}</div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono">
                        <a
                          href={`tel:${lead.phone}`}
                          className="inline-flex items-center gap-1 font-bold text-[#c6f432] hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {lead.phone}
                        </a>
                      </td>
                      <td className="py-3.5 pr-4">
                        <span className="font-mono font-bold text-[#c6f432]">
                          #{lead.universityRank}
                        </span>{" "}
                        <span className="font-semibold text-white">{lead.universityName}</span>
                        <div className="text-[11px] text-zinc-400">{lead.country}</div>
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="text-white">{lead.grade}</div>
                        <div className="text-[11px] text-zinc-400">{lead.directionTitle}</div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-[11px]">
                        <div className="text-white">
                          {lead.currentDayNumber}-kun · {lead.completedModules}/7 modul
                        </div>
                        <div className="text-zinc-400">
                          Vazifa: {lead.completedTasks.length}/7 · Savol: {lead.questionsAsked}
                        </div>
                      </td>
                      <td className="py-3.5 font-mono text-zinc-400">
                        {new Date(lead.createdAt).toLocaleDateString("uz-UZ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {/* TAB 3: USERS */}
        {tab === "users" && (
          <section className="glass-panel overflow-x-auto rounded-[1.5rem] p-5">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-zinc-400">
                  <th className="pb-3 pr-4">Ism va Email</th>
                  <th className="pb-3 pr-4">Rol</th>
                  <th className="pb-3 pr-4">Joriy Tarif</th>
                  <th className="pb-3 pr-4">Amal qilish muddati</th>
                  <th className="pb-3 text-right">Tarifni Boshqarish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-zinc-200">
                {filteredUsers.map((u) => {
                  const isWorking = busyKey === `usr-${u.id}`;
                  return (
                    <tr key={u.id}>
                      <td className="py-3.5 pr-4">
                        <div className="font-bold text-white">{u.name}</div>
                        <div className="font-mono text-[11px] text-zinc-400">{u.email}</div>
                      </td>
                      <td className="py-3.5 pr-4 font-mono">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            u.role === "ADMIN"
                              ? "bg-[#c6f432]/20 text-[#c6f432]"
                              : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4">
                        {u.plan === "MAX" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#c6f432] px-2.5 py-0.5 font-mono text-[10px] font-black text-[#0b0b0c]">
                            <Crown className="h-3 w-3" /> MAX
                          </span>
                        ) : u.plan === "PRO" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#c6f432]/50 bg-[#c6f432]/20 px-2.5 py-0.5 font-mono text-[10px] font-black text-[#c6f432]">
                            <Crown className="h-3 w-3" /> PRO
                          </span>
                        ) : (
                          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-zinc-300">
                            FREE
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-zinc-400">
                        {u.proExpiresAt
                          ? new Date(u.proExpiresAt).toLocaleDateString("uz-UZ")
                          : "—"}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {u.plan !== "PRO" && (
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={() =>
                                void runAction(`usr-${u.id}`, {
                                  action: "set_user_plan",
                                  userId: u.id,
                                  plan: "PRO",
                                  durationDays: 30,
                                })
                              }
                              className="rounded-xl border border-[#c6f432]/50 bg-[#c6f432]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#c6f432] hover:bg-[#c6f432]/25"
                            >
                              +PRO ($5)
                            </button>
                          )}

                          {u.plan !== "MAX" && (
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={() =>
                                void runAction(`usr-${u.id}`, {
                                  action: "set_user_plan",
                                  userId: u.id,
                                  plan: "MAX",
                                  durationDays: 365,
                                })
                              }
                              className="btn-neon inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold"
                            >
                              {isWorking ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Crown className="h-3 w-3" />
                              )}
                              <span>+MAX ($960 / yil)</span>
                            </button>
                          )}

                          {u.plan !== "FREE" && (
                            <button
                              type="button"
                              disabled={isWorking}
                              onClick={() =>
                                void runAction(`usr-${u.id}`, {
                                  action: "set_user_plan",
                                  userId: u.id,
                                  plan: "FREE",
                                })
                              }
                              className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white"
                            >
                              FREE
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
      </main>

      {previewReceiptImg && (
        <div
          onClick={() => setPreviewReceiptImg(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel relative max-h-[90vh] max-w-lg space-y-3 overflow-auto rounded-3xl p-4"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[#c6f432]">
                TO&apos;LOV CHEKI SKRINSHOTI
              </span>
              <button
                type="button"
                onClick={() => setPreviewReceiptImg(null)}
                className="glass-pill flex h-8 w-8 items-center justify-center rounded-full text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewReceiptImg}
              alt="To'lov cheki"
              className="max-h-[75vh] w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}

      <CampusFooter />
    </div>
  );
}
