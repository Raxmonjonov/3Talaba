"use client";

import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Lock,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  buildPaywallSummary,
  type PaywallOffer,
  type PaywallProgressInput,
} from "@/lib/billing/paywall";

interface UpgradePaywallProps {
  studentName: string;
  progress: PaywallProgressInput;
  /** "full" — /dars sahifasi; "compact" — kabinet ichidagi blok. */
  variant?: "full" | "compact";
}

export function UpgradePaywall({ studentName, progress, variant = "full" }: UpgradePaywallProps) {
  const summary = buildPaywallSummary(progress);
  const firstName = studentName.trim().split(/\s+/)[0] || studentName;
  const isCompact = variant === "compact";

  const stats = [
    {
      icon: CheckCircle2,
      value: `${summary.lessonsCompleted}/${summary.freeLessonLimit}`,
      label: "bepul dars yakunlandi",
    },
    { icon: MessageCircle, value: String(summary.questionsAsked), label: "AI ustozga savol" },
    { icon: Trophy, value: String(summary.tasksCompleted), label: "vazifa bajarildi" },
  ];

  return (
    <div className="space-y-6">
      {/* Shaxsiy natija */}
      <div className="space-y-3 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c6f432]/40 bg-[#c6f432]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#c6f432]">
          <Sparkles className="h-3.5 w-3.5" />
          BEPUL BOSQICH MUVAFFAQIYATLI YAKUNLANDI
        </span>
        <h2
          className={`font-black text-white ${isCompact ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl"}`}
        >
          {firstName}, siz {summary.universityName} sari yo&apos;lni boshladingiz!
        </h2>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-zinc-300">
          Hozir to&apos;xtasangiz, shakllangan kunlik odat yo&apos;qoladi. Davom eting:
          keyingi darslar maqsadingiz va yo&apos;nalishingiz asosida tayyor turibdi.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {stats.map(({ icon: Icon, value, label }) => (
          <div key={label} className="glass-card rounded-2xl p-3 text-center sm:p-4">
            <Icon className="mx-auto mb-1.5 h-4 w-4 text-[#c6f432]" />
            <div className="font-mono text-lg font-black text-white sm:text-2xl">{value}</div>
            <div className="text-[10px] leading-tight text-zinc-400 sm:text-xs">{label}</div>
          </div>
        ))}
      </div>

      {/* Qulflangan keyingi dars */}
      <div className="glass-card flex items-center gap-3 rounded-2xl border-dashed p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5">
          <Lock className="h-5 w-5 text-zinc-400" />
        </div>
        <div className="text-left">
          <p className="text-sm font-bold text-white">
            {summary.freeLessonLimit + 1}-dars qulflangan
          </p>
          <p className="text-xs text-zinc-400">
            Tarifni faollashtirganingizdan so&apos;ng keyingi dars jadvalingiz bo&apos;yicha
            avtomatik ochiladi.
          </p>
        </div>
      </div>

      {/* Tariflar */}
      <div className="grid gap-3 md:grid-cols-3">
        {summary.offers.map((offer) => (
          <PaywallOfferCard key={offer.id} offer={offer} />
        ))}
      </div>

      {/* Ishonch */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <QrCode className="h-3.5 w-3.5 text-[#c6f432]" />
          Click yoki Uzum Bank QR orqali to&apos;lov
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#c6f432]" />
          Chek avtomatik tekshiriladi
        </span>
        <Link href="/oferta" className="underline underline-offset-2 hover:text-zinc-200">
          Ommaviy oferta
        </Link>
      </div>
    </div>
  );
}

interface PaywallOfferCardProps {
  offer: PaywallOffer;
  /** Fullscreen darsda to'lov sahifasini yangi tabda ochamiz, dars uzilmasin. */
  openInNewTab?: boolean;
}

export function PaywallOfferCard({ offer, openInNewTab = false }: PaywallOfferCardProps) {
  return (
    <div
      className={`relative flex flex-col rounded-2xl p-5 text-left ${
        offer.highlighted
          ? "glass-card-selected border border-[#c6f432]/60 md:-translate-y-1"
          : "glass-card"
      }`}
    >
      {offer.badge && (
        <span
          className={`absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-black ${
            offer.highlighted
              ? "bg-[#c6f432] text-[#0b0b0c]"
              : "border border-[#c6f432]/50 bg-[#0b0b0c] text-[#c6f432]"
          }`}
        >
          {offer.badge}
        </span>
      )}

      <div className="flex items-center gap-1.5 text-sm font-bold text-zinc-200">
        {offer.plan === "MAX" && <Crown className="h-4 w-4 text-[#c6f432]" />}
        {offer.title}
      </div>

      <div className="mt-2 whitespace-nowrap text-lg font-black text-white lg:text-xl">
        {offer.priceUzsLabel}
      </div>
      <div className="text-xs text-zinc-400">
        {offer.periodLabel} · {offer.priceUsdLabel}
      </div>
      <div className="whitespace-nowrap text-xs text-zinc-400">{offer.perDayUzsLabel}</div>
      {offer.savingsLabel && (
        <div className="mt-1 text-xs font-bold text-[#c6f432]">{offer.savingsLabel}</div>
      )}

      <ul className="mt-3 flex-1 space-y-1.5">
        {offer.features.map((f) => (
          <li key={f} className="flex items-start gap-1.5 text-xs text-zinc-300">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c6f432]" />
            {f}
          </li>
        ))}
      </ul>

      <Link
        href={offer.href}
        {...(openInNewTab ? { target: "_blank", rel: "noopener" } : {})}
        className={`mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-extrabold ${
          offer.highlighted ? "btn-neon" : "glass-pill text-white hover:text-[#c6f432]"
        }`}
      >
        Davom etish
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
