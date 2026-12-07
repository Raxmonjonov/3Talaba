import { NextResponse } from "next/server";
import { dispatchDueLessonStartEmails } from "@/lib/applications/store";
import { dispatchRenewalReminders } from "@/lib/billing/renewal-reminders";
import { isProduction } from "@/lib/env";
import { getCronSecret, isValidCronToken } from "@/lib/security/cron-token";

export const dynamic = "force-dynamic";

function isAuthorizedCron(req: Request): boolean {
  // Kalit umuman sozlanmagan bo'lsa (lokal dev) ochiq, productionda esa yopiq
  if (!getCronSecret()) {
    return !isProduction();
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const querySecret = new URL(req.url).searchParams.get("secret")?.trim() ?? "";
  return isValidCronToken(bearer || querySecret);
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
  }

  const sentCount = await dispatchDueLessonStartEmails();
  const renewalRemindersSent = await dispatchRenewalReminders();
  return NextResponse.json({
    ok: true,
    sentCount,
    renewalRemindersSent,
    checkedAt: new Date().toISOString(),
  });
}
