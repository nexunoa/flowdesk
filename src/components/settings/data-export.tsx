import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

/** 全データの書き出し（管理者）。ご解約のときや、手元に控えを残したいときに使う */
export function DataExport({ isDemo }: { isDemo: boolean }) {
  return (
    <div className="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:p-5">
      <h2 className="font-semibold">全データの書き出し</h2>
      <p className="text-keep text-muted-foreground">
        顧客・問い合わせ・案件・タスク・売上・対応履歴・メンバー・設定を、CSV（Excel でそのまま開けます）にして1つの ZIP ファイルにまとめます。
        絞り込みなしの全件です。ご利用をやめるときも、このファイルでデータをお持ち帰りいただけます。
        {isDemo && " デモ環境では、架空のデモデータが書き出されます。"}
      </p>
      <Button asChild className="justify-self-start">
        <a href="/api/export-all" download><Download />全データを書き出す（ZIP）</a>
      </Button>
    </div>
  );
}
