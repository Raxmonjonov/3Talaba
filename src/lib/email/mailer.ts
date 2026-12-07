import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import {
  DEFAULT_COMPANY_EMAIL,
  getAppUrl,
  getLocalDataDir,
  getSupportEmail,
  isLocalFileStoreAllowed,
} from "@/lib/env";

export interface LessonStartedEmailPayload {
  toEmail: string;
  studentName: string;
  universityRank: number;
  universityName: string;
  directionTitle: string;
  dayNumber: number;
  windowLabel: string;
}

interface OutboxEmailEntry {
  toEmail: string;
  subject: string;
  sentVia: "smtp" | "resend" | "outbox-log";
  sentAt: string;
  meta?: Record<string, unknown>;
}

/** Foydalanuvchi kiritgan matnni (ism, telefon, izoh) email HTML ichiga xavfsiz joylash */
function esc(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function appendOutboxLog(entry: OutboxEmailEntry): Promise<void> {
  // Productionda xat mazmuni (foydalanuvchi email/ismi) diskka yozilmaydi
  if (!isLocalFileStoreAllowed()) return;
  try {
    const dir = getLocalDataDir();
    const filePath = path.join(dir, "outbox-emails.json");
    await mkdir(dir, { recursive: true });
    let list: OutboxEmailEntry[] = [];
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    list.unshift(entry);
    await writeFile(filePath, JSON.stringify(list.slice(0, 100), null, 2), "utf8");
  } catch {
    // ignore read-only fs
  }
}

async function sendRawMail(params: {
  toEmail: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  meta?: Record<string, unknown>;
}): Promise<{ ok: boolean; transport: "smtp" | "resend" | "outbox-log" }> {
  const supportEmail = getSupportEmail();
  const fromAddress =
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    `Flux Campus <${supportEmail}>`;

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const port = Number(process.env.SMTP_PORT ?? 465) || 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: fromAddress,
        to: params.toEmail,
        replyTo: params.replyTo || supportEmail,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      await appendOutboxLog({
        toEmail: params.toEmail,
        subject: params.subject,
        sentVia: "smtp",
        sentAt: new Date().toISOString(),
        meta: params.meta,
      });
      return { ok: true, transport: "smtp" };
    } catch (err) {
      console.warn("[mailer] SMTP send error:", err);
    }
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resendFrom =
        process.env.RESEND_FROM?.trim() || "Flux Campus <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: resendFrom,
          reply_to: params.replyTo || supportEmail,
          to: [params.toEmail],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      if (res.ok) {
        await appendOutboxLog({
          toEmail: params.toEmail,
          subject: params.subject,
          sentVia: "resend",
          sentAt: new Date().toISOString(),
          meta: params.meta,
        });
        return { ok: true, transport: "resend" };
      }
    } catch (err) {
      console.warn("[mailer] Resend error:", err);
    }
  }

  console.info(`[Flux Email -> ${params.toEmail}] "${params.subject}"`);
  await appendOutboxLog({
    toEmail: params.toEmail,
    subject: params.subject,
    sentVia: "outbox-log",
    sentAt: new Date().toISOString(),
    meta: params.meta,
  });
  return { ok: true, transport: "outbox-log" };
}

export async function sendLessonStartedEmail(
  payload: LessonStartedEmailPayload,
): Promise<{ ok: boolean; transport: "smtp" | "resend" | "outbox-log" }> {
  const appUrl = getAppUrl();
  const lessonUrl = `${appUrl}/dars`;
  const subject = `Dars boshlandi! · Flux (${payload.dayNumber}-kun, 2 soatlik AI dars)`;

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0b0b0c;color:#ffffff;padding:32px;border-radius:20px;max-width:560px;margin:0 auto;border:1px solid rgba(198,244,50,0.35);">
      <div style="display:inline-block;background:rgba(198,244,50,0.15);color:#c6f432;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.06em;">
        FLUX CAMPUS · DARS BOSHLANDI
      </div>
      <h1 style="margin:18px 0 10px;font-size:24px;color:#ffffff;">
        Salom, ${esc(payload.studentName)}! Darsingiz boshlandi.
      </h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#d4d4d8;">
        Bugungi <strong>2 soatlik</strong> jonli AI darsingiz ochildi. Belgilangan vaqt tugamasidan to'liq ekranli darsga kiring:
      </p>
      <div style="background:#121214;border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:16px;margin-bottom:22px;font-size:14px;color:#e4e4e7;">
        <div><strong>Universitet:</strong> #${esc(payload.universityRank)} ${esc(payload.universityName)}</div>
        <div style="margin-top:6px;"><strong>Yo'nalish:</strong> ${esc(payload.directionTitle)}</div>
        <div style="margin-top:6px;"><strong>Dars vaqti:</strong> ${esc(payload.windowLabel)} (2 soat)</div>
      </div>
      <a href="${lessonUrl}" style="display:inline-block;background:#c6f432;color:#0b0b0c;text-decoration:none;font-weight:800;font-size:15px;padding:14px 26px;border-radius:12px;">
        Darsga kirish →
      </a>
      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">
        Aloqa uchun: ${DEFAULT_COMPANY_EMAIL}
      </p>
    </div>
  `;

  const text = [
    `Salom, ${payload.studentName}!`,
    `Dars boshlandi! Bugungi 2 soatlik Flux AI darsingiz ochildi.`,
    `Universitet: #${payload.universityRank} ${payload.universityName}`,
    `Yo'nalish: ${payload.directionTitle}`,
    `Dars vaqti: ${payload.windowLabel} (2 soat)`,
    `Darsga kirish: ${lessonUrl}`,
    `Aloqa: ${DEFAULT_COMPANY_EMAIL}`,
  ].join("\n");

  return sendRawMail({
    toEmail: payload.toEmail,
    subject,
    html,
    text,
    meta: { type: "lesson-started", dayNumber: payload.dayNumber },
  });
}

export async function sendSubscriptionRenewalEmail(params: {
  toEmail: string;
  studentName: string;
  plan: "PRO" | "MAX";
  expiresAt: string;
}): Promise<{ ok: boolean; transport: "smtp" | "resend" | "outbox-log" }> {
  const renewUrl = `${getAppUrl()}/tolov${params.plan === "MAX" ? "?plan=MAX" : ""}`;
  const dateLabel = new Date(params.expiresAt).toLocaleDateString("uz-UZ", {
    timeZone: "Asia/Tashkent",
  });
  const subject = `${params.plan} obunangiz ${dateLabel} kuni tugaydi · Flux`;

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0b0b0c;color:#ffffff;padding:32px;border-radius:20px;max-width:560px;margin:0 auto;border:1px solid rgba(198,244,50,0.35);">
      <div style="display:inline-block;background:rgba(198,244,50,0.15);color:#c6f432;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.06em;">
        FLUX CAMPUS · OBUNA
      </div>
      <h1 style="margin:18px 0 10px;font-size:22px;color:#ffffff;">
        Salom, ${esc(params.studentName)}!
      </h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#d4d4d8;">
        <strong>${params.plan}</strong> obunangiz <strong>${esc(dateLabel)}</strong> kuni tugaydi.
        Shundan keyin darslar va AI ustoz bepul tarif cheklovlariga qaytadi.
        Hozir uzaytirsangiz, qolgan kunlaringiz yo'qolmaydi: yangi muddat ularning ustiga qo'shiladi.
      </p>
      <a href="${renewUrl}" style="display:inline-block;background:#c6f432;color:#0b0b0c;text-decoration:none;font-weight:800;font-size:15px;padding:14px 26px;border-radius:12px;">
        Obunani uzaytirish →
      </a>
      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">
        Savollar bo'lsa: ${DEFAULT_COMPANY_EMAIL}
      </p>
    </div>
  `;

  const text = [
    `Salom, ${params.studentName}!`,
    `${params.plan} obunangiz ${dateLabel} kuni tugaydi.`,
    `Hozir uzaytirsangiz, qolgan kunlaringiz yo'qolmaydi.`,
    `Uzaytirish: ${renewUrl}`,
    `Aloqa: ${DEFAULT_COMPANY_EMAIL}`,
  ].join("\n");

  return sendRawMail({
    toEmail: params.toEmail,
    subject,
    html,
    text,
    meta: { type: "subscription-renewal", plan: params.plan },
  });
}

/** Admin chekni ko'rib chiqqach foydalanuvchiga natijani xabar qiladi. */
export async function sendOrderDecisionEmail(params: {
  toEmail: string;
  studentName: string;
  plan: string;
  approved: boolean;
  expiresAt?: string | null;
}): Promise<{ ok: boolean; transport: "smtp" | "resend" | "outbox-log" }> {
  const appUrl = getAppUrl();
  const supportEmail = getSupportEmail();
  const planLabel = params.plan === "MAX" ? "MAX" : "PRO";
  const dateLabel = params.expiresAt
    ? new Date(params.expiresAt).toLocaleDateString("uz-UZ", { timeZone: "Asia/Tashkent" })
    : null;

  const subject = params.approved
    ? `To'lovingiz tasdiqlandi: ${planLabel} faol · Flux`
    : "To'lovingiz tasdiqlanmadi · Flux";
  const heading = params.approved
    ? `${planLabel} obunangiz faollashtirildi!`
    : "To'lov chekingiz tasdiqlanmadi";
  const body = params.approved
    ? `To'lovingiz tekshirildi va tasdiqlandi. Endi barcha darslar va AI ustoz ${planLabel} tarifi bo'yicha ochiq${
        dateLabel ? ` (${esc(dateLabel)} gacha)` : ""
      }.`
    : `Yuborgan chekingiz bo'yicha to'lovni tasdiqlay olmadik: summa, to'lov raqami yoki chek rasmi mos kelmadi. Agar pul yechilgan bo'lsa, chek bilan ${esc(supportEmail)} manziliga yozing, yoki to'lovni qaytadan yuboring.`;
  const ctaUrl = params.approved ? `${appUrl}/kabinet` : `${appUrl}/tolov${planLabel === "MAX" ? "?plan=MAX" : ""}`;
  const ctaLabel = params.approved ? "Kabinetga o'tish →" : "To'lovni qayta yuborish →";

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0b0b0c;color:#ffffff;padding:32px;border-radius:20px;max-width:560px;margin:0 auto;border:1px solid rgba(198,244,50,0.35);">
      <div style="display:inline-block;background:rgba(198,244,50,0.15);color:#c6f432;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.06em;">
        FLUX CAMPUS · TO'LOV
      </div>
      <h1 style="margin:18px 0 10px;font-size:22px;color:#ffffff;">
        Salom, ${esc(params.studentName)}! ${heading}
      </h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#d4d4d8;">${body}</p>
      <a href="${ctaUrl}" style="display:inline-block;background:#c6f432;color:#0b0b0c;text-decoration:none;font-weight:800;font-size:15px;padding:14px 26px;border-radius:12px;">
        ${ctaLabel}
      </a>
      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">
        Savollar bo'lsa: ${DEFAULT_COMPANY_EMAIL}
      </p>
    </div>
  `;

  const text = [
    `Salom, ${params.studentName}!`,
    heading,
    body.replace(/&amp;/g, "&"),
    `${ctaLabel.replace(" →", "")}: ${ctaUrl}`,
  ].join("\n");

  return sendRawMail({
    toEmail: params.toEmail,
    subject,
    html,
    text,
    meta: { type: params.approved ? "order-approved" : "order-rejected", plan: planLabel },
  });
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  studentName: string;
  resetUrl: string;
}): Promise<{ ok: boolean; transport: "smtp" | "resend" | "outbox-log" }> {
  const subject = "Parolni tiklash · Flux Campus";

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0b0b0c;color:#ffffff;padding:32px;border-radius:20px;max-width:560px;margin:0 auto;border:1px solid rgba(198,244,50,0.35);">
      <div style="display:inline-block;background:rgba(198,244,50,0.15);color:#c6f432;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.06em;">
        FLUX CAMPUS · XAVFSIZLIK
      </div>
      <h1 style="margin:18px 0 10px;font-size:22px;color:#ffffff;">
        Salom, ${esc(params.studentName)}!
      </h1>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#d4d4d8;">
        Hisobingiz parolini yangilash uchun so'rov qabul qilindi. Quyidagi tugmani bosib yangi parol o'rnating (havola 30 daqiqa amal qiladi):
      </p>
      <a href="${esc(params.resetUrl)}" style="display:inline-block;background:#c6f432;color:#0b0b0c;text-decoration:none;font-weight:800;font-size:15px;padding:14px 26px;border-radius:12px;">
        Yangi parol o'rnatish →
      </a>
      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">
        Yordam kerak bo'lsa: ${DEFAULT_COMPANY_EMAIL}
      </p>
    </div>
  `;

  const text = [
    `Salom, ${params.studentName}!`,
    `Flux Campus hisobingiz parolini yangilash havolasi (30 daqiqa amal qiladi):`,
    params.resetUrl,
    `Aloqa: ${DEFAULT_COMPANY_EMAIL}`,
  ].join("\n");

  return sendRawMail({
    toEmail: params.toEmail,
    subject,
    html,
    text,
    // Reset havolasini (amaldagi token) log fayliga yozmaymiz
    meta: { type: "password-reset" },
  });
}

export async function sendAdminOrderAlertEmail(params: {
  orderId: string;
  userName: string;
  userEmail: string;
  customerPhone?: string | null;
  amountUzs: number;
  billingCycle: string;
  provider: string;
  status: string;
  receiptNote?: string | null;
}): Promise<void> {
  const adminEmail = getSupportEmail();
  const adminUrl = `${getAppUrl()}/admin`;
  const formattedAmount = params.amountUzs.toLocaleString("ru-RU");
  const subject = `[Flux To'lov] ${formattedAmount} so'm · ${params.userName} (${params.provider.toUpperCase()})`;

  const cleanNote =
    params.receiptNote && params.receiptNote.includes("||IMG:")
      ? params.receiptNote.split("||IMG:")[0]?.trim() || "Skrinshot chek biriktirilgan"
      : params.receiptNote || "—";

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0b0b0c;color:#ffffff;padding:28px;border-radius:18px;max-width:560px;margin:0 auto;border:1px solid rgba(198,244,50,0.4);">
      <h2 style="margin:0 0 12px;color:#c6f432;">Yangi To'lov Buyurtmasi (#${esc(params.orderId)})</h2>
      <div style="background:#121214;border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:16px;font-size:14px;line-height:1.7;color:#e4e4e7;">
        <div><strong>Mijoz:</strong> ${esc(params.userName)} (${esc(params.userEmail)})</div>
        <div><strong>Telefon:</strong> ${esc(params.customerPhone || "—")}</div>
        <div><strong>Summa:</strong> ${formattedAmount} so'm (${esc(params.billingCycle)})</div>
        <div><strong>To'lov usuli:</strong> ${esc(params.provider.toUpperCase())}</div>
        <div><strong>Holati:</strong> ${esc(params.status)}</div>
        <div><strong>Chek / Izoh:</strong> ${esc(cleanNote)}</div>
      </div>
      <a href="${adminUrl}" style="display:inline-block;margin-top:18px;background:#c6f432;color:#0b0b0c;text-decoration:none;font-weight:800;font-size:14px;padding:12px 22px;border-radius:10px;">
        Admin panelda tasdiqlash (PRO yoqish) →
      </a>
    </div>
  `;

  const text = [
    `Yangi To'lov Buyurtmasi: #${params.orderId}`,
    `Mijoz: ${params.userName} (${params.userEmail})`,
    `Telefon: ${params.customerPhone || "—"}`,
    `Summa: ${formattedAmount} so'm`,
    `Usul: ${params.provider.toUpperCase()}`,
    `Chek/Izoh: ${cleanNote}`,
    `Admin panel: ${adminUrl}`,
  ].join("\n");

  await sendRawMail({
    toEmail: adminEmail,
    replyTo: params.userEmail,
    subject,
    html,
    text,
    meta: { type: "admin-order-alert", orderId: params.orderId },
  });
}
