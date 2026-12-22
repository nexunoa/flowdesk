/**
 * お客さまの会社（組織）の作成と、利用期限・パスワードの管理（提供する側が使う。データベース所有者の接続で実行する）。
 * 使い方は scripts/ops/org.ts と docs/OPERATIONS.md。
 */
import { randomBytes } from "node:crypto";
import type { Sql } from "postgres";
import { hashPassword } from "../password";
import { SOURCES, STAGES, TAGS } from "../demo/master-data";

/** 初期パスワード（20文字。紛らわしい文字 0 O 1 l I を使わない） */
export function generatePassword(length = 20): string {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** 日本時間のその日の終わり（YYYY-MM-DD の 23:59:59.999 JST） */
export function endOfDayJst(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`日付は YYYY-MM-DD で指定してください：${date}`);
  const d = new Date(`${date}T23:59:59.999+09:00`);
  if (Number.isNaN(d.getTime())) throw new Error(`日付が正しくありません：${date}`);
  return d;
}

/** 今日から days 日間使える期限（今日を1日目として、days 日目の終わり。日本時間） */
export function trialEnd(days: number, now = new Date()): Date {
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const end = endOfDayJst(today);
  return new Date(end.getTime() + (days - 1) * 86_400_000);
}

/** デモ・見本の組織がある DB か（お客さまのデータを入れてはいけない DB） */
export async function isDemoDatabase(sql: Sql): Promise<boolean> {
  const [row] = await sql<{ n: number }[]>`select count(*)::int n from public.organizations where is_demo or is_showcase`;
  return row.n > 0;
}

export type CreateOrgInput = {
  name: string;
  adminEmail: string;
  adminName: string;
  industry?: string;
  /** 利用期限（null は期限なし） */
  serviceEndsAt: Date | null;
};

/**
 * 会社と最初の管理者を作る。案件ステータス・問い合わせ経路・顧客タグは標準のもの（あとで設定画面から変えられる）。
 * 管理者の初期パスワードを返す（ここでしか表示しないので、本人に伝えて最初に変えてもらう）。
 */
export async function createOrganization(sql: Sql, input: CreateOrgInput): Promise<{ organizationId: string; userId: string; password: string }> {
  const email = input.adminEmail.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`メールアドレスの形式が正しくありません：${input.adminEmail}`);
  const name = input.name.trim();
  if (!name || name.length > 100) throw new Error("会社名は1〜100文字で指定してください");
  const adminName = input.adminName.trim();
  if (!adminName || adminName.length > 50) throw new Error("管理者の氏名は1〜50文字で指定してください");
  const password = generatePassword();
  const hash = await hashPassword(password);
  return sql.begin(async (tx) => {
    const [exists] = await tx`select 1 from app_auth.users where lower(email) = ${email}`;
    if (exists) throw new Error(`このメールアドレスは既に登録されています：${email}`);
    const [org] = await tx<{ id: string }[]>`
      insert into public.organizations (name, service_ends_at) values (${name}, ${input.serviceEndsAt}) returning id`;
    await tx`insert into public.organization_settings ${tx({ organization_id: org.id, industry: input.industry?.trim() || "その他サービス業" })}`;
    for (const [i, s] of STAGES.entries()) {
      await tx`insert into public.pipeline_stages ${tx({
        organization_id: org.id, name: s.name, category: s.category, default_probability: s.probability, board_column: s.column,
        marks_quote_submitted: !!s.marksQuote, sort_order: i,
      })}`;
    }
    for (const [i, s] of SOURCES.entries()) await tx`insert into public.inquiry_sources ${tx({ organization_id: org.id, name: s.name, sort_order: i })}`;
    for (const [i, t] of TAGS.entries()) await tx`insert into public.customer_tags ${tx({ organization_id: org.id, name: t.name, color: t.color, sort_order: i })}`;
    const [user] = await tx<{ id: string }[]>`insert into app_auth.users (email, encrypted_password) values (${email}, ${hash}) returning id`;
    await tx`insert into public.profiles (id, display_name) values (${user.id}, ${adminName})`;
    await tx`insert into public.organization_members (organization_id, user_id, role) values (${org.id}, ${user.id}, 'admin')`;
    return { organizationId: org.id, userId: user.id, password };
  });
}

/** 利用期限を変える（null で期限なし）。デモ・見本の組織は対象外 */
export async function setServiceEnd(sql: Sql, organizationId: string, endsAt: Date | null): Promise<string> {
  const [row] = await sql<{ name: string }[]>`
    update public.organizations set service_ends_at = ${endsAt} where id = ${organizationId} and not is_demo and not is_showcase returning name`;
  if (!row) throw new Error(`組織が見つかりません：${organizationId}`);
  return row.name;
}

/** パスワードを再設定して、新しい初期パスワードを返す（管理者自身が忘れたとき）。その人のセッションはすべて消す */
export async function resetPassword(sql: Sql, email: string): Promise<string> {
  const password = generatePassword();
  const hash = await hashPassword(password);
  await sql.begin(async (tx) => {
    const [u] = await tx<{ id: string }[]>`
      update app_auth.users set encrypted_password = ${hash} where lower(email) = ${email.trim().toLowerCase()} and not is_anonymous returning id`;
    if (!u) throw new Error(`利用者が見つかりません：${email}`);
    await tx`delete from app_auth.sessions where user_id = ${u.id}`;
  });
  return password;
}

export type OrgSummary = { id: string; name: string; service_ends_at: Date | null; members: number; customers: number; inquiries: number; created_at: Date };

export async function listOrganizations(sql: Sql): Promise<OrgSummary[]> {
  return sql<OrgSummary[]>`
    select o.id, o.name, o.service_ends_at, o.created_at,
           (select count(*)::int from public.organization_members m where m.organization_id = o.id and m.is_active) members,
           (select count(*)::int from public.customers c where c.organization_id = o.id) customers,
           (select count(*)::int from public.inquiries i where i.organization_id = o.id) inquiries
      from public.organizations o where not o.is_demo and not o.is_showcase order by o.created_at`;
}
