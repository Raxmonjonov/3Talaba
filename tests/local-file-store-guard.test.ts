import { afterEach, describe, expect, it, vi } from "vitest";
import { assertLocalFileStoreAllowed, isLocalFileStoreAllowed } from "@/lib/env";
import { authenticateUserAccount, registerUserAccount } from "@/lib/auth/session";

describe("local JSON file store guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows file storage in local development and tests", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NETLIFY", "");
    expect(isLocalFileStoreAllowed()).toBe(true);
    expect(() => assertLocalFileStoreAllowed("users")).not.toThrow();
  });

  it("forbids file storage in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isLocalFileStoreAllowed()).toBe(false);
    expect(() => assertLocalFileStoreAllowed("users")).toThrow(/DATABASE_URL/);
  });

  it("forbids file storage on serverless hosts such as Netlify", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NETLIFY", "true");
    expect(isLocalFileStoreAllowed()).toBe(false);
  });

  it("does not read data/*.json in production: lookups behave as 'not found'", async () => {
    // Avval dev rejimda faylga foydalanuvchi yozamiz...
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "");
    const email = `prod-read-${Date.now()}@flux.local`;
    const reg = await registerUserAccount({ name: "Read Guard", email, password: "ReadGuard123!" });
    expect(reg.ok).toBe(true);
    // ...productionda esa u fayldan o'qilmasligi kerak
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "x".repeat(64));
    const login = await authenticateUserAccount({ email, password: "ReadGuard123!" });
    expect(login.ok).toBe(false);
  });

  it("refuses to register a user into data/users.json in production without DATABASE_URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("AUTH_SECRET", "x".repeat(64));
    await expect(
      registerUserAccount({
        name: "Guard Test",
        email: `guard-${Date.now()}@flux.local`,
        password: "GuardTest123!",
      }),
    ).rejects.toThrow(/DATABASE_URL/);
  });
});
