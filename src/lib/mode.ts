/**
 * 動かし方（FLOWDESK_MODE）
 *   demo    … 公開デモ（既定）。「〜として体験」と見本の組織がある
 *   service … お客さま用。デモと見本の組織を作らず、メールアドレスとパスワードのログインだけにする
 * お客さま用は、デモとは別の Vercel プロジェクトと別のデータベースで動かす（docs/OPERATIONS.md）。
 */
export type AppMode = "demo" | "service";

export function appMode(env: Record<string, string | undefined> = process.env): AppMode {
  return env.FLOWDESK_MODE === "service" ? "service" : "demo";
}
