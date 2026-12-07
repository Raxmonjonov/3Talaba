# Flux — Top 300 universitetlarga ovozli AI ustoz

Flux — o'quvchilarni dunyoning Top 300 universitetlariga kirishga tayyorlaydigan veb-platforma. O'quvchi maqsadli universitetini, sinfini va yo'nalishini tanlaydi. So'ng har kuni 2 soatlik, to'liq ekranli, **ovozli** darsda AI ustoz bilan o'zbek tilida ishlaydi.

Interfeys va AI ustoz to'liq o'zbek tilida. Dars ekranida yozuv yo'q, hammasi ovoz orqali olib boriladi.

---

## Asosiy imkoniyatlar

- **Top 300 universitetlar bazasi.** MIT'dan Tokyo Medical and Dental University'gacha. Har biri uchun davlat, qabul portali, til va imtihon talablari, grantlar hamda muddatlar.
- **5 bosqichli onboarding:** universitet → sinf (5–11-sinf, litsey/bitiruvchi) → yo'nalish testi → birinchi AI dars → ariza.
- **Yo'nalishni aniqlash testi.** Qiziqishlarga qarab 8 ta yo'nalishdan mosini tavsiya qiladi: IT va AI, muhandislik, biznes, tibbiyot, xalqaro huquq, aniq fanlar, arxitektura, psixologiya. 10–11-sinflar uchun alohida intensiv treklar bor.
- **Fullscreen ovozli dars.** 7 modulli shaxsiy dars Gemini TTS orqali o'qiladi. O'quvchi **probelni bosib turib** savol beradi, AI ustoz ovozli javob qaytaradi. Bluetooth quloqchin va dinamikni almashtirish mumkin.
- **Kunlik avto-jadval.** 1 kunda 1 ta, 2 soatlik dars. Dars vaqti sinfga qarab tizim tomonidan belgilanadi (Toshkent vaqti bilan):
  - 5–7-sinf: 17:00–19:00
  - 8–11-sinf: 18:00–20:00
  - Litsey/bitiruvchi: 19:00–21:00
- **Email eslatma.** Dars boshlanganda o'quvchiga "Dars boshlandi" xati yuboriladi.
- **Shaxsiy kabinet:** progress, tayyorgarlik vazifalari, keyingi dars vaqtigacha teskari sanoq.
- **Obuna va to'lov:** Click QR va Uzum Bank QR. To'lov raqami va chek skrinshoti avtomatik tekshiriladi. Payme va Click API ham ulanadi.
- **Admin CRM (`/admin`):** to'lovlarni tasdiqlash/bekor qilish, o'quvchi arizalari (lead'lar), foydalanuvchilar tarifini va rolini boshqarish.
- **Telegram xabarnoma:** yangi ariza va to'lovlar admin chatiga darhol yuboriladi.

## Tariflar

| Tarif | Narx | Nima kiradi |
|---|---|---|
| **Free** | Bepul | 5 ta dars (1–5-kunlar), kuniga 3 ta ovozli AI savol |
| **Pro** | $5/oy yoki $48/yil (64 000 / 614 400 so'm) | Barcha darslar, kuniga 15 ta ovozli AI savol |
| **Max** | Faqat yillik: $25/yil (320 000 so'm) | Barcha darslar va cheksiz AI ustoz (kuniga 500 savol) |

Narxlar va limitlar bitta joyda turadi: [src/lib/billing/plans.ts](src/lib/billing/plans.ts).

---

## Sahifalar

| Manzil | Vazifasi |
|---|---|
| `/` | Bosh sahifa: universitetlar, tariflar, demo ovoz |
| `/register`, `/login` | Ro'yxatdan o'tish va kirish |
| `/parolni-tiklash` | Parolni email orqali tiklash |
| `/dars` | Onboarding va kunlik fullscreen AI dars |
| `/kabinet` | Shaxsiy kabinet |
| `/tolov` | Pro/Max obunasini sotib olish (QR + chek) |
| `/admin` | Admin CRM (faqat `ADMIN_EMAILS` dagi foydalanuvchilar) |
| `/oferta`, `/maxfiylik` | Ommaviy oferta va maxfiylik siyosati |

## Texnologiyalar

- **Next.js 16** (App Router, Turbopack), **React 19**, **TypeScript**
- **Tailwind CSS v4**, `lucide-react` ikonkalari
- **PostgreSQL + Prisma 6**. Baza ulanmagan bo'lsa, ma'lumotlar `data/*.json` fayllariga yoziladi (faqat lokal ishlab chiqish uchun)
- **Gemini API:** ovozli AI javoblar, TTS va to'lov chekini o'qish. **OpenAI** zaxira provayder sifatida ishlatiladi
- **Nodemailer (SMTP)** yoki **Resend:** email yuborish
- **Zod:** validatsiya; **Vitest:** testlar
- Deploy: **Netlify** (`@netlify/plugin-nextjs`)

## Loyiha tuzilishi

```
src/
  app/                 Sahifalar va API route'lar
    api/auth/          register, login, logout, me, forgot/reset-password
    api/applications/  Ariza, dars progressi, kunni yakunlash
    api/ai/voice-turn/ Ovozli savol → AI javob
    api/tts/           Matn → ovoz (Gemini TTS, kesh bilan)
    api/payments/      checkout (QR + chek), payme, click webhook'lari
    api/admin/         Admin CRM amallari
    api/cron/          Dars boshlanishi email eslatmalari
  components/          UI: onboarding qadamlari, dars, kabinet, to'lov, admin
  lib/
    auth/              Sessiya (HMAC-imzolangan cookie), parol hash (scrypt)
    applications/      Ariza saqlash, kunlik jadval, tarif cheklovlari
    billing/           Tariflar, buyurtmalar, chekni tekshirish
    data/              Top 300 universitet, metodologiya, yo'nalishlar
    voice/             Brauzer audio dvigateli, o'zbekcha nutq normalizatsiyasi
    email/, notifications/  Email va Telegram xabarnomalari
prisma/schema.prisma   User, AdmissionApplication, PaymentOrder, PasswordResetToken
tests/                 Vitest testlari
```

---

## Ishga tushirish (lokal)

Talablar: **Node.js 22**. PostgreSQL ixtiyoriy: usiz ham ishlaydi, ma'lumotlar `data/` papkasiga yoziladi.

```bash
npm install                 # prisma generate avtomatik ishlaydi
cp .env.example .env        # keyin .env ni to'ldiring
npm run db:push             # PostgreSQL ishlatsangiz: jadvallarni yaratish
npm run dev                 # http://localhost:3000
```

Foydali buyruqlar:

| Buyruq | Vazifasi |
|---|---|
| `npm run dev` | Ishlab chiqish serveri (port 3000) |
| `npm run build` / `npm start` | Production build va ishga tushirish |
| `npm test` | Vitest testlari |
| `npm run typecheck` | TypeScript tekshiruvi |
| `npm run db:push` / `db:migrate` / `db:studio` | Prisma bilan ishlash |

## Muhit o'zgaruvchilari (`.env`)

**Majburiy (production):**

| O'zgaruvchi | Izoh |
|---|---|
| `DATABASE_URL` | PostgreSQL ulanishi (`postgresql://...`). Serverless'da JSON zaxira saqlanmaydi, shuning uchun production'da baza shart |
| `AUTH_SECRET` | Sessiya cookie'larini imzolash uchun uzun tasodifiy satr. **Production'da bo'lmasa, login ishlamaydi** |
| `NEXT_PUBLIC_APP_URL` | Saytning to'liq manzili (email havolalari va to'lov qaytish manzili uchun) |
| `ADMIN_EMAILS` | `/admin` ga kira oladigan email'lar, vergul bilan |
| `GEMINI_API_KEY` | Ovozli AI, TTS va chek tekshiruvi |

**Ixtiyoriy:**

| O'zgaruvchi | Izoh |
|---|---|
| `OPENAI_API_KEY` | Gemini ishlamaganda zaxira (AI javob, Whisper, chek o'qish) |
| `GEMINI_LIVE_VOICE` | TTS ovozi: `Puck` (standart), `Aoede`, `Charon`, `Kore`, `Fenrir` |
| `CRON_SECRET` | `/api/cron/lesson-notifications` uchun maxfiy kalit (production'da bu endpoint uchun majburiy) |
| `SUPPORT_EMAIL` | Admin to'lov xabarlari va javob manzili |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP orqali email |
| `RESEND_API_KEY`, `RESEND_FROM` | SMTP o'rniga Resend |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` | Admin Telegram xabarnomalari |
| `PAYME_MERCHANT_ID`, `PAYME_SECRET_KEY`, `PAYME_TEST_MODE`, `PAYME_TEST_SECRET_KEY` | Payme Merchant API |
| `CLICK_SERVICE_ID`, `CLICK_MERCHANT_ID`, `CLICK_SECRET_KEY`, `CLICK_MERCHANT_USER_ID` | Click Shop API |

Email sozlanmagan bo'lsa, xatlar yuborilmaydi va `data/outbox-emails.json` ga yoziladi. Lokal ishlab chiqishda parolni tiklash havolasi API javobida qaytariladi.

---

## To'lov oqimi

1. Foydalanuvchi `/tolov` da tarifni tanlaydi va Click yoki Uzum Bank QR orqali to'laydi.
2. Chekdagi tranzaksiya raqamini kiritadi va chek skrinshotini yuklaydi.
3. Server chekni AI orqali tekshiradi: chek ekanini, "muvaffaqiyatli" holatini, summani (±5%) va kiritilgan raqam chekdagi raqamga mosligini.
4. Qayta ishlatishdan himoya: to'lov raqami, rasm SHA-256 hash'i va tranzaksiya ID'si saqlanadi. Bir xil chek ikkinchi marta qabul qilinmaydi.
5. Natija:
   - Tekshiruv o'tsa — obuna darhol yoqiladi.
   - AI mavjud bo'lmasa — buyurtma `PENDING_APPROVAL` holatiga tushadi va admin `/admin` da qo'lda tasdiqlaydi.
   - Tekshiruv o'tmasa — rad etiladi.

Payme va Click API sozlangan bo'lsa, ularning webhook manzillari:

- Payme: `POST /api/payments/payme` (JSON-RPC, Basic auth)
- Click: `POST /api/payments/click/prepare` va `POST /api/payments/click/complete` (imzo tekshiruvi bilan)

## Dars eslatmalari (cron)

Server ishlayotgan paytda dars boshlanishi har 30 soniyada tekshiriladi ([src/instrumentation.ts](src/instrumentation.ts)). Netlify'da buni [netlify/functions/scheduled-notifications.ts](netlify/functions/scheduled-notifications.ts) har 5 daqiqada avtomatik bajaradi: tashqi cron xizmati kerak emas. Kalit `CRON_SECRET`dan, u bo'lmasa `AUTH_SECRET`dan hosil qilinadi. Boshqa hostingda tashqi cron xizmatidan har 5 daqiqada quyidagi so'rovni yuboring:

```
GET /api/cron/lesson-notifications
Authorization: Bearer <CRON_SECRET>
```

Shu so'rov obunasi 3 kun ichida tugaydigan foydalanuvchilarga bir martalik "obunani uzaytiring" email eslatmasini ham yuboradi (har bir tugash sanasi uchun bir marta). Kabinetda esa tugashiga 7 kun qolganda va tugagandan keyin banner chiqadi.

## Deploy (Netlify)

1. Repozitoriyni Netlify'ga ulang. `netlify.toml` allaqachon sozlangan: Node 22, `npm run build`, Next.js plugin.
2. Site settings → Environment variables bo'limiga yuqoridagi majburiy o'zgaruvchilarni qo'shing: `DATABASE_URL`, `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`, `ADMIN_EMAILS`, `GEMINI_API_KEY`.
3. Birinchi deploy'dan oldin bazada jadvallarni yarating: lokal kompyuterdan production `DATABASE_URL` bilan `npm run db:push`.
4. `ADMIN_EMAILS` dagi email bilan saytda ro'yxatdan o'ting. Shundan keyin `/admin` ochiladi.

## Testlar

```bash
npm test
```

Testlar quyidagilarni qamraydi:

- universitetlar bazasi va yo'nalish testi;
- o'zbekcha nutq normalizatsiyasi va WAV tozalash;
- sessiya imzosi va parol hash'i;
- kunlik jadval (Toshkent vaqti) va tarif cheklovlari;
- chek tekshiruvi va qayta ishlatishdan himoya;
- Payme va Click to'lov jarayoni (imzo, yaratish, tasdiqlash, bekor qilish);
- API xavfsizligi: rate limit, avtorizatsiyasiz AI/TTS/cron so'rovlarini bloklash.

## Xavfsizlik bo'yicha eslatmalar

- Ro'yxatdan o'tishda email tasdiqlanmaydi. Shuning uchun `ADMIN_EMAILS` dagi manzil bilan darhol o'zingiz ro'yxatdan o'ting, aks holda uni boshqa odam band qilib olishi mumkin.
- So'rovlar limiti (rate limit) server xotirasida saqlanadi. Serverless'da har bir instansiya o'z hisobini yuritadi.
- Chekni AI orqali tekshirish ehtimoliy jarayon. Katta summalar uchun admin panelda cheklarni vaqti-vaqti bilan qo'lda ko'rib turing.

## Aloqa

Flux_companiy@protonmail.com
