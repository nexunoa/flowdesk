import { asCurrentUser, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildExport, EXPORT_KINDS, type ExportKind } from "@/lib/data/export";
import { toCsv } from "@/lib/domain/csv";
import { toLocalDate } from "@/lib/domain/dates";
import { DEFAULT_PRIORITY_LABEL, ROLE_LABEL, STAGE_CATEGORY_LABEL, type OrgRole, type StageCategory } from "@/lib/domain/labels";
import { createZip, type ZipEntry } from "@/lib/domain/zip";

export const runtime = "nodejs";

const README = `FlowDesk の全データ（書き出した時点のもの）

・顧客／問い合わせ／案件／タスク／売上／対応履歴 … 絞り込みなしの全件の CSV（UTF-8・BOM 付き。Excel でそのまま開けます）
・メンバー.csv … 利用者の一覧（パスワードは含みません）
・設定.csv … 案件ステータス・問い合わせ経路・顧客タグ・会社の設定
`;

/**
 * 全データの書き出し（ZIP）。管理者のみ。
 * ご解約・お試し終了のときにデータをお返しできるよう、利用期間が終わっていても書き出せる。
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("ログインしてください", { status: 401 });
  if (user.role !== "admin") return new Response("全データの書き出しは管理者が行えます", { status: 403 });
  const pl = user.settings.priorityLabels ?? DEFAULT_PRIORITY_LABEL;

  const entries = await asCurrentUser(async (tx) => {
    const out: ZipEntry[] = [{ name: "はじめにお読みください.txt", data: README.replace(/\n/g, "\r\n") }];
    for (const kind of Object.keys(EXPORT_KINDS) as ExportKind[]) {
      const t = await buildExport(tx, kind, {}, pl);
      out.push({ name: `${EXPORT_KINDS[kind]}.csv`, data: toCsv(t.header, t.rows) });
    }
    const members = await tx<{ id: string; name: string; title: string | null; role: OrgRole; is_active: boolean; created_at: Date }[]>`
      select m.user_id id, p.display_name "name", p.title, m.role, m.is_active, m.created_at
        from organization_members m join profiles p on p.id = m.user_id order by m.created_at`;
    // メールアドレスは利用者の権限では読めない表にあるので、管理者であることを確かめたうえで、この組織のメンバーの分だけ読む
    const emails = new Map((await db()<{ id: string; email: string | null }[]>`
      select u.id, u.email from app_auth.users u join organization_members m on m.user_id = u.id
       where m.organization_id = ${user.organizationId}`).map((r) => [r.id, r.email]));
    out.push({
      name: "メンバー.csv",
      data: toCsv(["氏名", "役職", "メールアドレス", "役割", "状態", "登録日"], members.map((m) => [m.name, m.title, emails.get(m.id) ?? "", ROLE_LABEL[m.role], m.is_active ? "利用中" : "停止中", toLocalDate(m.created_at)])),
    });
    const stages = await tx<{ name: string; category: StageCategory; default_probability: number; board_column: string | null; is_active: boolean }[]>`
      select name, category, default_probability, board_column, is_active from pipeline_stages order by sort_order`;
    const sources = await tx<{ name: string; is_active: boolean }[]>`select name, is_active from inquiry_sources order by sort_order`;
    const tags = await tx<{ name: string }[]>`select name from customer_tags order by sort_order`;
    const s = user.settings;
    const rows: (string | number | null)[][] = [
      ["会社", "会社名", user.organizationName, ""],
      ["会社", "業種", s.industry, ""],
      ["アラート", "未対応の警告（時間）", s.unansweredHours, ""],
      ["アラート", "見積後のフォロー（日）", s.quoteFollowDays, ""],
      ["アラート", "接触なしの警告（日）", s.noContactDays, ""],
      ["種別", "問い合わせ種別", s.inquiryCategories.join("、"), ""],
      ["種別", "案件種別", s.dealTypes.join("、"), ""],
      ...stages.map((x) => ["案件ステータス", x.name, `${STAGE_CATEGORY_LABEL[x.category]}・確度${x.default_probability}%・列「${x.board_column ?? "表示しない"}」`, x.is_active ? "有効" : "無効"]),
      ...sources.map((x) => ["問い合わせ経路", x.name, "", x.is_active ? "有効" : "無効"]),
      ...tags.map((x) => ["顧客タグ", x.name, "", ""]),
    ];
    out.push({ name: "設定.csv", data: toCsv(["区分", "項目", "内容", "状態"], rows) });
    return out;
  }, { allowEnded: true });

  const stamp = toLocalDate(new Date()).replace(/-/g, "");
  const zip = createZip(entries);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="flowdesk_all_${stamp}.zip"; filename*=UTF-8''${encodeURIComponent(`FlowDesk_全データ_${stamp}.zip`)}`,
      "Cache-Control": "no-store",
    },
  });
}
