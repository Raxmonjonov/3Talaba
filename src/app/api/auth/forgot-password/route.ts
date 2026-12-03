import { NextResponse } from "next/server";
import { z } from "zod";
import { createPasswordResetRequest } from "@/lib/auth/session";
import { sendPasswordResetEmail } from "@/lib/email/mailer";
import { getAppUrl, isProduction } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const forgotSchema = z.object({
  email: z.string().trim().email("To'g'ri email manzil kiriting"),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit({
    key: `auth:forgot:${ip}`,
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Juda ko'p so'rov yuborildi. ${rl.retryAfterSec} soniyadan so'ng urinib ko'ring.`,
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ma'lumot formati xato" }, { status: 400 });
  }

  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Emailni tekshiring" },
      { status: 400 },
    );
  }

  const res = await createPasswordResetRequest(parsed.data.email);
  let devResetUrl: string | undefined;

  if (res.found && res.rawToken) {
    const resetUrl = `${getAppUrl()}/parolni-tiklash?token=${encodeURIComponent(res.rawToken)}`;
    const mailResult = await sendPasswordResetEmail({
      toEmail: parsed.data.email.trim().toLowerCase(),
      studentName: res.userName ?? "O'quvchi",
      resetUrl,
    });
    if (!isProduction() && mailResult.transport === "outbox-log") {
      devResetUrl = resetUrl;
    }
  }

  return NextResponse.json({
    ok: true,
    message:
      "Agar ushbu email tizimda mavjud bo'lsa, parolni tiklash havolasi pochtangizga yuborildi.",
    ...(devResetUrl ? { devResetUrl } : {}),
  });
}
