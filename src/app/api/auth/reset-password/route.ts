import { NextResponse } from "next/server";
import { z } from "zod";
import { consumePasswordResetAndSetPassword } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const resetSchema = z.object({
  token: z.string().trim().min(16, "Tiklash kodi yaroqsiz"),
  password: z
    .string()
    .min(6, "Yangi parol kamida 6 ta belgidan iborat bo'lsin")
    .max(100, "Parol juda uzun"),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit({
    key: `auth:reset:${ip}`,
    limit: 8,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Juda ko'p urinish. Birozdan so'ng urinib ko'ring." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ma'lumot formati xato" }, { status: 400 });
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Ma'lumotlarni tekshiring" },
      { status: 400 },
    );
  }

  const result = await consumePasswordResetAndSetPassword({
    rawToken: parsed.data.token,
    newPassword: parsed.data.password,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, email: result.email });
}
