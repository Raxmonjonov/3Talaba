import { describe, expect, it } from "vitest";
import { getCronSecret, isValidCronToken } from "@/lib/security/cron-token";

describe("cron token", () => {
  it("prefers an explicit CRON_SECRET", () => {
    const env = { CRON_SECRET: "explicit", AUTH_SECRET: "auth-secret-value" };
    expect(getCronSecret(env)).toBe("explicit");
    expect(isValidCronToken("explicit", env)).toBe(true);
  });

  it("derives a stable token from AUTH_SECRET when CRON_SECRET is missing", () => {
    const env = { AUTH_SECRET: "auth-secret-value" };
    const token = getCronSecret(env);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toContain("auth-secret-value");
    expect(isValidCronToken(token, env)).toBe(true);
    expect(isValidCronToken("wrong", env)).toBe(false);
  });

  it("has no token when nothing usable is configured", () => {
    expect(getCronSecret({})).toBe("");
    expect(getCronSecret({ AUTH_SECRET: "replace-with-something" })).toBe("");
    expect(isValidCronToken("", {})).toBe(false);
  });
});
