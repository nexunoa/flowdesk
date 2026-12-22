import { describe, expect, it } from "vitest";
import { endOfDayJst, generatePassword, trialEnd } from "@/lib/ops/organizations";
import { checkProductionEnv } from "../../scripts/deploy/production-env";

describe("お客さまの組織の管理", () => {
  it("期限は日本時間のその日の終わり", () => {
    expect(endOfDayJst("2027-03-31").toISOString()).toBe("2027-03-31T14:59:59.999Z");
    expect(() => endOfDayJst("2027/03/31")).toThrow();
  });

  it("14日のお試しは、今日を1日目として14日目の終わりまで（日本時間）", () => {
    // 2026-12-22 17:00 JST
    expect(trialEnd(14, new Date("2026-12-22T08:00:00Z")).toISOString()).toBe("2027-01-04T14:59:59.999Z");
    // 日本時間では翌日になっている時刻（2026-12-23 01:00 JST）
    expect(trialEnd(1, new Date("2026-12-22T16:00:00Z")).toISOString()).toBe("2026-12-23T14:59:59.999Z");
  });

  it("初期パスワードは20文字で、紛らわしい文字を含まない", () => {
    const pw = generatePassword();
    expect(pw).toHaveLength(20);
    expect(pw).not.toMatch(/[0O1lI]/);
  });
});

describe("公開に必要な環境変数", () => {
  const base = { DATABASE_URL: "postgres://x", CRON_SECRET: "x".repeat(16) };
  it("デモでは見本の組織のパスワードが必要", () => {
    expect(checkProductionEnv(base).join()).toContain("SEED_LOGIN_PASSWORD");
  });
  it("お客さま用（service）では見本の組織のパスワードはいらない", () => {
    expect(checkProductionEnv({ ...base, FLOWDESK_MODE: "service" })).toEqual([]);
  });
  it("FLOWDESK_MODE の書き間違いは止める", () => {
    expect(checkProductionEnv({ ...base, FLOWDESK_MODE: "servise", SEED_LOGIN_PASSWORD: "y".repeat(12) }).join()).toContain("FLOWDESK_MODE");
  });
});
