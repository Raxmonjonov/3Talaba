import type { Metadata } from "next";
import Link from "next/link";
import { FileText } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { CampusFooter, CampusNavbar, DynamicAmbientBackground } from "@/components/layout/CampusChrome";

export const metadata: Metadata = {
  title: "Ommaviy Oferta",
  description:
    "Flux Campus raqamli ta'lim platformasidan foydalanish va pullik obuna xizmatlarini ko'rsatish bo'yicha ommaviy oferta shartnomasi.",
};

export default async function OfertaPage() {
  const user = await getCurrentUser();

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden">
      <DynamicAmbientBackground isAuthenticated={Boolean(user)} />
      <CampusNavbar user={user} />

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <article className="glass-panel space-y-6 rounded-[1.75rem] p-6 sm:p-10">
          <header className="space-y-2 border-b border-white/10 pb-6">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#c6f432]">
              <FileText className="h-4 w-4" />
              RASMIY SHARTNOMA · OMMAVIY OFERTA
            </span>
            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              Raqamli ta&apos;lim va AI mentorlik xizmatlarini ko&apos;rsatish bo&apos;yicha Ommaviy Oferta
            </h1>
            <p className="text-xs text-zinc-400">
               kuchga kirgan sana: 2026-yil 1-noyabr · O&apos;zbekiston Respublikasi Fuqarolik kodeksining 367 va 369-moddalariga muvofiq
            </p>
          </header>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">1. Umumiy qoidalar</h2>
            <p>
              1.1. Mazkur hujjat <strong>Flux Campus</strong> raqamli o&apos;quv platformasi
              (keyingi o&apos;rinlarda — &ldquo;Ijrochi&rdquo;) tomonidan jismoniy shaxslarga
              (keyingi o&apos;rinlarda — &ldquo;Foydalanuvchi&rdquo;) onlayn sun&apos;iy intellekt
              ustoz darslari va xalqaro universitetlarga tayyorgarlik materiallaridan foydalanish
              huquqini taqdim etish bo&apos;yicha rasmiy ommaviy taklif (oferta) hisoblanadi.
            </p>
            <p>
              1.2. Platformada ro&apos;yxatdan o&apos;tish yoki pullik obuna uchun to&apos;lovni
              amalga oshirish Foydalanuvchi tomonidan ushbu Oferta shartlarini to&apos;liq va
              so&apos;zsiz qabul qilish (aktsept) hisoblanadi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              2. Xizmatlar tarkibi va tariflar
            </h2>
            <p>
              2.1. <strong>Boshlang&apos;ich (Bepul) tarif:</strong> Top 300 universitet talablarini
              ko&apos;rish, yo&apos;nalish diagnostikasi va dastlabki <strong>3 ta dars</strong>{" "}
              (kuniga 3 ta sinov ovozli AI savol limiti bilan).
            </p>
            <p>
              2.2. <strong>Pro ($20/oy) va Max ($100/oy) pullik obunalari:</strong> Barcha kunlik 2
              soatlik darslarga to&apos;liq kirish. Pro tarifida barcha funksiyalar va kuniga 15 ta
              ovozli AI savol kvotasi; Max tarifida esa sun&apos;iy intellekt ustozdan hech qanday
              cheklovsiz 100% to&apos;liq foydalanish imkoniyati taqdim etiladi.
            </p>
            <p>
              2.3. Amaldagi narxlar: <strong>Pro</strong> — oylik $20 (256 000 so&apos;m), yillik
              $192 (2 450 000 so&apos;m); <strong>Max</strong> — oylik $100 (1 280 000 so&apos;m),
              yillik $960 (12 290 000 so&apos;m).
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              3. To&apos;lov va faollashtirish tartibi
            </h2>
            <p>
              3.1. To&apos;lovlar rasmiy <strong>CLICK</strong> va <strong>Uzum Bank</strong>{" "}
              QR-kodlari hamda mobil ilovalari orqali qabul qilinadi.
            </p>
            <p>
              3.2. To&apos;lov amalga oshirilgach va tasdiqlash ma&apos;lumoti yuborilgach,
              Foydalanuvchining shaxsiy hisobida <strong>PRO</strong> maqomi faollashtiriladi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              4. Obunani bekor qilish va mablag&apos;ni qaytarish (Refund) siyosati
            </h2>
            <p>
              4.1. Foydalanuvchi to&apos;lov amalga oshirilgan kundan boshlab{" "}
              <strong className="text-white">3 (uch) kalendar kun</strong> ichida texnik nosozlik
              yoki xizmat tavsifga mos kelmasligi sababli to&apos;langan mablag&apos;ni qaytarishni
              so&apos;rashga haqli (agar shu davrda 2 tadan ortiq to&apos;liq dars o&apos;tilmagan
              bo&apos;lsa).
            </p>
            <p>
              4.2. Mablag&apos;ni qaytarish so&apos;rovi{" "}
              <code>Flux_companiy@protonmail.com</code> elektron pochtasi orqali qabul qilinadi va
              5 ish kuni ichida to&apos;lov amalga oshirilgan kartaga qaytariladi.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-zinc-300">
            <h2 className="text-base font-extrabold text-white">
              5. Foydalanuvchi majburiyatlari va intellektual mulk
            </h2>
            <p>
              5.1. Har bir hisob (akkaunt) faqat 1 nafar o&apos;quvchi uchun mo&apos;ljallangan.
              Login va parolni uchinchi shaxslarga tarqatish hamda platforma AI API tizimiga
              avtomatlashtirilgan skriptlar orqali hujum qilish taqiqlanadi.
            </p>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-zinc-400">
            <div>
              Rasmiy aloqa pochtasi:{" "}
              <strong className="text-white">Flux_companiy@protonmail.com</strong>
            </div>
            <Link href="/tolov" className="font-bold text-[#c6f432] hover:underline">
              Tarif va to&apos;lov sahifasiga o&apos;tish →
            </Link>
          </footer>
        </article>
      </main>

      <CampusFooter />
    </div>
  );
}
