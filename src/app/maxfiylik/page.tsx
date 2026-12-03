import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

export const metadata: Metadata = {
  title: "Maxfiylik Siyosati",
  description:
    "Flux Campus foydalanuvchilarining shaxsiy ma'lumotlarini qayta ishlash va himoya qilish siyosati.",
};

export default async function MaxfiylikPage() {
  const user = await getCurrentUser();

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
      <DynamicAmbientBackground isAuthenticated={Boolean(user)} />
      <CampusNavbar user={user} />

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <article className="glass-panel space-y-6 rounded-[1.75rem] p-6 sm:p-10">
          <header className="space-y-2 border-b border-white/10 pb-6">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#c6f432]">
              <ShieldCheck className="h-4 w-4" />
              MA&apos;LUMOTLAR XAVFSIZLIGI
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              Maxfiylik va Shaxsiy Ma&apos;lumotlarni Himoya Qilish Siyosati
            </h1>
            <p className="text-xs text-zinc-400">
              O&apos;zbekiston Respublikasining &ldquo;Shaxsga doir ma&apos;lumotlar to&apos;g&apos;risida&rdquo;gi Qonuniga (O&apos;RQ-547) muvofiq
            </p>
          </header>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              1. Qanday ma&apos;lumotlar yig&apos;iladi?
            </h2>
            <p>
              Platformada shaxsiy o&apos;quv rejasini tuzish va dars eslatmalarini yuborish
              maqsadida quyidagi minimal ma&apos;lumotlar qabul qilinadi: Foydalanuvchi ismi,
              elektron pochta manzili, telefon raqami, tanlangan sinf va maqsadli universitet,
              shuningdek AI dars davomidagi o&apos;quv savollari.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              2. Bank kartalari va to&apos;lov xavfsizligi
            </h2>
            <p>
              <strong>Flux Campus bank kartangiz raqami, amal qilish muddati yoki SMS-kodlarini
              o&apos;z serverida saqlamaydi va ularga ishlov bermaydi.</strong> Barcha to&apos;lovlar
              bevosita foydalanuvchining shaxsiy CLICK yoki Uzum Bank ilovasida amalga oshiriladi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              3. Ovozli AI va Mikrofon ruxsati
            </h2>
            <p>
              Fullscreen dars davomida mikrofon faqat Foydalanuvchi <strong>Probel</strong> (yoki
              ekrandagi mikrofon) tugmasini bosib turgan soniyalardagina yoqiladi va tugma
              qo&apos;yib yuborilishi bilan darhol uziladi. Ovozli yozuvlar faqat savolga javob
              qaytarish uchun ishlatiladi hamda uchinchi shaxslarga sotilmaydi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              4. Parollar va Cookie fayllari
            </h2>
            <p>
              Foydalanuvchi parollari kriptografik <code>scrypt</code> algoritmi yordamida
              xeshlangan holda saqlanadi. Tizimga kirish holatini saqlash uchun faqat{" "}
              <code>httpOnly</code> himoyalangan sessiya cookie-faylidan foydalaniladi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              5. Ma&apos;lumotlarni o&apos;chirish huquqi
            </h2>
            <p>
              Foydalanuvchi istalgan vaqtda <code>Flux_companiy@protonmail.com</code> manziliga
              murojaat qilib, o&apos;z hisobi va shaxsiy ma&apos;lumotlarini bazadan to&apos;liq
              o&apos;chirishni talab qilish huquqiga ega.
            </p>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-zinc-400">
            <Link href="/oferta" className="font-bold text-[#c6f432] hover:underline">
              ← Ommaviy oferta shartlari
            </Link>
            <Link href="/" className="font-bold text-white hover:text-[#c6f432]">
              Bosh sahifaga qaytish
            </Link>
          </footer>
        </article>
      </main>

      <CampusFooter />
    </div>
  );
}
