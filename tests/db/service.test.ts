import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyPassword } from "@/lib/password";
import { createOrganization, resetPassword, setServiceEnd } from "@/lib/ops/organizations";
import { runAsUser } from "@/lib/db/rls";
import { as, connect, createTenant, dropTenant, errorOf, type TestTenant } from "./helpers";

const sql = connect();
let demo: TestTenant;
let org: { organizationId: string; userId: string; password: string };
const email = `owner-${Date.now()}@service.example`;

beforeAll(async () => {
  demo = await createTenant(sql, 11);
  org = await createOrganization(sql, { name: "株式会社サービス試験", adminEmail: email, adminName: "管理 太郎", serviceEndsAt: new Date(Date.now() + 86_400_000) });
});
afterAll(async () => {
  await dropTenant(sql, demo);
  const users = await sql<{ user_id: string }[]>`select user_id from organization_members where organization_id = ${org.organizationId}`;
  await sql`delete from organizations where id = ${org.organizationId}`;
  await sql`delete from app_auth.users where id in ${sql(users.map((u) => u.user_id))}`;
  await sql.end();
});

const hash = "scrypt$32768$8$1$c2FsdA$aGFzaA";

describe("お客さまの組織の作成", () => {
  it("標準のステータス・経路・タグと、管理者が1人の組織ができる", async () => {
    const [o] = await sql`select (select count(*)::int from pipeline_stages where organization_id = ${org.organizationId}) stages,
      (select count(*)::int from inquiry_sources where organization_id = ${org.organizationId}) sources,
      (select count(*)::int from organization_members where organization_id = ${org.organizationId} and role = 'admin') admins,
      (select is_demo or is_showcase from organizations where id = ${org.organizationId}) demo`;
    expect(o).toMatchObject({ admins: 1, demo: false });
    expect(o.stages).toBeGreaterThan(3);
    expect(o.sources).toBeGreaterThan(3);
    const [u] = await sql<{ encrypted_password: string }[]>`select encrypted_password from app_auth.users where id = ${org.userId}`;
    expect(await verifyPassword(org.password, u.encrypted_password)).toBe(true);
  });

  it("同じメールアドレスでは作れない", async () => {
    expect(await errorOf(createOrganization(sql, { name: "別会社", adminEmail: email.toUpperCase(), adminName: "誰か", serviceEndsAt: null }))).toContain("既に登録");
  });

  it("利用期限を変えられる。デモの組織は対象外", async () => {
    await setServiceEnd(sql, org.organizationId, null);
    const [o] = await sql`select service_ends_at from organizations where id = ${org.organizationId}`;
    expect(o.service_ends_at).toBeNull();
    expect(await errorOf(setServiceEnd(sql, demo.orgId, null))).toContain("見つかりません");
  });

  it("管理者自身のパスワードを提供側で再設定すると、セッションも消える", async () => {
    await sql`insert into app_auth.sessions (token_hash, user_id, expires_at) values ('t-' || gen_random_uuid(), ${org.userId}, now() + interval '1 day')`;
    const pw = await resetPassword(sql, email);
    const [u] = await sql<{ encrypted_password: string }[]>`select encrypted_password from app_auth.users where id = ${org.userId}`;
    expect(await verifyPassword(pw, u.encrypted_password)).toBe(true);
    const [s] = await sql`select count(*)::int n from app_auth.sessions where user_id = ${org.userId}`;
    expect(s.n).toBe(0);
  });
});

describe("パスワードの変更・再設定（DB の関数）", () => {
  it("一般担当者・マネージャーは他人のパスワードを再設定できない", async () => {
    const target = org.userId;
    const asMember = runAsUser(sql, demo.staff.member, (tx) => tx`select public.admin_reset_member_password(${target}, ${hash})`, demo.orgId);
    expect(await errorOf(asMember)).toContain("管理者だけ");
  });

  it("管理者でも、他の組織の人やデモの組織では再設定できない", async () => {
    // デモ組織の管理者
    expect(await errorOf(as(sql, demo, demo.staff.admin, (tx) => tx`select public.admin_reset_member_password(${demo.staff.member}, ${hash})`))).toContain("デモ環境");
    // お客さまの組織の管理者が、別の組織の人を指定
    expect(await errorOf(runAsUser(sql, org.userId, (tx) => tx`select public.admin_reset_member_password(${demo.staff.member}, ${hash})`, org.organizationId))).toContain("見つかりません");
  });

  it("管理者は自分の組織のメンバーのパスワードを再設定でき、そのメンバーのセッションは消える", async () => {
    const [m] = await sql<{ id: string }[]>`insert into app_auth.users (email, encrypted_password) values (${`m-${Date.now()}@service.example`}, 'scrypt$x') returning id`;
    await sql`insert into profiles (id, display_name) values (${m.id}, '担当 次郎')`;
    await sql`insert into organization_members (organization_id, user_id, role) values (${org.organizationId}, ${m.id}, 'member')`;
    await sql`insert into app_auth.sessions (token_hash, user_id, expires_at) values ('m-' || gen_random_uuid(), ${m.id}, now() + interval '1 day')`;
    await runAsUser(sql, org.userId, (tx) => tx`select public.admin_reset_member_password(${m.id}, ${hash})`, org.organizationId);
    const [u] = await sql`select encrypted_password p, (select count(*)::int from app_auth.sessions where user_id = ${m.id}) n from app_auth.users where id = ${m.id}`;
    expect(u).toEqual({ p: hash, n: 0 });
  });

  it("自分のパスワードの変更：この端末のセッションだけ残る。デモ（匿名）の利用者は変えられない", async () => {
    await sql`insert into app_auth.sessions (token_hash, user_id, expires_at) values ('keep-me', ${org.userId}, now() + interval '1 day'), ('other', ${org.userId}, now() + interval '1 day')`;
    await runAsUser(sql, org.userId, (tx) => tx`select public.change_own_password(${hash}, 'keep-me')`, org.organizationId);
    const rows = await sql<{ token_hash: string }[]>`select token_hash from app_auth.sessions where user_id = ${org.userId}`;
    expect(rows.map((r) => r.token_hash)).toEqual(["keep-me"]);
    expect(await errorOf(as(sql, demo, demo.staff.admin, (tx) => tx`select public.change_own_password(${hash}, '')`))).toContain("デモ環境");
  });
});
