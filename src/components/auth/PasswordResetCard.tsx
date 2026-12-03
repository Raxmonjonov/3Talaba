"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

interface PasswordResetCardProps {
  token?: string;
}

export function PasswordResetCard({ token }: PasswordResetCardProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setDevResetUrl(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        devResetUrl?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? "So'rov yuborishda xatolik yuz berdi.");
      } else {
        setSuccessMsg(
          data.message ??
            "Parolni tiklash havolasi email manzilingizga yuborildi.",
        );
        if (data.devResetUrl) {
          setDevResetUrl(data.devResetUrl);
        }
      }
    } catch {
      setErrorMsg("Internet aloqasini tekshiring.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? "Parolni yangilashda xatolik yuz berdi.");
        setLoading(false);
        return;
      }
      setSuccessMsg("Parolingiz muvaffaqiyatli yangilandi! Kirish oynasiga yo'naltirilmoqda...");
      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch {
      setErrorMsg("Internet aloqasini tekshiring.");
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
      <DynamicAmbientBackground isAuthenticated={false} />
      <CampusNavbar user={null} />

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <section className="glass-panel w-full max-w-md space-y-5 rounded-[1.75rem] p-6 sm:p-8">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#c6f432]">
              <KeyRound className="h-3.5 w-3.5" />
              <span>PAROLNI TIKLASH</span>
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white">
              {token ? "Yangi parol o'rnating" : "Parolni unutdingizmi?"}
            </h1>
            <p className="text-sm text-zinc-400">
              {token
                ? "Hisobingiz uchun kamida 6 ta belgidan iborat yangi parol kiriting."
                : "Ro'yxatdan o'tgan email manzilingizni kiriting — tiklash havolasini yuboramiz."}
            </p>
          </div>

          {successMsg ? (
            <div className="space-y-4 rounded-2xl border border-[#c6f432]/45 bg-[#c6f432]/12 p-4 text-xs leading-relaxed text-zinc-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#c6f432]" />
                <span>{successMsg}</span>
              </div>
              {devResetUrl && (
                <div className="rounded-xl border border-white/15 bg-[#0b0b0c]/80 p-3 font-mono text-[11px]">
                  <p className="mb-1 text-zinc-400">Dev rejim tezkor havola:</p>
                  <a href={devResetUrl} className="break-all text-[#c6f432] underline">
                    {devResetUrl}
                  </a>
                </div>
              )}
            </div>
          ) : token ? (
            <form onSubmit={handleSetNewPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1.5 block text-xs font-bold text-zinc-200"
                >
                  Yangi parol
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="new-password"
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kamida 6 ta belgi"
                    className="glass-input w-full rounded-2xl py-3.5 pl-11 pr-4 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-xs font-medium text-red-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-neon flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saqlanmoqda...</span>
                  </>
                ) : (
                  <span>Parolni yangilash</span>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRequestLink} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-email"
                  className="mb-1.5 block text-xs font-bold text-zinc-200"
                >
                  Email manzilingiz
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="misol@gmail.com"
                    className="glass-input w-full rounded-2xl py-3.5 pl-11 pr-4 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-2xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-xs font-medium text-red-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-neon flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Yuborilmoqda...</span>
                  </>
                ) : (
                  <span>Tiklash havolasini yuborish</span>
                )}
              </button>
            </form>
          )}

          <div className="border-t border-white/10 pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300 transition hover:text-[#c6f432]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kirish oynasiga qaytish</span>
            </Link>
          </div>
        </section>
      </main>

      <CampusFooter />
    </div>
  );
}
