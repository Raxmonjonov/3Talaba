"use client";

import { useEffect, useRef } from "react";
import { Clock, MicOff, Play } from "lucide-react";
import { buildVoiceQuotaPaywall } from "@/lib/billing/paywall";
import { PaywallOfferCard } from "./UpgradePaywall";

interface VoiceQuotaPaywallProps {
  plan: "FREE" | "PRO";
  /** Darsni tinglashda davom etish (paywall yopiladi). */
  onContinueLesson: () => void;
}

/**
 * Kunlik ovozli savol limiti tugaganda fullscreen dars ustida chiqadi.
 * Darsni to'xtatmaydi: modullar ovozda davom etadi, faqat savol berish yopiladi.
 * To'lov sahifasi yangi tabda ochiladi, shunda 2 soatlik dars uzilmaydi.
 */
export function VoiceQuotaPaywall({ plan, onContinueLesson }: VoiceQuotaPaywallProps) {
  const paywall = buildVoiceQuotaPaywall(plan);
  const continueRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    continueRef.current?.focus();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-quota-title"
      className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#0b0b0c]/80 p-4 backdrop-blur-xl"
      onKeyDown={(e) => {
        if (e.key === "Escape") onContinueLesson();
      }}
    >
      <div className="glass-panel w-full max-w-3xl space-y-5 rounded-[1.75rem] p-6 sm:p-8">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#c6f432]/50 bg-[#c6f432]/15 text-[#c6f432]">
            <MicOff className="h-6 w-6" />
          </div>
          <h2 id="voice-quota-title" className="text-xl font-black text-white sm:text-2xl">
            {paywall.title}
          </h2>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-zinc-300">
            {paywall.description}
          </p>
        </div>

        <div
          className={`grid gap-3 ${paywall.offers.length > 1 ? "md:grid-cols-3" : "mx-auto max-w-xs"}`}
        >
          {paywall.offers.map((offer) => (
            <PaywallOfferCard key={offer.id} offer={offer} openInNewTab />
          ))}
        </div>

        <div className="flex flex-col items-center gap-2 pt-1">
          <button
            ref={continueRef}
            type="button"
            onClick={onContinueLesson}
            className="glass-pill inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white hover:text-[#c6f432]"
          >
            <Play className="h-4 w-4" />
            Darsni tinglashda davom etish
          </button>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <Clock className="h-3.5 w-3.5" />
            Savol limiti ertaga yangilanadi · to&apos;lov sahifasi yangi tabda ochiladi
          </span>
        </div>
      </div>
    </div>
  );
}
