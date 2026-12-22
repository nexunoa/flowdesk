/**
 * Vercel でのビルドの前処理（package.json の vercel-build）。
 * 本番（VERCEL_ENV=production）のときだけ、環境変数の確認 → マイグレーション → 見本の組織の作り直し を行う。
 * お客さま用（FLOWDESK_MODE=service）では見本の組織を作らない。デモの DB につながっていたら公開を止める
 * （お客さまのデータとデモのデータが同じ DB に入らないように）。
 * プレビューでは DB を変更しない。
 */
import postgres from "postgres";
import { toPostgresJsUrl } from "../../src/lib/db/url";
import { migrate } from "../db/migrate";
import { seedShowcase } from "../../src/lib/demo/showcase";
import { appMode } from "../../src/lib/mode";
import { checkProductionEnv } from "./production-env";

async function main() {
  if (process.env.VERCEL_ENV !== "production") {
    console.log(`DB の準備：本番ではない（${process.env.VERCEL_ENV ?? "Vercel の外"}）ため、DB は変更しません`);
    return;
  }
  const errors = checkProductionEnv(process.env);
  if (errors.length > 0) {
    console.error("公開に必要な設定が足りません（Vercel の Settings → Environment Variables で設定し、Redeploy してください）：");
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  const url = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) as string;
  const sql = postgres(toPostgresJsUrl(url), { max: 1, prepare: false, onnotice: () => {} });
  try {
    if (appMode() === "service") {
      const [row] = await sql<{ n: number }[]>`select count(*)::int n from pg_tables where schemaname = 'public' and tablename = 'organizations'`;
      if (row.n > 0) {
        const [demo] = await sql<{ n: number }[]>`select count(*)::int n from public.organizations where is_demo or is_showcase`;
        if (demo.n > 0) {
          console.error("お客さま用（FLOWDESK_MODE=service）なのに、デモ用のデータがある DB につながっています。お客さま用の新しい DB を接続してください（docs/OPERATIONS.md）");
          process.exit(1);
        }
      }
      await migrate(sql);
    } else {
      await migrate(sql);
      await seedShowcase(sql, { password: process.env.SEED_LOGIN_PASSWORD as string });
    }
  } finally {
    await sql.end();
  }
  console.log("DB の準備ができました");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
