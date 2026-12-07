import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import {
  assertLocalFileStoreAllowed,
  getAdminEmails,
  getLocalDataDir,
  isLocalFileStoreAllowed,
  isPostgresConfigured,
  isProduction,
} from "@/lib/env";
import type { BillingCycle, PaidPlanTier, SubscriptionTier } from "@/lib/billing/plans";
import { getCycleDurationDays } from "@/lib/billing/plans";
import {
  computeNextSubscription,
  isDueForRenewalReminder,
  RENEWAL_REMINDER_DAYS,
} from "@/lib/billing/subscription";

export const SESSION_COOKIE_NAME = "flux_session";
const LEGACY_SESSION_COOKIE_NAME = "3talab_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export type AccountRole = "STUDENT" | "ADMIN";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role?: AccountRole;
  plan?: SubscriptionTier;
  proExpiresAt?: string | null;
}

export interface FullUserProfile {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  plan: SubscriptionTier;
  billingCycle: BillingCycle | null;
  proExpiresAt: string | null;
  createdAt: string;
}

interface StoredFallbackUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role?: AccountRole;
  plan?: SubscriptionTier;
  billingCycle?: BillingCycle | null;
  proExpiresAt?: string | null;
  renewalReminderFor?: string | null;
  createdAt: string;
}

interface StoredResetToken {
  id: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

let userColumnsEnsured = false;

export async function ensureAuthExtraTables(): Promise<void> {
  if (userColumnsEnsured || !isPostgresConfigured()) return;
  try {
    await db.$executeRawUnsafe(
      `ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'MAX';`,
    );
  } catch {
    // ignore if enum already has MAX or before initial push
  }
  try {
    await db.$executeRawUnsafe(
      `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "billingCycle" TEXT;`,
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "proExpiresAt" TIMESTAMP(3);`,
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "renewalReminderFor" TIMESTAMP(3);`,
    );
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "email" TEXT NOT NULL,
        "tokenHash" TEXT NOT NULL UNIQUE,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "usedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    userColumnsEnsured = true;
  } catch {
    // Table may not exist yet before initial db push; fallback handles gracefully
  }
}

function getSecret(): string {
  const configured =
    process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim() || "";
  const isPlaceholder = !configured || configured.startsWith("replace-with");
  if (!isPlaceholder) {
    return configured;
  }
  if (isProduction()) {
    // Kodda ochiq turgan zaxira kalit bilan har kim istalgan foydalanuvchi (jumladan admin)
    // sessiyasini soxtalashtira oladi — shuning uchun productionda ishlashdan bosh tortamiz.
    throw new Error(
      "[SECURITY] AUTH_SECRET production muhitida sozlanmagan. Kuchli tasodifiy AUTH_SECRET qo'shing.",
    );
  }
  return "flux-v2-dev-only-secret-do-not-use-in-prod-2026";
}

export function isEmailConfiguredAdmin(email: string): boolean {
  const admins = getAdminEmails();
  return admins.includes(email.trim().toLowerCase());
}

export function resolveEffectivePlan(
  plan: string | null | undefined,
  proExpiresAt: Date | string | null | undefined,
): SubscriptionTier {
  if (plan !== "PRO" && plan !== "MAX") return "FREE";
  if (!proExpiresAt) return plan;
  const expMs = new Date(proExpiresAt).getTime();
  if (Number.isNaN(expMs)) return plan;
  return expMs > Date.now() ? plan : "FREE";
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return timingSafeEqual(derived, storedBuf);
}

export function createSessionToken(user: SessionUser): string {
  const payloadObj = {
    id: user.id,
    name: user.name,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      id?: string;
      name?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.id || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      id: parsed.id,
      name: parsed.name || "O'quvchi",
      email: parsed.email,
    };
  } catch {
    return null;
  }
}

export async function getUserProfileById(
  userId: string,
  fallbackEmail?: string,
): Promise<FullUserProfile | null> {
  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const rows = await db.$queryRaw<
        Array<{
          id: string;
          email: string;
          name: string | null;
          role: string;
          plan: string;
          billingCycle: string | null;
          proExpiresAt: Date | null;
          createdAt: Date;
        }>
      >`SELECT "id", "email", "name", "role"::text AS "role", "plan"::text AS "plan", "billingCycle", "proExpiresAt", "createdAt" FROM "User" WHERE "id" = ${userId} LIMIT 1`;

      const row = rows[0];
      if (row) {
        const effectiveRole: AccountRole =
          row.role === "ADMIN" || isEmailConfiguredAdmin(row.email) ? "ADMIN" : "STUDENT";
        const effectivePlan = resolveEffectivePlan(row.plan, row.proExpiresAt);
        return {
          id: row.id,
          name: row.name ?? "O'quvchi",
          email: row.email,
          role: effectiveRole,
          plan: effectivePlan,
          billingCycle: (row.billingCycle as BillingCycle | null) ?? null,
          proExpiresAt: row.proExpiresAt ? new Date(row.proExpiresAt).toISOString() : null,
          createdAt: new Date(row.createdAt).toISOString(),
        };
      }
    } catch {
      // fallback below
    }
  }

  const users = await readFallbackUsers();
  const found =
    users.find((u) => u.id === userId) ??
    (fallbackEmail
      ? users.find((u) => u.email.toLowerCase() === fallbackEmail.toLowerCase())
      : undefined);
  if (!found) return null;

  const effectiveRole: AccountRole =
    found.role === "ADMIN" || isEmailConfiguredAdmin(found.email) ? "ADMIN" : "STUDENT";
  const effectivePlan = resolveEffectivePlan(found.plan, found.proExpiresAt);
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    role: effectiveRole,
    plan: effectivePlan,
    billingCycle: found.billingCycle ?? null,
    proExpiresAt: found.proExpiresAt ?? null,
    createdAt: found.createdAt,
  };
}

function extractSessionCookieFromHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if ((name === SESSION_COOKIE_NAME || name === LEGACY_SESSION_COOKIE_NAME) && val) {
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

export async function getCurrentUser(req?: Request): Promise<SessionUser | null> {
  let raw: string | null | undefined = req
    ? extractSessionCookieFromHeader(req.headers.get("cookie"))
    : null;

  if (!raw) {
    try {
      const cookieStore = await cookies();
      raw =
        cookieStore.get(SESSION_COOKIE_NAME)?.value ??
        cookieStore.get(LEGACY_SESSION_COOKIE_NAME)?.value;
    } catch {
      raw = null;
    }
  }
  if (!raw) return null;
  const base = verifySessionToken(raw);
  if (!base) return null;

  const profile = await getUserProfileById(base.id, base.email);
  if (profile) {
    return {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      plan: profile.plan,
      proExpiresAt: profile.proExpiresAt,
    };
  }

  return {
    ...base,
    role: isEmailConfiguredAdmin(base.email) ? "ADMIN" : "STUDENT",
    plan: "FREE",
    proExpiresAt: null,
  };
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  };
}

// ── User Persistence (PostgreSQL Primary + Local JSON Fallback) ──

async function readFallbackUsers(): Promise<StoredFallbackUser[]> {
  // Productionda fayldan o'qilmaydi: ma'lumot faqat PostgreSQL'da
  if (!isLocalFileStoreAllowed()) return [];
  try {
    const filePath = path.join(getLocalDataDir(), "users.json");
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeFallbackUsers(users: StoredFallbackUser[]): Promise<void> {
  assertLocalFileStoreAllowed("users");
  const dir = getLocalDataDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "users.json"), JSON.stringify(users, null, 2), "utf8");
}

export async function registerUserAccount(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true; user: SessionUser } | { ok: false; error: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const passwordHash = hashPassword(params.password);
  const initialRole: AccountRole = isEmailConfiguredAdmin(normalizedEmail)
    ? "ADMIN"
    : "STUDENT";

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const existing = await db.user.findUnique({ where: { email: normalizedEmail } });
      if (existing) {
        return {
          ok: false,
          error: "Bu email allaqachon ro'yxatdan o'tgan. Kirish oynasidan foydalaning.",
        };
      }
      const created = await db.user.create({
        data: {
          name: cleanName,
          email: normalizedEmail,
          passwordHash,
          role: initialRole,
        },
      });
      return {
        ok: true,
        user: {
          id: created.id,
          name: created.name ?? cleanName,
          email: created.email,
          role: initialRole,
          plan: "FREE",
          proExpiresAt: null,
        },
      };
    } catch (err) {
      console.warn("[auth] PostgreSQL unavailable, using local fallback store:", err);
    }
  }

  const users = await readFallbackUsers();
  if (users.some((u) => u.email === normalizedEmail)) {
    return {
      ok: false,
      error: "Bu email allaqachon ro'yxatdan o'tgan. Kirish oynasidan foydalaning.",
    };
  }

  // First local user becomes ADMIN only if ADMIN_EMAILS matches; otherwise STUDENT
  const newUser: StoredFallbackUser = {
    id: randomUUID(),
    name: cleanName,
    email: normalizedEmail,
    passwordHash,
    role: initialRole,
    plan: "FREE",
    billingCycle: null,
    proExpiresAt: null,
    createdAt: new Date().toISOString(),
  };
  users.push(newUser);
  // Xatoni yutmaymiz: saqlanmagan foydalanuvchiga "muvaffaqiyatli" javob qaytmasligi kerak
  await writeFallbackUsers(users);

  return {
    ok: true,
    user: {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      role: initialRole,
      plan: "FREE",
      proExpiresAt: null,
    },
  };
}

export async function authenticateUserAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: SessionUser } | { ok: false; error: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const found = await db.user.findUnique({ where: { email: normalizedEmail } });
      if (!found || !found.passwordHash || !verifyPassword(params.password, found.passwordHash)) {
        return { ok: false, error: "Email yoki parol noto'g'ri kiritildi." };
      }
      const profile = await getUserProfileById(found.id, found.email);
      return {
        ok: true,
        user: {
          id: found.id,
          name: found.name ?? "O'quvchi",
          email: found.email,
          role: profile?.role ?? (found.role === "ADMIN" ? "ADMIN" : "STUDENT"),
          plan:
            profile?.plan ??
            (String(found.plan) === "MAX"
              ? "MAX"
              : String(found.plan) === "PRO"
                ? "PRO"
                : "FREE"),
          proExpiresAt: profile?.proExpiresAt ?? null,
        },
      };
    } catch (err) {
      console.warn("[auth] PostgreSQL login fallback:", err);
    }
  }

  const users = await readFallbackUsers();
  const found = users.find((u) => u.email === normalizedEmail);
  if (!found || !verifyPassword(params.password, found.passwordHash)) {
    return { ok: false, error: "Email yoki parol noto'g'ri kiritildi." };
  }

  return {
    ok: true,
    user: {
      id: found.id,
      name: found.name,
      email: found.email,
      role: found.role === "ADMIN" || isEmailConfiguredAdmin(found.email) ? "ADMIN" : "STUDENT",
      plan: resolveEffectivePlan(found.plan, found.proExpiresAt),
      proExpiresAt: found.proExpiresAt ?? null,
    },
  };
}

// ── Subscription & Role Updates (Used by Payme / Click / Admin) ──

export async function activateUserProSubscription(params: {
  userId: string;
  billingCycle: BillingCycle;
  plan?: PaidPlanTier;
}): Promise<FullUserProfile | null> {
  const existing = await getUserProfileById(params.userId);
  // Qolgan muddat kuymaydi: uzaytirishda ham, PRO → MAX o'tishda ham o'tkaziladi
  const { plan: targetPlan, expiresAt: nextExpiresAt } = computeNextSubscription({
    currentPlan: existing?.plan,
    currentExpiresAt: existing?.proExpiresAt,
    purchasedPlan: params.plan === "MAX" ? "MAX" : "PRO",
    purchasedDays: getCycleDurationDays(params.billingCycle),
  });

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      await db.$executeRaw`
        UPDATE "User"
        SET "plan" = ${targetPlan}::"SubscriptionPlan",
            "billingCycle" = ${params.billingCycle},
            "proExpiresAt" = ${nextExpiresAt},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${params.userId}
      `;
      return getUserProfileById(params.userId);
    } catch {
      // fallback below
    }
  }

  const users = await readFallbackUsers();
  const idx = users.findIndex((u) => u.id === params.userId);
  if (idx >= 0) {
    users[idx] = {
      ...users[idx]!,
      plan: targetPlan,
      billingCycle: params.billingCycle,
      proExpiresAt: nextExpiresAt.toISOString(),
    };
    try {
      await writeFallbackUsers(users);
    } catch {
      // ignore
    }
  }
  return getUserProfileById(params.userId);
}

// ── Renewal reminders ──

export interface RenewalReminderTarget {
  id: string;
  name: string;
  email: string;
  plan: PaidPlanTier;
  proExpiresAt: string;
}

/**
 * Eslatma kerak bo'lgan foydalanuvchilarni yuborishdan OLDIN "yuborildi" deb belgilab oladi.
 * Shunda bir vaqtda ishlagan ikki cron so'rovi bitta odamga ikki marta xat jo'natmaydi.
 * Yuborish muvaffaqiyatsiz bo'lsa releaseRenewalReminder belgini qaytarib oladi.
 */
export async function claimDueRenewalReminders(
  limit = 50,
  nowMs: number = Date.now(),
): Promise<RenewalReminderTarget[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const now = new Date(nowMs);
      const windowEnd = new Date(nowMs + RENEWAL_REMINDER_DAYS * 24 * 60 * 60 * 1000);
      const rows = await db.$queryRaw<
        Array<{ id: string; name: string | null; email: string; plan: string; proExpiresAt: Date }>
      >`
        UPDATE "User"
        SET "renewalReminderFor" = "proExpiresAt"
        WHERE "id" IN (
          SELECT "id" FROM "User"
          WHERE "plan"::text IN ('PRO', 'MAX')
            AND "proExpiresAt" > ${now}
            AND "proExpiresAt" <= ${windowEnd}
            AND ("renewalReminderFor" IS NULL OR "renewalReminderFor" <> "proExpiresAt")
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        RETURNING "id", "name", "email", "plan"::text AS "plan", "proExpiresAt"
      `;
      return rows.map((r) => ({
        id: r.id,
        name: r.name ?? "O'quvchi",
        email: r.email,
        plan: r.plan === "MAX" ? "MAX" : "PRO",
        proExpiresAt: new Date(r.proExpiresAt).toISOString(),
      }));
    } catch {
      return [];
    }
  }

  const users = await readFallbackUsers();
  const claimed: RenewalReminderTarget[] = [];
  for (const u of users) {
    if (claimed.length >= limit) break;
    if (
      !isDueForRenewalReminder({
        storedPlan: u.plan,
        proExpiresAt: u.proExpiresAt,
        renewalReminderFor: u.renewalReminderFor,
        nowMs,
      })
    ) {
      continue;
    }
    u.renewalReminderFor = u.proExpiresAt!;
    claimed.push({
      id: u.id,
      name: u.name,
      email: u.email,
      plan: u.plan === "MAX" ? "MAX" : "PRO",
      proExpiresAt: u.proExpiresAt!,
    });
  }
  if (claimed.length > 0) {
    try {
      await writeFallbackUsers(users);
    } catch {
      return [];
    }
  }
  return claimed;
}

export async function releaseRenewalReminder(userId: string): Promise<void> {
  if (isPostgresConfigured()) {
    try {
      await db.$executeRaw`UPDATE "User" SET "renewalReminderFor" = NULL WHERE "id" = ${userId}`;
    } catch {
      // ignore
    }
    return;
  }
  const users = await readFallbackUsers();
  const found = users.find((u) => u.id === userId);
  if (!found) return;
  found.renewalReminderFor = null;
  try {
    await writeFallbackUsers(users);
  } catch {
    // ignore
  }
}

export async function setUserPlanAndRoleByAdmin(params: {
  userId: string;
  plan?: SubscriptionTier;
  role?: AccountRole;
  durationDays?: number;
}): Promise<FullUserProfile | null> {
  const proExpiresAt =
    params.plan === "PRO" || params.plan === "MAX"
      ? new Date(Date.now() + (params.durationDays ?? 30) * 24 * 60 * 60 * 1000)
      : params.plan === "FREE"
        ? null
        : undefined;

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      if (params.plan) {
        await db.$executeRaw`
          UPDATE "User"
          SET "plan" = ${params.plan}::"SubscriptionPlan",
              "proExpiresAt" = ${proExpiresAt ?? null},
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = ${params.userId}
        `;
      }
      if (params.role) {
        await db.user.update({
          where: { id: params.userId },
          data: { role: params.role },
        });
      }
      return getUserProfileById(params.userId);
    } catch {
      // fallback below
    }
  }

  const users = await readFallbackUsers();
  const idx = users.findIndex((u) => u.id === params.userId);
  if (idx >= 0) {
    const cur = users[idx]!;
    users[idx] = {
      ...cur,
      plan: params.plan ?? cur.plan ?? "FREE",
      role: params.role ?? cur.role ?? "STUDENT",
      proExpiresAt:
        proExpiresAt === undefined
          ? (cur.proExpiresAt ?? null)
          : proExpiresAt
            ? proExpiresAt.toISOString()
            : null,
    };
    try {
      await writeFallbackUsers(users);
    } catch {
      // ignore
    }
  }
  return getUserProfileById(params.userId);
}

export async function listAllUsersForAdmin(): Promise<FullUserProfile[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const rows = await db.$queryRaw<
        Array<{
          id: string;
          email: string;
          name: string | null;
          role: string;
          plan: string;
          billingCycle: string | null;
          proExpiresAt: Date | null;
          createdAt: Date;
        }>
      >`SELECT "id", "email", "name", "role"::text AS "role", "plan"::text AS "plan", "billingCycle", "proExpiresAt", "createdAt" FROM "User" ORDER BY "createdAt" DESC LIMIT 300`;

      return rows.map((r) => ({
        id: r.id,
        name: r.name ?? "O'quvchi",
        email: r.email,
        role: r.role === "ADMIN" || isEmailConfiguredAdmin(r.email) ? "ADMIN" : "STUDENT",
        plan: resolveEffectivePlan(r.plan, r.proExpiresAt),
        billingCycle: (r.billingCycle as BillingCycle | null) ?? null,
        proExpiresAt: r.proExpiresAt ? new Date(r.proExpiresAt).toISOString() : null,
        createdAt: new Date(r.createdAt).toISOString(),
      }));
    } catch {
      // fallback below
    }
  }

  const users = await readFallbackUsers();
  return users
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role === "ADMIN" || isEmailConfiguredAdmin(u.email) ? "ADMIN" : "STUDENT",
      plan: resolveEffectivePlan(u.plan, u.proExpiresAt),
      billingCycle: u.billingCycle ?? null,
      proExpiresAt: u.proExpiresAt ?? null,
      createdAt: u.createdAt,
    }));
}

// ── Password Reset Flow ──

async function readFallbackResetTokens(): Promise<StoredResetToken[]> {
  // Productionda fayldan o'qilmaydi: ma'lumot faqat PostgreSQL'da
  if (!isLocalFileStoreAllowed()) return [];
  try {
    const raw = await readFile(path.join(getLocalDataDir(), "reset-tokens.json"), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeFallbackResetTokens(list: StoredResetToken[]): Promise<void> {
  assertLocalFileStoreAllowed("reset-tokens");
  const dir = getLocalDataDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "reset-tokens.json"), JSON.stringify(list, null, 2), "utf8");
}

function hashResetToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function createPasswordResetRequest(
  rawEmail: string,
): Promise<{ found: boolean; rawToken?: string; userName?: string }> {
  const email = rawEmail.trim().toLowerCase();
  const rawToken = randomBytes(24).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const user = await db.user.findUnique({ where: { email } });
      if (!user) return { found: false };
      await db.$executeRaw`
        INSERT INTO "PasswordResetToken" ("id", "email", "tokenHash", "expiresAt", "createdAt")
        VALUES (${randomUUID()}, ${email}, ${tokenHash}, ${expiresAt}, CURRENT_TIMESTAMP)
      `;
      return { found: true, rawToken, userName: user.name ?? "O'quvchi" };
    } catch {
      // fallback below
    }
  }

  const users = await readFallbackUsers();
  const found = users.find((u) => u.email === email);
  if (!found) return { found: false };

  const tokens = await readFallbackResetTokens();
  tokens.unshift({
    id: randomUUID(),
    email,
    tokenHash,
    expiresAt: expiresAt.toISOString(),
    usedAt: null,
    createdAt: new Date().toISOString(),
  });
  try {
    await writeFallbackResetTokens(tokens.slice(0, 200));
  } catch {
    // ignore
  }
  return { found: true, rawToken, userName: found.name };
}

export async function consumePasswordResetAndSetPassword(params: {
  rawToken: string;
  newPassword: string;
}): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const tokenHash = hashResetToken(params.rawToken.trim());
  const newPasswordHash = hashPassword(params.newPassword);

  if (isPostgresConfigured()) {
    try {
      await ensureAuthExtraTables();
      const rows = await db.$queryRaw<
        Array<{ id: string; email: string; expiresAt: Date; usedAt: Date | null }>
      >`SELECT "id", "email", "expiresAt", "usedAt" FROM "PasswordResetToken" WHERE "tokenHash" = ${tokenHash} LIMIT 1`;
      const row = rows[0];
      if (!row || row.usedAt || new Date(row.expiresAt).getTime() < Date.now()) {
        return {
          ok: false,
          error: "Tiklash havolasi eskirgan yoki noto'g'ri. Qaytadan so'rov yuboring.",
        };
      }

      await db.user.update({
        where: { email: row.email },
        data: { passwordHash: newPasswordHash },
      });
      await db.$executeRaw`
        UPDATE "PasswordResetToken" SET "usedAt" = CURRENT_TIMESTAMP WHERE "id" = ${row.id}
      `;
      return { ok: true, email: row.email };
    } catch {
      // fallback below
    }
  }

  const tokens = await readFallbackResetTokens();
  const tIdx = tokens.findIndex((t) => t.tokenHash === tokenHash);
  const token = tIdx >= 0 ? tokens[tIdx] : undefined;
  if (!token || token.usedAt || new Date(token.expiresAt).getTime() < Date.now()) {
    return {
      ok: false,
      error: "Tiklash havolasi eskirgan yoki noto'g'ri. Qaytadan so'rov yuboring.",
    };
  }

  const users = await readFallbackUsers();
  const uIdx = users.findIndex((u) => u.email === token.email);
  if (uIdx < 0) {
    return { ok: false, error: "Foydalanuvchi topilmadi." };
  }

  users[uIdx] = { ...users[uIdx]!, passwordHash: newPasswordHash };
  tokens[tIdx] = { ...token, usedAt: new Date().toISOString() };
  try {
    await writeFallbackUsers(users);
    await writeFallbackResetTokens(tokens);
  } catch {
    // ignore
  }
  return { ok: true, email: token.email };
}
