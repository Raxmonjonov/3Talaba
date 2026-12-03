import { getCurrentUser, type SessionUser } from "@/lib/auth/session";

export type AdminAuthResult =
  | { ok: true; user: SessionUser }
  | { ok: false; status: 401 | 403; error: string };

export async function requireAdminUser(req?: Request): Promise<AdminAuthResult> {
  const user = await getCurrentUser(req);
  if (!user) {
    return { ok: false, status: 401, error: "Avval tizimga kiring" };
  }
  if (user.role !== "ADMIN") {
    return {
      ok: false,
      status: 403,
      error: "Ushbu bo'lim faqat administratorlar uchun ochiq",
    };
  }
  return { ok: true, user };
}
