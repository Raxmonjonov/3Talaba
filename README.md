# Flux — OpenCode uchun to'liq texnik topshiriq (Full-stack)

Sen tajribali full-stack muhandissan. Quyidagi topshiriq bo'yicha **3talab** nomli o'quv platformasini noldan oxirigacha yarat. Ishni bosqichma-bosqich bajar: har bir bosqich tugagach ishga tushirib tekshir, xatolarni o'zing tuzat, keyin keyingisiga o't. Hech narsani "keyin qilaman" deb qoldirma.

---

## 1. Loyiha maqsadi

3talab — o'quvchilarni dunyoning nufuzli oliygohlariga **1 yil ichida** to'liq tayyorlaydigan platforma. U SAT, IELTS va universitetga kirish uchun kerak bo'lgan barcha bilimlarni o'quvchining **darajasiga moslab**, hatto **0 dan** o'rgatadi.

Asosiy g'oya: o'quvchi darsda "sinfxonada o'tirgandek" his qilsin, AI ustoz bilan suhbat qiziqarli bo'lsin, vaqt qanday o'tganini sezmay bilim olsin.

Til: interfeys va AI ustoz **o'zbek tilida** (o'quv materiallari esa kerak bo'lsa inglizcha). Keyinchalik rus/ingliz tilini qo'shish uchun i18n tayyor bo'lsin.

---

## 2. Texnologiyalar (stack)

- **Frontend:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, Framer Motion (animatsiyalar), shadcn/ui
- **Backend:** Next.js Route Handlers (yoki alohida Node.js/Express — Next.js ichida qoldirish afzal)
- **DB:** PostgreSQL + Prisma ORM
- **Auth:** NextAuth (Auth.js) — email+parol va Google orqali kirish
- **AI ustoz:** LLM API (Anthropic Claude yoki OpenAI) — API kalit `.env` da; streaming javob (SSE)
- **Real-time/timer:** React state + serverda sessiya vaqtini saqlash
- **Deploy:** Docker + docker-compose (app + postgres), `.env.example` bilan
- **Test:** Vitest (unit) + Playwright (asosiy oqimlar uchun e2e)

---

## 3. O'quv rejasi qoidalari

Ikki xil rejim bor, daraja testidan keyin avtomatik tanlanadi:

| Rejim | Kimga | Jadval | Muddat |
|---|---|---|---|
| **Standart** | Asosiy bilimi bor o'quvchi | Haftasiga **4 kun × 4 soat** | 52 hafta |
| **Noldan (Intensiv-boshlang'ich)** | Darajasi 0 | Haftasiga **7 kun × 45 daqiqa** | 52 hafta |

- O'quvchi ro'yxatdan o'tgach, tizim unga haftalik jadval tuzib beradi (qaysi kunlar, qaysi soatlar — o'quvchi o'zi tanlaydi).
- Har kun sessiya boshlanganda "Bugungi reja" ko'rinadi: dars, mashq, takrorlash.
- **Streak (ketma-ket kunlar) tizimi** bo'lsin. Streak uzilib qolmasligi uchun haftasiga **1 ta "dam kuni himoyasi" (freeze)** beriladi — o'quvchi kasal bo'lsa yoki sharoit bo'lmasa jazolanmaydi.
- Reja har hafta o'quvchining natijasiga qarab **avtomatik moslashadi** (zaif mavzular ko'proq, kuchlilari kamroq).
- 52 haftalik yo'l xaritasi: 1–4 hafta poydevor, keyin SAT Math, SAT Reading & Writing, IELTS (Listening, Reading, Writing, Speaking), umumiy ingliz tili, esse yozish, universitetga hujjat topshirish (Common App, motivation letter, stipendiyalar), oxirgi 8 hafta — to'liq mock imtihonlar.

---

## 4. Ro'yxatdan o'tish va daraja aniqlash (Onboarding)

1. Ro'yxatdan o'tish: ism, jinsi (qiz / o'g'il), yoshi, email, parol.
   - **Jins maydoni majburiy** (AI murojaati uchun), lekin "Ko'rsatmaslik" varianti ham bo'lsin — u holda neytral murojaat.
2. **Shaxsiy savollar** (qisqa, qiziqarli, bittadan chiqadi): maqsadli universitet/mamlakat, yo'nalish, qiziqishlari, kuchli va zaif tomonlari, kuniga qancha vaqt ajrata olishi, qaysi vaqtda yaxshi o'qiydi, nimaga qiziqadi (sport, musiqa, texnologiya...). Bu javoblar AI ustozga **kontekst** sifatida beriladi va misollarni shaxsiylashtirish uchun ishlatiladi.
3. **Daraja aniqlash testi (placement test):** 15–25 ta qisqa moslashuvchan (adaptive) savol — savol to'g'ri/noto'g'ri javobga qarab qiyinlashadi yoki yengillashadi. Bo'limlar: ingliz tili grammatikasi, lug'at, o'qish, matematika, mantiq.
4. Natija: har bir fan bo'yicha daraja (0 – 5), umumiy rejim (Standart yoki Noldan), tavsiya etilgan yo'l xaritasi. Natija chiroyli vizual (radar diagramma) bilan ko'rsatiladi.
5. Daraja testini 1 oydan keyin qayta topshirish mumkin.

---

## 5. AI ustoz (eng muhim qism)

AI ustoz — do'stona, hurmatli, sabrli va qiziqarli suhbatdosh.

**Murojaat qoidalari:**
- Qiz bolaga: **"Malikam"**, "Opajon", "Kamalagim" kabi
- O'g'il bolaga: **"Shag'zodam"**, "Botirim", "Yo'lboshchi" kabi
- Tahalluslar **almashib turadi**, har gapda takrorlanmaydi va hech qachon majburlanmaydi. O'quvchi "ismim bilan chaqir" desa, darhol shunday qiladi (sozlamalarda ham o'zgartirish mumkin).
- Doim **"Siz"** emas, iliq lekin hurmatli ohang ("sen" yoki "siz" — sozlamada tanlanadi).

**Pedagogik uslub:**
- Mavzuni qisqa tushuntiradi → misol → o'quvchiga savol beradi → javobga qarab davom etadi (Sokratik usul).
- Murakkab narsani o'quvchining qiziqishlari orqali tushuntiradi (masalan, futbolni yaxshi ko'radigan bolaga matematikani futbol misollari bilan).
- Xato qilsa kamsitmaydi, rag'batlantiradi, qayerda xato borligini tushuntiradi.
- Hikoya, topishmoq, mini-o'yin, "kunning savoli" kabi elementlar qo'shadi.
- Har sessiya oxirida qisqa xulosa va ertangi reja beradi.
- Darajaga mos: 0-daraja uchun juda oddiy so'z va ko'p takrorlash; yuqori daraja uchun murakkab masalalar.

**Texnik:**
- System prompt o'quvchi profili (ism, jins, daraja, qiziqishlar, maqsad, bugungi mavzu) bilan dinamik yig'iladi.
- Suhbat tarixi DB da saqlanadi; uzun suhbatda eski qismlar qisqartirilib (summarization) kontekstga beriladi.
- Streaming javob, yozish animatsiyasi.
- AI mavzudan chiqib ketmasligi, zararli/nomaqbul mavzularda muloyim yo'naltirishi kerak. Bolalar (18 yoshgacha) uchun kontent xavfsiz bo'lsin.

---

## 6. Dizayn va foydalanuvchi tajribasi ("sinfxonada o'tirgandek")

- Asosiy ekran **virtual sinfxona** uslubida: doska (dars mazmuni), ustoz avatari/ovozli animatsiya, o'quvchi partasi (daftar, mashq maydoni), devorda jadval va yutuqlar.
- Iliq, qiziqarli ranglar, yumshoq animatsiyalar, kuzni charchatmaydigan **dark/light** rejim.
- **Gamifikatsiya:** XP, darajalar (level), nishonlar (badge), streak, haftalik reyting (ixtiyoriy), kunlik vazifalar, mini-o'yinlar.
- Progress: kunlik/haftalik/yillik grafiklar, fan bo'yicha o'zlashtirish foizi.
- To'liq **responsive** (telefon, planshet, kompyuter), PWA qo'llab-quvvatlash.
- Yuklanish tez, animatsiyalar 60 FPS, accessibility (klaviatura, kontrast).
- **Fokus rejimi (Immersion mode):** sessiya boshlanganda ortiqcha elementlar yashiriladi, faqat dars va ustoz qoladi, yumshoq fon musiqasi (o'chirish mumkin), ekranning tepasida kichik, bezovta qilmaydigan timer. Maqsad — o'quvchi dars ichiga "cho'mib ketishi", vaqt o'tganini qiziqarli jarayonda sezmasligi.

---

## 7. Sessiya vaqti va chiqish qoidasi (MUHIM)

Fokus rejimida o'quvchi diqqatni yo'qotmasligi uchun sessiya davomida chalg'ituvchi elementlar kamaytiriladi va ekranda **"Sessiya tugashiga X daqiqa"** timeri turadi.

**Lekin quyidagilar QAT'IY SHART:**
- Chiqish tugmasi ("Sessiyani tugatish") **har doim ko'rinadigan va ishlaydigan** bo'lsin. O'quvchini sessiyadan chiqishdan **hech qachon bloklama** — bu xavfsizlik, sog'liq va foydalanuvchi huquqi masalasi (kasallik, favqulodda holat, ota-ona chaqirishi, ehtiyoj va h.k.).
- Chiqishda yumshoq so'rov: "Bugungi maqsadga yana 20 daqiqa qoldi, davom ettiramizmi?" — **ikkita tugma**: "Davom etaman" / "Hozircha chiqaman". Tanlov doim o'quvchiniki.
- **Soglom tanaffus:** har 50 daqiqada (4 soatlik sessiyada) 5–10 daqiqalik tanaffus taklif qilinadi (ko'z mashqlari, suv ichish, cho'zilish). Standart rejimdagi 4 soatlik sessiya 4 × (50 + 10) bloklarga bo'linadi. 45 daqiqalik rejimda tanaffus ixtiyoriy.
- Tungi vaqt (23:00 dan keyin) yoki 18 yoshgacha o'quvchilar uchun uzoq sessiyalarda uyquga eslatma beriladi.
- **Hech qanday "dark pattern" bo'lmasin:** aldamchi tugmalar, chiqishni qiyinlashtirish, aybdor his qildiradigan matnlar, "ketsangiz yutuqlaringiz yo'qoladi" kabi bosim ishlatilmasin.
- Streak uzilsa — AI ustoz mehribon qoladi: "Hechqisi yo'q, bugundan qaytadan boshlaymiz!"

---

## 8. Ma'lumotlar bazasi (Prisma sxemasi — asosiy modellar)

`User`, `Profile` (jins, yosh, maqsad, qiziqishlar, nickname preference), `PlacementTest`, `PlacementAnswer`, `StudyPlan`, `StudyWeek`, `StudySession` (boshlanish/tugash, davomiyligi, tanaffuslar), `Subject`, `Topic`, `Lesson`, `Exercise`, `ExerciseAttempt`, `Mastery` (foydalanuvchi × mavzu), `ChatThread`, `ChatMessage`, `Badge`, `UserBadge`, `StreakLog`, `MockExam`, `MockExamResult`.

Barcha jadvallarda `createdAt/updatedAt`, kerakli indekslar, cascade qoidalari.

---

## 9. API endpointlar (asosiylari)

- `POST /api/auth/register`, NextAuth login
- `GET/PUT /api/profile`
- `POST /api/placement/start`, `POST /api/placement/answer`, `GET /api/placement/result`
- `GET /api/plan/today`, `GET /api/plan/week`, `POST /api/plan/regenerate`
- `POST /api/session/start`, `POST /api/session/heartbeat`, `POST /api/session/end`
- `POST /api/tutor/chat` (streaming)
- `GET /api/lessons/:id`, `POST /api/exercises/:id/attempt`
- `GET /api/progress`, `GET /api/badges`
- `POST /api/mock-exams/start`, `POST /api/mock-exams/submit`

Barcha endpointlarda: Zod validatsiya, auth tekshiruvi, rate limiting, xatolarni to'g'ri qaytarish.

---

## 10. O'quv kontenti

- Boshlang'ich kontentni **seed skriptlari** orqali yarat: kamida SAT Math, SAT Reading & Writing, IELTS 4 ta bo'lim, ingliz tili asoslari uchun mavzular ro'yxati va har mavzuga 5–10 ta namunaviy mashq.
- Qo'shimcha kontent oson qo'shilishi uchun **admin panel** (mavzu, dars, mashq qo'shish/tahrirlash).
- Qolgan kontentni AI generatsiya qilishi mumkin (mashq va misollar), lekin rasmiy test savollari mualliflik huquqiga rioya qilgan holda original bo'lsin.

---

## 11. Xavfsizlik va maxfiylik

- Parollar bcrypt/argon2 bilan; JWT/cookie xavfsiz sozlamalar; CSRF va XSS himoyasi.
- API kalitlar faqat serverda.
- Shaxsiy ma'lumotlar (ayniqsa voyaga yetmaganlar) minimal yig'iladi; "Hisobni va ma'lumotlarni o'chirish" funksiyasi bo'lsin.
- Maxfiylik siyosati va foydalanish shartlari sahifalari.

---

## 12. Ish tartibi (bosqichlar)

1. Loyiha skeleti, Docker, DB, Prisma sxema, auth.
2. Onboarding + shaxsiy savollar + placement test.
3. Dizayn tizimi va virtual sinfxona UI.
4. AI ustoz (streaming, system prompt, murojaat qoidalari, xotira).
5. O'quv rejasi generatori va kunlik sessiya oqimi, fokus rejimi, tanaffuslar.
6. Gamifikatsiya (XP, badge, streak), progress sahifalari.
7. Kontent seed + admin panel.
8. Mock imtihonlar.
9. Testlar, xatolarni tuzatish, performance, README va deploy yo'riqnomasi.

Har bosqich oxirida: `npm run build` va testlar xatosiz o'tishi shart. Oxirida `README.md` da ishga tushirish qadamlari, `.env.example` va foydalanuvchi qo'llanmasi bo'lsin.

**Muhim:** Topshiriqdagi 7-bo'lim (chiqish erkinligi va tanaffuslar) o'zgartirilmasin. Boshqa hamma narsa bo'yicha savol bo'lsa, eng yaxshi amaliyotni tanlab, tanlovingni README ga yoz.