import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cron endpointi uchun kalit. CRON_SECRET berilgan bo'lsa o'sha ishlatiladi; aks holda
 * AUTH_SECRET'dan HMAC orqali hosil qilinadi, shunda Netlify scheduled function qo'shimcha
 * sozlamasiz ishlaydi. Bu fayl faqat node:crypto'ga bog'liq: uni netlify/functions ham import qiladi.
 */
export function getCronSecret(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.CRON_SECRET?.trim();
  if (explicit) return explicit;
  const authSecret = env.AUTH_SECRET?.trim() || env.NEXTAUTH_SECRET?.trim() || "";
  if (!authSecret || authSecret.startsWith("replace-with")) return "";
  return createHmac("sha256", authSecret).update("flux-cron-v1").digest("hex");
}

export function isValidCronToken(
  provided: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = getCronSecret(env);
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
