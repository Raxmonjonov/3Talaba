import path from "node:path";

export const DEFAULT_COMPANY_EMAIL = "Flux_companiy@protonmail.com";

export function isPostgresConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim() ?? "";
  return url.startsWith("postgres://") || url.startsWith("postgresql://");
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.NETLIFY ||
      process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME,
  );
}

/**
 * Lokal zaxira ombori papkasi. Testlar FLUX_DATA_DIR orqali vaqtinchalik papka beradi,
 * shunda test yozuvlari loyihadagi data/ papkasiga hech qachon tushmaydi.
 */
export function getLocalDataDir(): string {
  return process.env.FLUX_DATA_DIR?.trim() || path.join(process.cwd(), "data");
}

/**
 * data/*.json zaxira ombori faqat lokal ishlab chiqish va testlar uchun.
 * Production yoki serverless muhitda foydalanuvchi ma'lumotlari faylga yozilmaydi:
 * ular faqat DATABASE_URL orqali ulangan PostgreSQL'da saqlanadi.
 */
export function isLocalFileStoreAllowed(): boolean {
  return !isProduction() && !isServerlessRuntime();
}

export function assertLocalFileStoreAllowed(storeName: string): void {
  if (!isLocalFileStoreAllowed()) {
    throw new Error(
      `[CONFIG] DATABASE_URL sozlanmagan: "${storeName}" ma'lumotlarini faylga yozish production muhitida taqiqlangan. PostgreSQL ulanishini DATABASE_URL muhit o'zgaruvchisi orqali bering.`,
    );
  }
}

export function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.URL?.trim() ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
}

export function getSupportEmail(): string {
  return process.env.SUPPORT_EMAIL?.trim() || DEFAULT_COMPANY_EMAIL;
}

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS?.trim() ?? "";
  const list = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const companyLower = DEFAULT_COMPANY_EMAIL.toLowerCase();
  if (!list.includes(companyLower)) {
    list.push(companyLower);
  }
  return list;
}

export interface PaymeConfig {
  enabled: boolean;
  merchantId: string;
  secretKey: string;
  testMode: boolean;
  checkoutBaseUrl: string;
}

export function getPaymeConfig(): PaymeConfig {
  const merchantId = process.env.PAYME_MERCHANT_ID?.trim() ?? "";
  const testMode =
    (process.env.PAYME_TEST_MODE?.trim().toLowerCase() ?? "false") === "true";
  const secretKey = testMode
    ? (process.env.PAYME_TEST_SECRET_KEY?.trim() ||
        process.env.PAYME_SECRET_KEY?.trim() ||
        "")
    : (process.env.PAYME_SECRET_KEY?.trim() ?? "");

  return {
    enabled: Boolean(merchantId && secretKey),
    merchantId,
    secretKey,
    testMode,
    checkoutBaseUrl: testMode
      ? "https://test.paycom.uz"
      : "https://checkout.paycom.uz",
  };
}

export interface ClickConfig {
  enabled: boolean;
  serviceId: string;
  merchantId: string;
  secretKey: string;
  merchantUserId: string;
}

export function getClickConfig(): ClickConfig {
  const serviceId = process.env.CLICK_SERVICE_ID?.trim() ?? "";
  const merchantId = process.env.CLICK_MERCHANT_ID?.trim() ?? "";
  const secretKey = process.env.CLICK_SECRET_KEY?.trim() ?? "";
  const merchantUserId = process.env.CLICK_MERCHANT_USER_ID?.trim() ?? "";

  return {
    enabled: Boolean(serviceId && merchantId && secretKey),
    serviceId,
    merchantId,
    secretKey,
    merchantUserId,
  };
}

export interface AtmosConfig {
  enabled: boolean;
  storeId: string;
  checkoutUrl: string;
}

export function getAtmosConfig(): AtmosConfig {
  const storeId = process.env.ATMOS_STORE_ID?.trim() ?? "";
  const checkoutUrl = process.env.ATMOS_CHECKOUT_URL?.trim() ?? "";
  return {
    enabled: Boolean(storeId && checkoutUrl),
    storeId,
    checkoutUrl,
  };
}

export interface ManualCardConfig {
  cardNumber: string;
  cardHolder: string;
  supportTelegram: string;
}

export function getManualCardConfig(): ManualCardConfig {
  return {
    cardNumber: process.env.MANUAL_CARD_NUMBER?.trim() ?? "",
    cardHolder: process.env.MANUAL_CARD_HOLDER?.trim() || "Flux Campus",
    supportTelegram:
      process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM?.trim() || "@flux_support_bot",
  };
}

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  adminChatId: string;
}

export function getTelegramConfig(): TelegramConfig {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() ?? "";
  return {
    enabled: Boolean(botToken && adminChatId),
    botToken,
    adminChatId,
  };
}
