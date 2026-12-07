import { getCronSecret } from "../../src/lib/security/cron-token";

/**
 * Netlify Scheduled Function: har 5 daqiqada cron endpointini chaqiradi
 * (dars boshlanishi xatlari va obunani uzaytirish eslatmalari).
 * Tashqi cron xizmati kerak emas. Kalit AUTH_SECRET'dan hosil qilinadi (yoki CRON_SECRET).
 */
export default async function handler(): Promise<Response> {
  const siteUrl = process.env.URL || process.env.NEXT_PUBLIC_APP_URL;
  const secret = getCronSecret();
  if (!siteUrl || !secret) {
    console.error("[scheduled-notifications] URL yoki AUTH_SECRET sozlanmagan");
    return new Response("not configured", { status: 500 });
  }

  const res = await fetch(`${siteUrl.replace(/\/$/, "")}/api/cron/lesson-notifications`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const body = await res.text();
  if (!res.ok) {
    console.error(`[scheduled-notifications] ${res.status}: ${body.slice(0, 200)}`);
  }
  return new Response(body, { status: res.status });
}

export const config = {
  schedule: "*/5 * * * *",
};
