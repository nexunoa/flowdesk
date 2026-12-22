import { appMode } from "../../src/lib/mode";

/** 公開環境に必要な環境変数の確認（足りないものを日本語で返す） */
export function checkProductionEnv(env: Record<string, string | undefined>): string[] {
  const errors: string[] = [];
  if (!env.DATABASE_URL) errors.push("DATABASE_URL：Vercel の Storage から Neon（Postgres）を接続するか、Supabase の接続文字列を設定してください");
  if (env.FLOWDESK_MODE && !["demo", "service"].includes(env.FLOWDESK_MODE)) {
    errors.push("FLOWDESK_MODE：demo（公開デモ）か service（お客さま用）のどちらかにしてください");
  }
  // 見本の組織はデモのときだけ作る
  if (appMode(env) === "demo") {
    const pw = env.SEED_LOGIN_PASSWORD ?? "";
    if (pw.length < 12) errors.push("SEED_LOGIN_PASSWORD：見本の組織のログイン用パスワード（12文字以上）を設定してください");
    else if (pw === "flowdesk-demo-2026") errors.push("SEED_LOGIN_PASSWORD：README に載っているローカル用の値は使えません");
  }
  if ((env.CRON_SECRET ?? "").length < 16) errors.push("CRON_SECRET：毎日の定期処理用の合言葉（16文字以上のランダムな文字列）を設定してください");
  return errors;
}
