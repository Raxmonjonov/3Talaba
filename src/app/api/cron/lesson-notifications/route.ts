import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispatchDueLessonStartEmails } from "@/lib/applications/store";
import { dispatchRenewalReminders } from "@/lib/billing/renewal-reminders";
import { isProduction } from "@/lib/env";

export const dynamic = "force-dynamic";

function isAuthorizedCron(req: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!configuredSecret) {
    return !isProduction();
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const querySecret = new URL(req.url).searchParams.get("secret")?.trim() ?? "";
  const provided = bearer || querySecret;
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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
