import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { formatDate } from "@/lib/format";

/** 利用期限（お試し期間など）が近いことを知らせる。期限まで7日を切ったら目立たせる */
export function ServiceBanner({ endsAt, days, isAdmin }: { endsAt: Date; days: number; isAdmin: boolean }) {
  const soon = days <= 7;
  return (
    <div className={soon ? "bg-warning-soft px-4 py-2 text-xs text-warning-strong sm:px-6" : "bg-muted px-4 py-2 text-xs text-muted-foreground sm:px-6"} role="note">
      <span className="inline-flex items-center gap-1.5 font-semibold"><CalendarClock className="size-3.5" aria-hidden />ご利用期限：{formatDate(endsAt)}まで（あと{days}日）</span>
      <span className="text-keep ml-2">
        期限を過ぎると画面は使えなくなります。続けてご利用の場合はご連絡ください。
        {isAdmin && <> データは <Link href="/settings?tab=data" className="underline underline-offset-2">設定 → データの書き出し</Link> からいつでも持ち出せます。</>}
      </span>
    </div>
  );
}
