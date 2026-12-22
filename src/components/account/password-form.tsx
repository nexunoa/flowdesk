"use client";
import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePassword } from "@/lib/actions/session";
import { safeAction } from "@/lib/client/safe-action";

/** 自分のパスワードの変更 */
export function PasswordForm() {
  const blank = { current_password: "", new_password: "", confirm_password: "" };
  const [v, setV] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  return (
    <form className="grid max-w-md gap-4 rounded-xl border bg-card p-4 sm:p-5" noValidate onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const r = await safeAction(() => changePassword(v));
      setBusy(false);
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); return void toast.error(r.error); }
      setErrors({}); setV(blank);
      toast.success("パスワードを変更しました。ほかの端末ではログアウトされています");
    }}>
      <h2 className="text-sm font-semibold">パスワードの変更</h2>
      <Field label="今のパスワード" htmlFor="pw_current" required error={errors.current_password}>
        <Input id="pw_current" type="password" autoComplete="current-password" value={v.current_password} onChange={(e) => setV({ ...v, current_password: e.target.value })} />
      </Field>
      <Field label="新しいパスワード" htmlFor="pw_new" required error={errors.new_password} hint="12文字以上">
        <Input id="pw_new" type="password" autoComplete="new-password" value={v.new_password} onChange={(e) => setV({ ...v, new_password: e.target.value })} />
      </Field>
      <Field label="新しいパスワード（確認）" htmlFor="pw_confirm" required error={errors.confirm_password}>
        <Input id="pw_confirm" type="password" autoComplete="new-password" value={v.confirm_password} onChange={(e) => setV({ ...v, confirm_password: e.target.value })} />
      </Field>
      <div className="flex justify-end"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound />}変更する</Button></div>
    </form>
  );
}
