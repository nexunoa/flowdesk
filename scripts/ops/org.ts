/**
 * お客さまの会社（組織）の管理。提供する側が、お客さま用の DB に対して手元から実行する。
 *
 *   npm run org -- list
 *   npm run org -- create --name "株式会社サンプル" --admin-email taro@example.co.jp --admin-name "山田 太郎" [--industry "建設業"] [--trial-days 14 | --until 2027-03-31 | --unlimited]
 *   npm run org -- set-end --org <組織ID> (--until 2027-03-31 | --days 30 | --unlimited)
 *   npm run org -- reset-password --email taro@example.co.jp
 *
 * 接続先は DATABASE_URL_UNPOOLED（無ければ DATABASE_URL）。デモ・見本の組織がある DB（公開デモの DB）では動かない
 * （お客さまのデータをデモと同じ DB に入れないため）。ローカルで試すときだけ --allow-demo-db を付ける。
 * 詳しくは docs/OPERATIONS.md。
 */
import { parseArgs } from "node:util";
import postgres from "postgres";
import { toPostgresJsUrl } from "../../src/lib/db/url";
import {
  createOrganization, endOfDayJst, isDemoDatabase, listOrganizations, resetPassword, setServiceEnd, trialEnd,
} from "../../src/lib/ops/organizations";

const fmt = (d: Date | null) => (d ? new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ") + "（日本時間）" : "期限なし");

function endFrom(v: { "trial-days"?: string; days?: string; until?: string; unlimited?: boolean }, fallbackDays: number | null): Date | null {
  if (v.unlimited) return null;
  if (v.until) return endOfDayJst(v.until);
  const raw = v["trial-days"] ?? v.days;
  if (raw !== undefined) {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 3660) throw new Error("日数は1以上の整数で指定してください");
    return trialEnd(n);
  }
  if (fallbackDays === null) throw new Error("--until / --days / --unlimited のどれかを指定してください");
  return trialEnd(fallbackDays);
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { values: v } = parseArgs({
    args: rest,
    options: {
      name: { type: "string" }, "admin-email": { type: "string" }, "admin-name": { type: "string" }, industry: { type: "string" },
      "trial-days": { type: "string" }, days: { type: "string" }, until: { type: "string" }, unlimited: { type: "boolean" },
      org: { type: "string" }, email: { type: "string" }, "allow-demo-db": { type: "boolean" },
    },
  });
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL（お客さま用の DB）を設定してください");
  const sql = postgres(toPostgresJsUrl(url), { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (!v["allow-demo-db"] && (await isDemoDatabase(sql))) {
      throw new Error("この DB にはデモ・見本の組織があります（公開デモの DB です）。お客さま用の DB を指定してください");
    }
    switch (command) {
      case "list": {
        const rows = await listOrganizations(sql);
        if (rows.length === 0) console.log("お客さまの組織はまだありません");
        for (const o of rows) console.log(`${o.id}  ${o.name}  期限：${fmt(o.service_ends_at)}  利用者 ${o.members}・顧客 ${o.customers}・問い合わせ ${o.inquiries}`);
        break;
      }
      case "create": {
        if (!v.name || !v["admin-email"] || !v["admin-name"]) throw new Error("--name・--admin-email・--admin-name を指定してください");
        const endsAt = endFrom(v, 14);
        const r = await createOrganization(sql, { name: v.name, adminEmail: v["admin-email"], adminName: v["admin-name"], industry: v.industry, serviceEndsAt: endsAt });
        console.log("組織を作りました");
        console.log(`  組織ID：${r.organizationId}`);
        console.log(`  利用期限：${fmt(endsAt)}`);
        console.log(`  管理者のメールアドレス：${v["admin-email"].trim().toLowerCase()}`);
        console.log(`  初期パスワード：${r.password}`);
        console.log("  ※ 初期パスワードはここでしか表示しません。お客さまに伝え、ログイン後に右上のメニュー →「パスワードの変更」で変えてもらってください");
        break;
      }
      case "set-end": {
        if (!v.org) throw new Error("--org（組織ID。list で確認できます）を指定してください");
        const endsAt = endFrom(v, null);
        const name = await setServiceEnd(sql, v.org, endsAt);
        console.log(`${name} の利用期限を ${fmt(endsAt)} にしました`);
        break;
      }
      case "reset-password": {
        if (!v.email) throw new Error("--email を指定してください");
        const password = await resetPassword(sql, v.email);
        console.log(`新しいパスワード：${password}`);
        console.log("※ ここでしか表示しません。本人に伝え、ログイン後に変えてもらってください");
        break;
      }
      default:
        console.log("使い方：npm run org -- list | create | set-end | reset-password（詳しくは scripts/ops/org.ts の先頭）");
        process.exitCode = command ? 1 : 0;
    }
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
