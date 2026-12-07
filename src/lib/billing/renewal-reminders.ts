import { claimDueRenewalReminders, releaseRenewalReminder } from "@/lib/auth/session";
import { sendSubscriptionRenewalEmail } from "@/lib/email/mailer";

/** Obunasi yaqin kunlarda tugaydigan foydalanuvchilarga bir martalik email eslatma yuboradi. */
export async function dispatchRenewalReminders(nowMs: number = Date.now()): Promise<number> {
  const targets = await claimDueRenewalReminders(50, nowMs);
  let sent = 0;
  for (const t of targets) {
    try {
      const res = await sendSubscriptionRenewalEmail({
        toEmail: t.email,
        studentName: t.name,
        plan: t.plan,
        expiresAt: t.proExpiresAt,
      });
      if (res.ok) {
        sent += 1;
        continue;
      }
    } catch {
      // pastda belgini qaytaramiz
    }
    // Yuborilmadi: keyingi cron qayta urinishi uchun belgini olib tashlaymiz
    await releaseRenewalReminder(t.id);
  }
  return sent;
}
