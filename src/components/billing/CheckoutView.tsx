"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  FileCheck2,
  Hash,
  ImagePlus,
  Loader2,
  Maximize2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import type { PaymentOrderRecord } from "@/lib/billing/orders";
import {
  formatUsd,
  formatUzs,
  PLAN_PRICING,
  QR_PAYMENT_METHODS,
  type BillingCycle,
  type PaidPlanTier,
} from "@/lib/billing/plans";
import { getSubscriptionState } from "@/lib/billing/subscription";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

type QrProviderChoice = "click_qr" | "uzum_qr";

interface CheckoutViewProps {
  user: SessionUser;
  initialPlan: PaidPlanTier;
  initialCycle: BillingCycle;
  initialOrders: PaymentOrderRecord[];
  returnOrder: PaymentOrderRecord | null;
  supportEmail: string;
}

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Rasmni o'qib bo'lmadi"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error("To'lov cheki skrinshotini rasm (JPG/PNG) ko'rinishida yuklang"));
      img.onload = () => {
        const maxDim = 1100;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Rasmga ishlov berib bo'lmadi"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CheckoutView({
  user,
  initialPlan,
  initialCycle,
  returnOrder,
}: CheckoutViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Faol MAX egasi faqat MAX'ni uzaytira oladi (PRO unga hech narsa qo'shmaydi)
  const isMaxRenewal = user.plan === "MAX";
  const startPlan: PaidPlanTier =
    isMaxRenewal || (user.plan === "PRO" && initialPlan === "PRO") ? "MAX" : initialPlan;
  const [selectedPlan, setSelectedPlan] = useState<PaidPlanTier>(startPlan);
  // MAX faqat yillik: MAX bilan boshlansa sikl ham yillik bo'ladi
  const [cycle, setCycle] = useState<BillingCycle>(
    startPlan === "MAX" ? "yearly" : initialCycle,
  );
  const [qrProvider, setQrProvider] = useState<QrProviderChoice>("click_qr");
  const [paymentNumber, setPaymentNumber] = useState("");
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [receiptFileName, setReceiptFileName] = useState<string | null>(null);
  const [zoomQrOpen, setZoomQrOpen] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifiedOrder, setVerifiedOrder] = useState<PaymentOrderRecord | null>(returnOrder);

  const currentPrice =
    selectedPlan === "MAX"
      ? PLAN_PRICING.MAX!.yearly!
      : PLAN_PRICING[selectedPlan]![cycle]!;
  const proPrice = PLAN_PRICING.PRO![cycle]!;
  const maxPrice = PLAN_PRICING.MAX!.yearly!;
  const activeQr = QR_PAYMENT_METHODS[qrProvider];

  const justUnlocked = verifiedOrder?.status === "PAID";
  const subscription = getSubscriptionState(user.plan, user.proExpiresAt);

  const handleCopyAmount = async () => {
    try {
      await navigator.clipboard.writeText(String(currentPrice.uzs));
      setCopiedAmount(true);
      setTimeout(() => setCopiedAmount(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
      setReceiptFileName(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Rasmni yuklab bo'lmadi.");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentNumber.trim().replace(/[^a-zA-Z0-9]/g, "").length < 4) {
      setErrorMsg("Chekdagi to'lov (tranzaksiya) raqamini kiriting.");
      return;
    }
    if (!receiptDataUrl) {
      setErrorMsg("Tasdiqlash uchun to'lov cheki skrinshotini biriktiring.");
      return;
    }

    setErrorMsg(null);
    setVerifying(true);

    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: selectedPlan,
          billingCycle: cycle,
          provider: qrProvider,
          paymentNumber: paymentNumber.trim(),
          acceptedTerms: true,
          receiptImageDataUrl: receiptDataUrl,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        order?: PaymentOrderRecord;
      };

      if (!res.ok || !data.ok || !data.order) {
        setErrorMsg(
          data.error ??
            "To'lov tasdiqlanmadi. To'lov raqami va chek skrinshotini tekshirib qayta yuboring.",
        );
        setVerifying(false);
        return;
      }

      setVerifiedOrder(data.order);
      router.refresh();
    } catch {
      setErrorMsg("Tarmoq xatoligi yuz berdi. Qaytadan urinib ko'ring.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
      <DynamicAmbientBackground isAuthenticated={true} />
      <CampusNavbar user={user} />

      <main className="relative z-10 mx-auto flex w-full max-w-xl flex-1 items-center justify-center px-4 py-8 sm:py-10">
        {justUnlocked ? (
          <section className="glass-panel w-full space-y-6 rounded-[2rem] p-8 text-center sm:p-10">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-[#c6f432]/65 bg-[#c6f432]/20 text-[#c6f432] shadow-[0_0_50px_rgba(198,244,50,0.4)]">
              <CheckCircle2 className="h-10 w-10" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c6f432]/45 bg-[#c6f432]/15 px-3.5 py-1 font-mono text-xs font-extrabold text-[#c6f432]">
                <Crown className="h-3.5 w-3.5" />
                {(verifiedOrder?.plan ?? user.plan) === "MAX"
                  ? "MAX TARIFI FAOLLASHTIRILDI"
                  : "PRO TARIFI FAOLLASHTIRILDI"}
              </span>
              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                To&apos;lovingiz tasdiqlandi!
              </h1>
              <p className="text-sm leading-relaxed text-zinc-300">
                {(verifiedOrder?.plan ?? user.plan) === "MAX"
                  ? "Barcha darslar va cheklovsiz to'liq AI ustoz imkoniyatlari hisobingizda ochildi."
                  : "Barcha kunlik darslar va o'quv funksiyalari hisobingizda ochildi."}
              </p>
            </div>

            <Link
              href="/dars"
              className="btn-neon flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold sm:text-base"
            >
              <span>Darsga kirish</span>
              <ArrowRight className="h-5 w-5" />
            </Link>
          </section>
        ) : verifiedOrder?.status === "PENDING_APPROVAL" ? (
          <section className="glass-panel w-full space-y-5 rounded-[2rem] p-8 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/15 text-amber-300">
              <Clock className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-black text-white sm:text-2xl">
              To&apos;lov ma&apos;lumoti qabul qilindi
            </h1>
            <p className="text-sm text-zinc-300">
              Tekshiruv yakunlanishi bilan {verifiedOrder.plan} obunangiz avtomatik yonadi.
            </p>
            <Link
              href="/kabinet"
              className="btn-neon inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-extrabold"
            >
              <span>Kabinetga o&apos;tish</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="glass-panel w-full space-y-5 rounded-[2rem] p-6 sm:p-8"
          >
            <div className="space-y-1 text-center">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#c6f432]">
                <Crown className="h-3.5 w-3.5" />
                OBUNANI TANLANG VA TASDIQLANG
              </span>
              <h1 className="text-2xl font-black tracking-tight text-white">
                {isMaxRenewal ? "MAX obunani uzaytirish" : "Pro yoki Max tarifiga o'tish"}
              </h1>
              {user.plan === "PRO" && (
                <p className="text-xs font-semibold text-[#c6f432]">
                  Sizda PRO faol — cheksiz AI uchun MAX tarifiga o&apos;tishingiz mumkin
                </p>
              )}
              {(subscription.kind === "active" || subscription.kind === "expiring") &&
                Number.isFinite(subscription.daysLeft) && (
                  <p className="text-xs text-zinc-300">
                    Joriy {subscription.plan} obunangizdan {subscription.daysLeft} kun qolgan. Yangi
                    muddat ularning ustiga qo&apos;shiladi, hech bir kun yo&apos;qolmaydi.
                  </p>
                )}
            </div>

            {!isMaxRenewal && (
              <>
            {/* 1. Billing Cycle Toggle (Oylik vs Yillik -20%) */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/12 bg-white/[0.03] p-1">
              <button
                type="button"
                disabled={verifying}
                onClick={() => {
                  setCycle("monthly");
                  // Oylikda faqat PRO mavjud
                  setSelectedPlan("PRO");
                  setErrorMsg(null);
                }}
                className={`rounded-xl py-2 text-xs font-extrabold transition sm:text-sm ${
                  cycle === "monthly"
                    ? "bg-[#c6f432] text-[#0b0b0c]"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                Oylik to&apos;lov
              </button>

              <button
                type="button"
                disabled={verifying}
                onClick={() => {
                  setCycle("yearly");
                  setErrorMsg(null);
                }}
                className={`rounded-xl py-2 text-xs font-extrabold transition sm:text-sm ${
                  cycle === "yearly"
                    ? "bg-[#c6f432] text-[#0b0b0c]"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                Yillik (-20% foyda)
              </button>
            </div>
              </>
            )}

            {/* 2. PRO ($5) vs MAX ($25/yil) Tier Selector. Max faqat yillikda mavjud */}
            {cycle === "yearly" ? (
              <div className={`grid gap-3 ${isMaxRenewal ? "grid-cols-1" : "grid-cols-2"}`}>
              {!isMaxRenewal && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => {
                  setSelectedPlan("PRO");
                  setErrorMsg(null);
                }}
                className={`flex flex-col justify-between rounded-2xl p-4 text-left transition ${
                  selectedPlan === "PRO" ? "glass-card-selected" : "glass-card"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-white">PRO</span>
                    <span className="font-mono text-xs font-bold text-[#c6f432]">
                      {formatUsd(proPrice.perMonthUsd)}/oy
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-white">
                    {formatUsd(proPrice.usd)}
                    <span className="ml-1 text-[11px] font-normal text-zinc-400">
                      / {cycle === "yearly" ? "yil" : "oy"}
                    </span>
                  </p>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-zinc-300">
                  Barcha darslar va funksiyalar · Standart AI (kuniga 15 savol)
                </p>
              </button>
              )}

              <button
                type="button"
                disabled={verifying}
                onClick={() => {
                  setSelectedPlan("MAX");
                  setErrorMsg(null);
                }}
                className={`relative flex flex-col justify-between rounded-2xl p-4 text-left transition ${
                  selectedPlan === "MAX" ? "glass-card-selected" : "glass-card"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 text-sm font-black text-white">
                      MAX <Sparkles className="h-3.5 w-3.5 text-[#c6f432]" />
                    </span>
                    <span className="rounded bg-[#c6f432] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#0b0b0c]">
                      100% AI
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-black text-[#c6f432]">
                    {formatUsd(maxPrice.usd)}
                    <span className="ml-1 text-[11px] font-normal text-zinc-300">
                      / {cycle === "yearly" ? "yil" : "oy"}
                    </span>
                  </p>
                </div>
                <p className="mt-2 text-[11px] leading-snug text-zinc-200">
                  Barcha darslar + <strong>AI dan to&apos;liq va cheksiz</strong> foydalanish
                </p>
              </button>
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-4 text-center">
              <p className="text-xs font-bold text-[#c6f432] mb-1">
                Max — faqat yillik tarifda mavjud
              </p>
              <Link
                href="/tolov?plan=MAX&cycle=yearly"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold border border-[#c6f432]/50 text-[#c6f432] hover:bg-[#c6f432]/10"
              >
                <span>Max ($25 / yil) ga o&apos;tish</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

            {/* 3. CLICK vs Uzum Bank QR */}
            <div className="space-y-3 rounded-3xl border border-white/12 bg-[#121214]/90 p-4 text-center sm:p-5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => setQrProvider("click_qr")}
                  className={`rounded-xl py-2.5 text-xs font-black transition sm:text-sm ${
                    qrProvider === "click_qr"
                      ? "bg-[#c6f432] text-[#0b0b0c]"
                      : "border border-white/12 bg-white/5 text-zinc-300 hover:text-white"
                  }`}
                >
                  CLICK QR
                </button>

                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => setQrProvider("uzum_qr")}
                  className={`rounded-xl py-2.5 text-xs font-black transition sm:text-sm ${
                    qrProvider === "uzum_qr"
                      ? "bg-[#c6f432] text-[#0b0b0c]"
                      : "border border-white/12 bg-white/5 text-zinc-300 hover:text-white"
                  }`}
                >
                  Uzum Bank QR
                </button>
              </div>

              <button
                type="button"
                onClick={() => setZoomQrOpen(true)}
                title="QR-kodni kattalashtirish"
                className="mx-auto inline-block cursor-zoom-in rounded-2xl bg-white p-3 shadow-[0_0_36px_rgba(198,244,50,0.18)] transition hover:scale-[1.02]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeQr.qrImageSrc}
                  alt={`${activeQr.title} QR`}
                  className="h-48 w-48 rounded-lg object-contain sm:h-52 sm:w-52"
                />
              </button>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="font-mono text-xl font-black text-[#c6f432]">
                    {formatUsd(currentPrice.usd)}
                  </span>
                  <span className="text-zinc-500">·</span>
                  <span className="font-mono text-lg font-extrabold text-white">
                    {formatUzs(currentPrice.uzs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAmount()}
                    className="glass-pill inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] font-bold text-[#c6f432]"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedAmount ? "Nusxalandi" : "Nusxa"}</span>
                  </button>
                </div>

                <div className="flex items-center justify-center gap-3 pt-0.5 text-[11px] text-zinc-400">
                  <a
                    href={activeQr.qrImageSrc}
                    download={`${qrProvider}-${selectedPlan}-${cycle}.jpg`}
                    className="inline-flex items-center gap-1 font-semibold text-zinc-300 hover:text-[#c6f432]"
                  >
                    <Download className="h-3 w-3 text-[#c6f432]" />
                    <span>QR yuklab olish</span>
                  </a>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => setZoomQrOpen(true)}
                    className="inline-flex items-center gap-1 font-semibold text-zinc-300 hover:text-[#c6f432]"
                  >
                    <Maximize2 className="h-3 w-3 text-[#c6f432]" />
                    <span>Kattalashtirish</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Payment Number Input (Required for both Monthly & Yearly) + Receipt File */}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="payment-number-input"
                  className="mb-1.5 block text-xs font-bold text-zinc-200"
                >
                  To&apos;lov (tranzaksiya / kvitansiya) raqami *
                </label>
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#c6f432]" />
                  <input
                    id="payment-number-input"
                    type="text"
                    required
                    minLength={4}
                    disabled={verifying}
                    value={paymentNumber}
                    onChange={(e) => setPaymentNumber(e.target.value)}
                    placeholder={
                      cycle === "yearly"
                        ? "Yillik to'lov chekidagi raqamni kiriting"
                        : "Oylik to'lov chekidagi raqamni kiriting"
                    }
                    className="glass-input w-full rounded-2xl py-3.5 pl-11 pr-4 font-mono text-sm text-white placeholder:font-sans placeholder:text-xs placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />

                {receiptDataUrl ? (
                  <div className="flex items-center justify-between rounded-2xl border border-[#c6f432]/55 bg-[#c6f432]/12 px-4 py-3 text-xs">
                    <span className="truncate font-bold text-[#c6f432]">
                      ✓ Chek biriktirildi: {receiptFileName || "chek.jpg"}
                    </span>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => {
                        setReceiptDataUrl(null);
                        setReceiptFileName(null);
                      }}
                      className="ml-2 text-zinc-300 hover:text-red-300"
                      aria-label="Chekni o'chirish"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => fileInputRef.current?.click()}
                    className="glass-card flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-xs font-extrabold text-zinc-200 transition hover:border-[#c6f432]/60 hover:text-[#c6f432] sm:text-sm"
                  >
                    <ImagePlus className="h-4 w-4 text-[#c6f432]" />
                    <span>To&apos;lov cheki skrinshotini biriktirish *</span>
                  </button>
                )}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-2xl border border-red-400/45 bg-red-500/15 px-4 py-3 text-center text-xs font-semibold leading-relaxed text-red-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="btn-neon flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-sm font-extrabold sm:text-base"
            >
              {verifying ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>To&apos;lov va chek tekshirilmoqda...</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="h-5 w-5" />
                  <span>
                    {selectedPlan} ({formatUsd(currentPrice.usd)}) — Tasdiqlash va Yoqish
                  </span>
                </>
              )}
            </button>
          </form>
        )}
      </main>

      {/* Fullscreen QR Zoom Modal */}
      {zoomQrOpen && (
        <div
          onClick={() => setZoomQrOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-sm space-y-4 rounded-[2rem] p-6 text-center"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-extrabold text-[#c6f432]">
                {activeQr.title} · {formatUsd(currentPrice.usd)} ({formatUzs(currentPrice.uzs)})
              </span>
              <button
                type="button"
                onClick={() => setZoomQrOpen(false)}
                className="glass-pill flex h-8 w-8 items-center justify-center rounded-full text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-auto inline-block rounded-3xl bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeQr.qrImageSrc}
                alt={`${activeQr.title} QR`}
                className="h-72 w-72 object-contain"
              />
            </div>
          </div>
        </div>
      )}

      <CampusFooter />
    </div>
  );
}
