import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  getLocalDataDir,
  getTelegramConfig,
  isLocalFileStoreAllowed,
} from "@/lib/env";

interface TelegramOutboxItem {
  message: string;
  sentVia: "telegram-api" | "local-log";
  sentAt: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * receiptNote oxirida "||IMG:data:image/..." ko'rinishida ~1 MB base64 chek rasmi turadi.
 * Telegram xabari 4096 belgidan oshmasligi kerak, shuning uchun rasmni olib tashlaymiz.
 */
function stripReceiptImage(note: string): string {
  const idx = note.indexOf("||IMG:");
  if (idx === -1) return note.slice(0, 500);
  const text = note.slice(0, idx).trim();
  return `${text || "—"} (chek rasmi admin panelda)`.slice(0, 500);
}

async function appendTelegramOutbox(item: TelegramOutboxItem): Promise<void> {
  // Productionda xabar mazmuni (ariza/to'lov ma'lumotlari) diskka yozilmaydi
  if (!isLocalFileStoreAllowed()) return;
  try {
    const dir = getLocalDataDir();
    const filePath = path.join(dir, "outbox-telegram.json");
    await mkdir(dir, { recursive: true });
    let list: TelegramOutboxItem[] = [];
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    list.unshift(item);
    await writeFile(filePath, JSON.stringify(list.slice(0, 100), null, 2), "utf8");
  } catch {
    // ignore read-only serverless fs
  }
}

export async function sendTelegramAdminAlert(htmlLines: string[]): Promise<boolean> {
  const text = htmlLines.join("\n");
  const cfg = getTelegramConfig();

  if (cfg.enabled) {
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${cfg.botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: cfg.adminChatId,
            text,
            parse_mode: "HTML",
            disable_web_page_preview: true,
          }),
        },
      );
      if (res.ok) {
        await appendTelegramOutbox({
          message: text,
          sentVia: "telegram-api",
          sentAt: new Date().toISOString(),
        });
        return true;
      }
    } catch (err) {
      console.warn("[telegram] Admin alert failed:", err);
    }
  }

  await appendTelegramOutbox({
    message: text,
    sentVia: "local-log",
    sentAt: new Date().toISOString(),
  });
  return false;
}

export async function notifyNewLeadTelegram(params: {
  fullName: string;
  phone: string;
  email: string;
  universityRank: number;
  universityName: string;
  grade: string;
  directionTitle: string;
}): Promise<void> {
  await sendTelegramAdminAlert([
    `🔥 <b>YANGI O'QUVCHI ARIZASI (LEAD)</b>`,
    `👤 <b>Ism:</b> ${escapeHtml(params.fullName)}`,
    `📞 <b>Telefon:</b> <code>${escapeHtml(params.phone)}</code>`,
    `📧 <b>Email:</b> ${escapeHtml(params.email)}`,
    `🏛 <b>Maqsad:</b> #${params.universityRank} ${escapeHtml(params.universityName)}`,
    `🎓 <b>Sinf / Yo'nalish:</b> ${escapeHtml(params.grade)} · ${escapeHtml(params.directionTitle)}`,
  ]);
}

export async function notifyPaymentEventTelegram(params: {
  event: "PAID" | "PENDING_APPROVAL";
  orderId: string;
  userName: string;
  userEmail: string;
  customerPhone?: string | null;
  amountUzs: number;
  billingCycle: string;
  provider: string;
  receiptNote?: string | null;
}): Promise<void> {
  const formattedAmount = params.amountUzs.toLocaleString("ru-RU");
  const title =
    params.event === "PAID"
      ? `✅ <b>TO'LOV QABUL QILINDI — PRO YOQILDI!</b>`
      : `⏳ <b>YANGI TO'LOV SO'ROVI (TASDIQLASH KUTILMOQDA)</b>`;

  const lines = [
    title,
    `🧾 <b>Buyurtma:</b> <code>${escapeHtml(params.orderId)}</code>`,
    `👤 <b>Mijoz:</b> ${escapeHtml(params.userName)} (${escapeHtml(params.userEmail)})`,
    params.customerPhone
      ? `📞 <b>Telefon:</b> <code>${escapeHtml(params.customerPhone)}</code>`
      : "",
    `💳 <b>Summa:</b> <b>${formattedAmount} so'm</b> (${escapeHtml(params.billingCycle)})`,
    `🏦 <b>To'lov usuli:</b> ${escapeHtml(params.provider.toUpperCase())}`,
    params.receiptNote ? `📝 <b>Izoh/Chek:</b> ${escapeHtml(stripReceiptImage(params.receiptNote))}` : "",
  ].filter(Boolean);

  await sendTelegramAdminAlert(lines);
}
