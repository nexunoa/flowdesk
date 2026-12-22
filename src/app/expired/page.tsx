import { redirect } from "next/navigation";
import { Download, LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { signOut } from "@/lib/actions/session";
import { formatDate } from "@/lib/format";

export const metadata = { title: "ご利用期間が終了しました" };

/**
 * 利用期限（お試し・契約の終わり）を過ぎたときの画面。
 * データは消さずに残し、管理者は全データを書き出せる（ご解約のときにデータをお返しするため）。
 */
export default async function ExpiredPage() {
  const user = await requireUser({ allowEnded: true });
  if (!user.serviceEnded) redirect("/dashboard");
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <Logo />
        <div className="rounded-xl border bg-card p-6">
          <h1 className="text-xl font-bold">ご利用期間が終了しました</h1>
          <p className="text-keep mt-2 text-sm text-muted-foreground">
            {user.organizationName}さまのご利用期間は {user.serviceEndsAt ? formatDate(user.serviceEndsAt) : ""} で終了しました。
            続けてご利用いただく場合は、提供元までご連絡ください。お手続きが済みしだい、これまでのデータのまま再開できます。
          </p>
          {user.role === "admin" ? (
            <div className="mt-5 grid gap-2">
              <p className="text-sm">これまでのデータ（顧客・問い合わせ・案件・タスク・売上・対応履歴・設定）は、まとめて書き出せます。</p>
              <Button asChild className="justify-self-start">
                <a href="/api/export-all" download><Download />全データを書き出す（ZIP）</a>
              </Button>
            </div>
          ) : (
            <p className="mt-5 text-sm">データの書き出しは、管理者の方が行えます。</p>
          )}
        </div>
        <form action={signOut}>
          <Button type="submit" variant="outline"><LogOut />ログアウト</Button>
        </form>
      </div>
    </div>
  );
}
