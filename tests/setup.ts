import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Har bir test fayli o'zining vaqtinchalik ma'lumot papkasida ishlaydi:
// test foydalanuvchilari, arizalari va xabar loglari loyihadagi data/ ga tushmaydi
// va test tugashi bilan o'chiriladi.
const testDataDir = mkdtempSync(path.join(os.tmpdir(), "flux-test-data-"));
process.env.FLUX_DATA_DIR = testDataDir;

afterAll(() => {
  rmSync(testDataDir, { recursive: true, force: true });
});
