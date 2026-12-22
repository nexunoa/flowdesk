import { asCurrentUser, getCurrentUser } from "@/lib/auth";
import { buildExport, EXPORT_KINDS, type ExportKind } from "@/lib/data/export";
import { toLocalDate } from "@/lib/domain/dates";
import { toCsv } from "@/lib/domain/csv";
import { DEFAULT_PRIORITY_LABEL } from "@/lib/domain/labels";

/**
 * CSV 出力（UTF-8 BOM 付き・CRLF。Excel でそのまま開ける）。管理者・マネージャーのみ。
 * 一覧画面の絞り込み条件（URL）をそのまま引き継ぐ。セルの先頭が = + - @ のときは数式として実行されないようにする。
 * 全データをまとめて書き出すのは /api/export-all（管理者のみ）。
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!(kind in EXPORT_KINDS)) return new Response("Not Found", { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new Response("ログインしてください", { status: 401 });
  if (user.serviceEnded) return new Response("ご利用期間が終了しています", { status: 403 });
  if (!user.isManager) return new Response("CSV の出力は管理者・マネージャーが行えます", { status: 403 });
  const sp = Object.fromEntries(new URL(request.url).searchParams.entries());
  const pl = user.settings.priorityLabels ?? DEFAULT_PRIORITY_LABEL;

  const { header, rows } = await asCurrentUser((tx) => buildExport(tx, kind as ExportKind, sp, pl));

  const filename = `${EXPORT_KINDS[kind as ExportKind]}_${toLocalDate(new Date()).replace(/-/g, "")}.csv`;
  return new Response(toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
