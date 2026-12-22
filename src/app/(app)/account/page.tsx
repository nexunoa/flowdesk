import { PasswordForm } from "@/components/account/password-form";
import { PageHeader } from "@/components/common/page-header";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "アカウント" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="アカウント" description={`${user.displayName}さんのログイン情報`} />
      {user.isAnonymous ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">デモ環境ではパスワードはありません（ログアウトするとデモのデータは削除されます）。</p>
      ) : (
        <PasswordForm />
      )}
    </div>
  );
}
