import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import {
  assertLocalFileStoreAllowed,
  isLocalFileStoreAllowed,
  isPostgresConfigured,
} from "@/lib/env";
import { sendLessonStartedEmail } from "@/lib/email/mailer";
import { notifyNewLeadTelegram } from "@/lib/notifications/telegram";
import {
  FREE_MAX_LESSON_DAY,
  getDailyVoiceLimitForPlan,
  getTashkentDateKey,
  isPaidPlan,
  type SubscriptionTier,
} from "@/lib/billing/plans";

export const LESSON_DURATION_MINUTES = 120; // 2 hours
export const LESSON_DURATION_MS = LESSON_DURATION_MINUTES * 60 * 1000;

export interface StoredApplicationRecord {
  id: string;
  userId?: string | null;
  userEmail?: string | null;
  fullName: string;
  phone: string;
  universityRank: number;
  universityName: string;
  country: string;
  gradeId: string;
  grade: string;
  directionId: string;
  directionTitle: string;
  completedModules: number;
  currentModuleIndex: number;
  currentDayNumber: number;
  dailySlotHour: number;
  lessonDurationMinutes: number;
  nextLessonStartAt: string;
  nextLessonEndAt: string;
  lastCompletedAt: string | null;
  lastNotifiedStartIso: string | null;
  questionsAsked: number;
  dailyQuestionsAsked: number;
  dailyQuestionsDate: string | null;
  completedTasks: number[];
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedEnrollmentStatus {
  enrollment: StoredApplicationRecord;
  isLessonOpenNow: boolean;
  requiresProUpgrade: boolean;
  remainingLessonSeconds: number;
  msUntilNextLesson: number;
  dailyVoiceQuestionsUsed: number;
  dailyVoiceQuestionsLimit: number;
  statusMessage: string;
  formattedWindowLabel: string;
}

let appColumnsEnsured = false;

async function ensureApplicationExtraColumns(): Promise<void> {
  if (appColumnsEnsured || !isPostgresConfigured()) return;
  try {
    await db.$executeRawUnsafe(
      `ALTER TABLE "AdmissionApplication" ADD COLUMN IF NOT EXISTS "dailyQuestionsAsked" INTEGER NOT NULL DEFAULT 0;`,
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "AdmissionApplication" ADD COLUMN IF NOT EXISTS "dailyQuestionsDate" TEXT;`,
    );
    await db.$executeRawUnsafe(
      `ALTER TABLE "AdmissionApplication" ADD COLUMN IF NOT EXISTS "completedTasksJson" TEXT NOT NULL DEFAULT '[]';`,
    );
    appColumnsEnsured = true;
  } catch {
    // fallback handles gracefully
  }
}

function parseCompletedTasks(raw: unknown): number[] {
  if (Array.isArray(raw)) {
    return raw
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n >= 0 && n < 20);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parseCompletedTasks(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Tizim o'quvchining sinfiga qarab kunlik 2 soatlik dars vaqtini AVTOMATIK belgilaydi
 * (o'quvchi o'zi vaqt tanlamaydi!).
 */
export function computeAutoSlotHour(gradeId: string): number {
  if (gradeId === "5-sinf" || gradeId === "6-sinf" || gradeId === "7-sinf") {
    return 17; // 17:00 - 19:00
  }
  if (gradeId === "litsey-bitiruvchi") {
    return 19; // 19:00 - 21:00
  }
  return 18; // 18:00 - 20:00 (8-11-sinflar uchun optimal kechki vaqt)
}

/**
 * Bugungi dars tugagandan keyin ERTANGI (yoki keyingi kunning) avto-belgilangan
 * 2 soatlik dars oynasini hisoblaydi (1 kunda faqat 1 marta!).
 */
// Dars soatlari Toshkent vaqtida (UTC+5, yozgi vaqt yo'q). Server odatda UTC da ishlaydi
// (Netlify), shuning uchun setHours/getHours kabi mahalliy-vaqt funksiyalaridan foydalanmaymiz.
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** `base` ning Toshkent sanasiga `dayOffset` kun qo'shib, o'sha kunning `hour`:00 (Toshkent) vaqti */
export function tashkentSlotStart(base: Date, dayOffset: number, hour: number): Date {
  const [y, m, d] = getTashkentDateKey(base).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + dayOffset, hour) - TASHKENT_OFFSET_MS);
}

export function computeNextDayWindow(
  fromDate: Date,
  slotHour: number,
): { start: Date; end: Date } {
  const nextStart = tashkentSlotStart(fromDate, 1, slotHour);
  const nextEnd = new Date(nextStart.getTime() + LESSON_DURATION_MS);
  return { start: nextStart, end: nextEnd };
}

/**
 * Agar avvalgi belgilangan 2 soatlik oyna o'tib ketgan bo'lsa,
 * eng yaqin navbatdagi kunlik 2 soatlik oynaga suradi.
 */
export function rollForwardExpiredWindowIfNeeded(
  record: StoredApplicationRecord,
  now: Date = new Date(),
): { updated: StoredApplicationRecord; changed: boolean } {
  const endMs = new Date(record.nextLessonEndAt).getTime();
  if (now.getTime() < endMs) {
    return { updated: record, changed: false };
  }

  const completedToday =
    record.lastCompletedAt &&
    getTashkentDateKey(new Date(record.lastCompletedAt)) === getTashkentDateKey(now);

  const candidateStart = tashkentSlotStart(now, 0, record.dailySlotHour);
  let candidateEnd = new Date(candidateStart.getTime() + LESSON_DURATION_MS);

  if (completedToday || now.getTime() >= candidateEnd.getTime()) {
    const tomorrow = computeNextDayWindow(now, record.dailySlotHour);
    candidateStart.setTime(tomorrow.start.getTime());
    candidateEnd = tomorrow.end;
  }

  return {
    changed: true,
    updated: {
      ...record,
      nextLessonStartAt: candidateStart.toISOString(),
      nextLessonEndAt: candidateEnd.toISOString(),
      updatedAt: now.toISOString(),
    },
  };
}

export function formatUzbekLessonWindow(startIso: string, endIso: string): string {
  // Toshkent vaqtiga siljitib, UTC getter'lari bilan o'qiymiz (server vaqt zonasidan mustaqil)
  const start = new Date(new Date(startIso).getTime() + TASHKENT_OFFSET_MS);
  const end = new Date(new Date(endIso).getTime() + TASHKENT_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  const months = [
    "yanvar",
    "fevral",
    "mart",
    "aprel",
    "may",
    "iyun",
    "iyul",
    "avgust",
    "sentyabr",
    "oktyabr",
    "noyabr",
    "dekabr",
  ];
  const datePart = `${start.getUTCDate()}-${months[start.getUTCMonth()] ?? ""}`;
  const timePart = `${pad(start.getUTCHours())}:${pad(start.getUTCMinutes())} – ${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}`;
  return `${datePart}, soat ${timePart}`;
}

export function evaluateEnrollmentStatus(
  rawRecord: StoredApplicationRecord,
  nowOrPlan: Date | SubscriptionTier = new Date(),
  maybePlan?: SubscriptionTier,
): EvaluatedEnrollmentStatus {
  const now = nowOrPlan instanceof Date ? nowOrPlan : new Date();
  const plan: SubscriptionTier =
    typeof nowOrPlan === "string" ? nowOrPlan : (maybePlan ?? "FREE");

  const { updated } = rollForwardExpiredWindowIfNeeded(rawRecord, now);
  const startMs = new Date(updated.nextLessonStartAt).getTime();
  const endMs = new Date(updated.nextLessonEndAt).getTime();
  const nowMs = now.getTime();

  const requiresProUpgrade =
    !isPaidPlan(plan) && updated.currentDayNumber > FREE_MAX_LESSON_DAY;

  const isWindowActive = nowMs >= startMs && nowMs < endMs;
  const isLessonOpenNow = isWindowActive && !requiresProUpgrade;
  const remainingLessonSeconds = isWindowActive
    ? Math.max(0, Math.floor((endMs - nowMs) / 1000))
    : 0;
  const msUntilNextLesson = isWindowActive ? 0 : Math.max(0, startMs - nowMs);

  const todayKey = getTashkentDateKey(now);
  const dailyVoiceQuestionsUsed =
    updated.dailyQuestionsDate === todayKey ? updated.dailyQuestionsAsked : 0;
  const dailyVoiceQuestionsLimit = getDailyVoiceLimitForPlan(plan);

  return {
    enrollment: updated,
    isLessonOpenNow,
    requiresProUpgrade,
    remainingLessonSeconds,
    msUntilNextLesson,
    dailyVoiceQuestionsUsed,
    dailyVoiceQuestionsLimit,
    statusMessage: requiresProUpgrade
      ? "Bepul tarifdagi 5 ta dars yakunlandi — barcha darslarni ochish uchun Pro ($5/oy) yoki Max ($960/yil) tarifini faollashtiring"
      : isLessonOpenNow
        ? "Dars boshlandi — 2 soatlik jonli AI dars ochiq"
        : "Keyingi darsga tayyorgarlik qiling",
    formattedWindowLabel: formatUzbekLessonWindow(
      updated.nextLessonStartAt,
      updated.nextLessonEndAt,
    ),
  };
}

// ── Storage Layer (Strictly 1 Enrollment per User!) ──

function hydrateLegacyRecord(
  raw: Partial<StoredApplicationRecord> & { completedTasksJson?: string },
): StoredApplicationRecord {
  const now = new Date();
  const gradeId = raw.gradeId || "8-sinf";
  const slotHour = raw.dailySlotHour ?? computeAutoSlotHour(gradeId);
  const completedModules = raw.completedModules ?? 0;

  const nextWindow =
    completedModules >= 7 && !raw.nextLessonStartAt
      ? computeNextDayWindow(now, slotHour)
      : {
          start: raw.nextLessonStartAt ? new Date(raw.nextLessonStartAt) : now,
          end: raw.nextLessonEndAt
            ? new Date(raw.nextLessonEndAt)
            : new Date(now.getTime() + LESSON_DURATION_MS),
        };

  return {
    id: raw.id || randomUUID(),
    userId: raw.userId ?? null,
    userEmail: raw.userEmail ?? null,
    fullName: raw.fullName || "O'quvchi",
    phone: raw.phone || "",
    universityRank: raw.universityRank || 1,
    universityName: raw.universityName || "Massachusetts Institute of Technology (MIT)",
    country: raw.country || "AQSH",
    gradeId,
    grade: raw.grade || "8-sinf",
    directionId: raw.directionId || "cs-ai",
    directionTitle: raw.directionTitle || "Dasturlash va Sun'iy Intellekt (IT & AI)",
    completedModules,
    currentModuleIndex:
      raw.currentModuleIndex ?? (completedModules >= 7 ? 0 : Math.min(6, completedModules)),
    currentDayNumber: raw.currentDayNumber ?? (completedModules >= 7 ? 2 : 1),
    dailySlotHour: slotHour,
    lessonDurationMinutes: LESSON_DURATION_MINUTES,
    nextLessonStartAt: nextWindow.start.toISOString(),
    nextLessonEndAt: nextWindow.end.toISOString(),
    lastCompletedAt:
      raw.lastCompletedAt ?? (completedModules >= 7 ? now.toISOString() : null),
    lastNotifiedStartIso: raw.lastNotifiedStartIso ?? null,
    questionsAsked: raw.questionsAsked ?? 0,
    dailyQuestionsAsked: raw.dailyQuestionsAsked ?? 0,
    dailyQuestionsDate: raw.dailyQuestionsDate ?? null,
    completedTasks: parseCompletedTasks(raw.completedTasks ?? raw.completedTasksJson),
    createdAt: raw.createdAt || now.toISOString(),
    updatedAt: raw.updatedAt || now.toISOString(),
  };
}

async function readAllFallbackRecords(): Promise<StoredApplicationRecord[]> {
  // Productionda fayldan o'qilmaydi: ma'lumot faqat PostgreSQL'da
  if (!isLocalFileStoreAllowed()) return [];
  try {
    const filePath = path.join(process.cwd(), "data", "applications.json");
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const byUser = new Map<string, StoredApplicationRecord>();
    const anonymous: StoredApplicationRecord[] = [];

    for (const item of parsed) {
      const hydrated = hydrateLegacyRecord(item);
      if (!hydrated.userId) {
        anonymous.push(hydrated);
        continue;
      }
      const existing = byUser.get(hydrated.userId);
      if (!existing || hydrated.completedModules > existing.completedModules) {
        byUser.set(hydrated.userId, hydrated);
      }
    }

    const deduped = [...byUser.values(), ...anonymous];
    if (deduped.length !== parsed.length) {
      await writeAllFallbackRecords(deduped);
    }
    return deduped;
  } catch {
    return [];
  }
}

async function writeAllFallbackRecords(records: StoredApplicationRecord[]): Promise<void> {
  assertLocalFileStoreAllowed("applications");
  const dir = path.join(process.cwd(), "data");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "applications.json"), JSON.stringify(records, null, 2), "utf8");
}

interface RawDbAppRow {
  id: string;
  userId: string | null;
  userEmail: string | null;
  fullName: string;
  phone: string;
  universityRank: number;
  universityName: string;
  country: string;
  gradeId: string;
  grade: string;
  directionId: string;
  directionTitle: string;
  completedModules: number;
  currentModuleIndex: number;
  currentDayNumber: number;
  dailySlotHour: number;
  lessonDurationMinutes: number;
  nextLessonStartAt: Date;
  nextLessonEndAt: Date;
  lastCompletedAt: Date | null;
  lastNotifiedStartIso: string | null;
  questionsAsked: number;
  dailyQuestionsAsked?: number;
  dailyQuestionsDate?: string | null;
  completedTasksJson?: string;
  createdAt: Date;
  updatedAt: Date;
}

function mapDbRowToRecord(r: RawDbAppRow): StoredApplicationRecord {
  return {
    id: r.id,
    userId: r.userId,
    userEmail: r.userEmail,
    fullName: r.fullName,
    phone: r.phone,
    universityRank: Number(r.universityRank),
    universityName: r.universityName,
    country: r.country,
    gradeId: r.gradeId,
    grade: r.grade,
    directionId: r.directionId,
    directionTitle: r.directionTitle,
    completedModules: Number(r.completedModules),
    currentModuleIndex: Number(r.currentModuleIndex),
    currentDayNumber: Number(r.currentDayNumber),
    dailySlotHour: Number(r.dailySlotHour),
    lessonDurationMinutes: Number(r.lessonDurationMinutes),
    nextLessonStartAt: new Date(r.nextLessonStartAt).toISOString(),
    nextLessonEndAt: new Date(r.nextLessonEndAt).toISOString(),
    lastCompletedAt: r.lastCompletedAt ? new Date(r.lastCompletedAt).toISOString() : null,
    lastNotifiedStartIso: r.lastNotifiedStartIso,
    questionsAsked: Number(r.questionsAsked),
    dailyQuestionsAsked: Number(r.dailyQuestionsAsked ?? 0),
    dailyQuestionsDate: r.dailyQuestionsDate ?? null,
    completedTasks: parseCompletedTasks(r.completedTasksJson),
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
  };
}

export async function getSingleUserEnrollment(
  userId: string,
): Promise<StoredApplicationRecord | null> {
  if (isPostgresConfigured()) {
    try {
      await ensureApplicationExtraColumns();
      const rows = await db.$queryRaw<RawDbAppRow[]>`
        SELECT * FROM "AdmissionApplication" WHERE "userId" = ${userId} LIMIT 1
      `;
      const row = rows[0];
      if (!row) return null;
      const mapped = mapDbRowToRecord(row);
      const { updated, changed } = rollForwardExpiredWindowIfNeeded(mapped);
      if (changed) {
        await db.admissionApplication.update({
          where: { id: row.id },
          data: {
            nextLessonStartAt: new Date(updated.nextLessonStartAt),
            nextLessonEndAt: new Date(updated.nextLessonEndAt),
          },
        });
      }
      return updated;
    } catch {
      // fallback below
    }
  }

  const all = await readAllFallbackRecords();
  const found = all.find((item) => item.userId === userId) ?? null;
  if (!found) return null;

  const { updated, changed } = rollForwardExpiredWindowIfNeeded(found);
  if (changed) {
    const nextList = all.map((r) => (r.id === updated.id ? updated : r));
    try {
      await writeAllFallbackRecords(nextList);
    } catch {
      // ignore
    }
  }
  return updated;
}

export async function enrollOrUpdateSingleTrack(params: {
  userId: string;
  userEmail: string;
  fullName: string;
  phone: string;
  universityRank: number;
  universityName: string;
  country: string;
  gradeId: string;
  grade: string;
  directionId: string;
  directionTitle: string;
  completedModules?: number;
  currentModuleIndex?: number;
  questionsAsked?: number;
  finishTodayLesson?: boolean;
}): Promise<{ storage: "postgresql" | "local-store"; application: StoredApplicationRecord }> {
  const now = new Date();
  const existing = await getSingleUserEnrollment(params.userId);
  const slotHour = existing?.dailySlotHour ?? computeAutoSlotHour(params.gradeId);

  if (existing) {
    // 1 kunda faqat 1 dars: oxirgi yakunlashdan 12 soat o'tmagan bo'lsa, takroriy
    // "darsni yakunlash" so'rovi kun raqamini qayta oshirmaydi.
    const lastDoneMs = existing.lastCompletedAt
      ? new Date(existing.lastCompletedAt).getTime()
      : 0;
    const canFinish =
      Boolean(params.finishTodayLesson) && now.getTime() - lastDoneMs >= 12 * 60 * 60 * 1000;
    params = { ...params, finishTodayLesson: canFinish };

    const nextSchedule = params.finishTodayLesson
      ? computeNextDayWindow(now, slotHour)
      : {
          start: new Date(existing.nextLessonStartAt),
          end: new Date(existing.nextLessonEndAt),
        };

    const updatedRecord: StoredApplicationRecord = {
      ...existing,
      userEmail: params.userEmail || existing.userEmail,
      fullName: params.fullName.trim() || existing.fullName,
      phone: params.phone.trim() || existing.phone,
      completedModules: Math.max(
        existing.completedModules,
        params.completedModules ?? existing.completedModules,
      ),
      currentModuleIndex: params.finishTodayLesson
        ? 0
        : (params.currentModuleIndex ?? existing.currentModuleIndex),
      currentDayNumber: params.finishTodayLesson
        ? existing.currentDayNumber + 1
        : existing.currentDayNumber,
      nextLessonStartAt: nextSchedule.start.toISOString(),
      nextLessonEndAt: nextSchedule.end.toISOString(),
      lastCompletedAt: params.finishTodayLesson
        ? now.toISOString()
        : existing.lastCompletedAt,
      questionsAsked: existing.questionsAsked + (params.questionsAsked ?? 0),
      updatedAt: now.toISOString(),
    };

    if (isPostgresConfigured()) {
      try {
        await ensureApplicationExtraColumns();
        await db.admissionApplication.update({
          where: { userId: params.userId },
          data: {
            userEmail: updatedRecord.userEmail,
            fullName: updatedRecord.fullName,
            phone: updatedRecord.phone,
            completedModules: updatedRecord.completedModules,
            currentModuleIndex: updatedRecord.currentModuleIndex,
            currentDayNumber: updatedRecord.currentDayNumber,
            nextLessonStartAt: new Date(updatedRecord.nextLessonStartAt),
            nextLessonEndAt: new Date(updatedRecord.nextLessonEndAt),
            lastCompletedAt: updatedRecord.lastCompletedAt
              ? new Date(updatedRecord.lastCompletedAt)
              : null,
            questionsAsked: updatedRecord.questionsAsked,
          },
        });
        const fresh = await getSingleUserEnrollment(params.userId);
        return { storage: "postgresql", application: fresh ?? updatedRecord };
      } catch {
        // fallback below
      }
    }

    const all = await readAllFallbackRecords();
    const nextList = all.map((r) => (r.userId === params.userId ? updatedRecord : r));
    try {
      await writeAllFallbackRecords(nextList);
    } catch {
      // ignore
    }
    return { storage: "local-store", application: updatedRecord };
  }

  // Brand-new single enrollment for this student!
  const window = params.finishTodayLesson
    ? computeNextDayWindow(now, slotHour)
    : {
        start: now,
        end: new Date(now.getTime() + LESSON_DURATION_MS),
      };

  const startIso = window.start.toISOString();
  const endIso = window.end.toISOString();
  const shouldNotifyImmediateStart = !params.finishTodayLesson && Boolean(params.userEmail);

  const createdRecord: StoredApplicationRecord = {
    id: randomUUID(),
    userId: params.userId,
    userEmail: params.userEmail,
    fullName: params.fullName.trim(),
    phone: params.phone.trim(),
    universityRank: params.universityRank,
    universityName: params.universityName,
    country: params.country,
    gradeId: params.gradeId,
    grade: params.grade,
    directionId: params.directionId,
    directionTitle: params.directionTitle,
    completedModules: params.completedModules ?? 0,
    currentModuleIndex: params.finishTodayLesson ? 0 : (params.currentModuleIndex ?? 0),
    currentDayNumber: params.finishTodayLesson ? 2 : 1,
    dailySlotHour: slotHour,
    lessonDurationMinutes: LESSON_DURATION_MINUTES,
    nextLessonStartAt: startIso,
    nextLessonEndAt: endIso,
    lastCompletedAt: params.finishTodayLesson ? now.toISOString() : null,
    lastNotifiedStartIso: shouldNotifyImmediateStart ? startIso : null,
    questionsAsked: params.questionsAsked ?? 0,
    dailyQuestionsAsked: 0,
    dailyQuestionsDate: getTashkentDateKey(now),
    completedTasks: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  // Notify sales/admin Telegram immediately on new student enrollment!
  void notifyNewLeadTelegram({
    fullName: createdRecord.fullName,
    phone: createdRecord.phone,
    email: params.userEmail,
    universityRank: createdRecord.universityRank,
    universityName: createdRecord.universityName,
    grade: createdRecord.grade,
    directionTitle: createdRecord.directionTitle,
  });

  if (shouldNotifyImmediateStart && params.userEmail) {
    void sendLessonStartedEmail({
      toEmail: params.userEmail,
      studentName: createdRecord.fullName,
      universityRank: createdRecord.universityRank,
      universityName: createdRecord.universityName,
      directionTitle: createdRecord.directionTitle,
      dayNumber: 1,
      windowLabel: formatUzbekLessonWindow(startIso, endIso),
    });
  }

  if (isPostgresConfigured()) {
    try {
      await ensureApplicationExtraColumns();
      const saved = await db.admissionApplication.create({
        data: {
          userId: createdRecord.userId,
          userEmail: createdRecord.userEmail,
          fullName: createdRecord.fullName,
          phone: createdRecord.phone,
          universityRank: createdRecord.universityRank,
          universityName: createdRecord.universityName,
          country: createdRecord.country,
          gradeId: createdRecord.gradeId,
          grade: createdRecord.grade,
          directionId: createdRecord.directionId,
          directionTitle: createdRecord.directionTitle,
          completedModules: createdRecord.completedModules,
          currentModuleIndex: createdRecord.currentModuleIndex,
          currentDayNumber: createdRecord.currentDayNumber,
          dailySlotHour: createdRecord.dailySlotHour,
          lessonDurationMinutes: createdRecord.lessonDurationMinutes,
          nextLessonStartAt: new Date(createdRecord.nextLessonStartAt),
          nextLessonEndAt: new Date(createdRecord.nextLessonEndAt),
          lastCompletedAt: createdRecord.lastCompletedAt
            ? new Date(createdRecord.lastCompletedAt)
            : null,
          lastNotifiedStartIso: createdRecord.lastNotifiedStartIso,
          questionsAsked: createdRecord.questionsAsked,
        },
      });
      return { storage: "postgresql", application: mapDbRowToRecord(saved) };
    } catch {
      // fallback below
    }
  }

  const all = await readAllFallbackRecords();
  const filtered = all.filter((r) => r.userId !== params.userId);
  filtered.unshift(createdRecord);
  try {
    await writeAllFallbackRecords(filtered);
  } catch {
    // ignore
  }
  return { storage: "local-store", application: createdRecord };
}

export async function updateLessonModuleProgress(params: {
  userId: string;
  currentModuleIndex?: number;
  completedModules?: number;
  completedTasks?: number[];
}): Promise<void> {
  const existing = await getSingleUserEnrollment(params.userId);
  if (!existing) return;

  const nextModuleIdx = params.currentModuleIndex ?? existing.currentModuleIndex;
  const nextCompleted =
    params.completedModules !== undefined
      ? Math.max(existing.completedModules, params.completedModules)
      : existing.completedModules;
  const nextTasks =
    params.completedTasks !== undefined
      ? Array.from(new Set(params.completedTasks.filter((n) => n >= 0 && n < 20))).sort(
          (a, b) => a - b,
        )
      : existing.completedTasks;
  const tasksJson = JSON.stringify(nextTasks);

  if (isPostgresConfigured()) {
    try {
      await ensureApplicationExtraColumns();
      await db.$executeRaw`
        UPDATE "AdmissionApplication"
        SET "currentModuleIndex" = ${nextModuleIdx},
            "completedModules" = ${nextCompleted},
            "completedTasksJson" = ${tasksJson},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "userId" = ${params.userId}
      `;
      return;
    } catch {
      // fallback below
    }
  }

  const all = await readAllFallbackRecords();
  const nextList = all.map((r) =>
    r.userId === params.userId
      ? {
          ...r,
          currentModuleIndex: nextModuleIdx,
          completedModules: nextCompleted,
          completedTasks: nextTasks,
          updatedAt: new Date().toISOString(),
        }
      : r,
  );
  try {
    await writeAllFallbackRecords(nextList);
  } catch {
    // ignore
  }
}

export async function consumeDailyVoiceQuestionQuota(params: {
  userId: string;
  plan: SubscriptionTier;
}): Promise<{ allowed: boolean; used: number; limit: number }> {
  const limit = getDailyVoiceLimitForPlan(params.plan);
  const todayKey = getTashkentDateKey();
  const existing = await getSingleUserEnrollment(params.userId);

  // If student hasn't submitted step 5 yet (first-time onboarding lesson), track via in-memory/cookie-safe default or allow up to limit
  if (!existing) {
    return { allowed: true, used: 1, limit };
  }

  const currentUsed =
    existing.dailyQuestionsDate === todayKey ? existing.dailyQuestionsAsked : 0;
  if (currentUsed >= limit) {
    return { allowed: false, used: currentUsed, limit };
  }

  const nextUsed = currentUsed + 1;

  if (isPostgresConfigured()) {
    try {
      await ensureApplicationExtraColumns();
      await db.$executeRaw`
        UPDATE "AdmissionApplication"
        SET "dailyQuestionsAsked" = ${nextUsed},
            "dailyQuestionsDate" = ${todayKey},
            "questionsAsked" = "questionsAsked" + 1,
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "userId" = ${params.userId}
      `;
      return { allowed: true, used: nextUsed, limit };
    } catch {
      // fallback
    }
  }

  const all = await readAllFallbackRecords();
  const nextList = all.map((r) =>
    r.userId === params.userId
      ? {
          ...r,
          dailyQuestionsAsked: nextUsed,
          dailyQuestionsDate: todayKey,
          questionsAsked: r.questionsAsked + 1,
          updatedAt: new Date().toISOString(),
        }
      : r,
  );
  try {
    await writeAllFallbackRecords(nextList);
  } catch {
    // ignore
  }
  return { allowed: true, used: nextUsed, limit };
}

export async function listAllEnrollmentsForAdmin(): Promise<StoredApplicationRecord[]> {
  if (isPostgresConfigured()) {
    try {
      await ensureApplicationExtraColumns();
      const rows = await db.$queryRaw<RawDbAppRow[]>`
        SELECT * FROM "AdmissionApplication" ORDER BY "createdAt" DESC LIMIT 300
      `;
      return rows.map(mapDbRowToRecord);
    } catch {
      // fallback
    }
  }

  const all = await readAllFallbackRecords();
  return all
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function dispatchDueLessonStartEmails(now: Date = new Date()): Promise<number> {
  let sentCount = 0;
  const nowMs = now.getTime();

  if (isPostgresConfigured()) {
    try {
      const dueRows = await db.admissionApplication.findMany({
        where: {
          userEmail: { not: null },
          nextLessonStartAt: { lte: now },
          nextLessonEndAt: { gt: now },
        },
        take: 50,
      });

      for (const row of dueRows) {
        const startIso = row.nextLessonStartAt.toISOString();
        if (row.lastNotifiedStartIso === startIso || !row.userEmail) continue;

        await sendLessonStartedEmail({
          toEmail: row.userEmail,
          studentName: row.fullName,
          universityRank: row.universityRank,
          universityName: row.universityName,
          directionTitle: row.directionTitle,
          dayNumber: row.currentDayNumber,
          windowLabel: formatUzbekLessonWindow(startIso, row.nextLessonEndAt.toISOString()),
        });

        await db.admissionApplication.update({
          where: { id: row.id },
          data: { lastNotifiedStartIso: startIso },
        });
        sentCount += 1;
      }
      return sentCount;
    } catch {
      // fallback below
    }
  }

  const all = await readAllFallbackRecords();
  let mutated = false;

  for (let i = 0; i < all.length; i++) {
    const rolled = rollForwardExpiredWindowIfNeeded(all[i]!, now);
    if (rolled.changed) {
      all[i] = rolled.updated;
      mutated = true;
    }
    const item = all[i]!;
    if (!item.userEmail) continue;

    const startMs = new Date(item.nextLessonStartAt).getTime();
    const endMs = new Date(item.nextLessonEndAt).getTime();
    if (nowMs >= startMs && nowMs < endMs && item.lastNotifiedStartIso !== item.nextLessonStartAt) {
      await sendLessonStartedEmail({
        toEmail: item.userEmail,
        studentName: item.fullName,
        universityRank: item.universityRank,
        universityName: item.universityName,
        directionTitle: item.directionTitle,
        dayNumber: item.currentDayNumber,
        windowLabel: formatUzbekLessonWindow(item.nextLessonStartAt, item.nextLessonEndAt),
      });
      all[i] = {
        ...item,
        lastNotifiedStartIso: item.nextLessonStartAt,
        updatedAt: now.toISOString(),
      };
      mutated = true;
      sentCount += 1;
    }
  }

  if (mutated) {
    try {
      await writeAllFallbackRecords(all);
    } catch {
      // ignore
    }
  }

  return sentCount;
}
