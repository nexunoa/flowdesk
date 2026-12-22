# お客さまに提供するときの運用手順

FlowDesk は「公開デモ」と「お客さま用」を、**別の Vercel プロジェクト・別のデータベース**で動かします。
同じコード（このリポジトリの main）から2つ公開し、環境変数 `FLOWDESK_MODE` で動きを切り替えます。

| | 公開デモ（今の flowdesk-a-a636.vercel.app） | お客さま用 |
| --- | --- | --- |
| `FLOWDESK_MODE` | なし（または `demo`） | `service` |
| データベース | デモ用の Neon | **お客さま用の新しい Neon**（デモと共有しない） |
| ログイン画面 | 「〜として体験」とログイン | ログインだけ |
| トップ（/） | 紹介ページ | ログイン画面（ログイン済みならダッシュボード） |
| 見本の組織（株式会社NextWorks） | 公開・毎日のたびに作り直す | 作らない |
| `SEED_LOGIN_PASSWORD` | 必要 | いらない |

お客さま用なのにデモのデータがある DB につながっていると、公開（ビルド）が止まります。
`npm run org` もデモの DB では動きません。お客さまのデータがデモと同じ DB に入らないようにするためです。

## 1. お客さま用の環境を作る（最初の1回）

1. Vercel で、このリポジトリから新しいプロジェクトを作る（例：`flowdesk-app`）
2. そのプロジェクトの Storage から **新しい** Neon（Postgres）を作って接続する（`DATABASE_URL` と `DATABASE_URL_UNPOOLED` が入る）
3. Environment Variables に次を入れる
   - `FLOWDESK_MODE` = `service`
   - `CRON_SECRET` = 16文字以上のランダムな文字列（デモとは別の値）
4. Redeploy する（ビルドの前にマイグレーションが自動で適用される）

1つの環境に複数の会社を入れられます（会社ごとのデータは DB の行レベルセキュリティで分かれています）。

## 2. お客さまの会社を作る（お申し込みごと）

手元でお客さま用の DB の接続文字列（Neon の Direct connection）を `.env.local` の `DATABASE_URL` に入れて実行します。

```bash
# 2週間のお試し（今日を1日目として14日目の終わりまで。日本時間）
npm run org -- create --name "株式会社サンプル" --admin-email taro@example.co.jp --admin-name "山田 太郎" --trial-days 14

# 会社の一覧と期限
npm run org -- list
```

表示された **初期パスワード** はここでしか出ません。お客さまの管理者に伝え、ログイン後に
右上のメニュー →「パスワードの変更」で変えてもらってください。社員は、管理者が 設定 → メンバー・権限 で追加します。

案件ステータス・問い合わせ経路・顧客タグは標準のものが入ります。お客さまに合わせて 設定 から変えられます。
今ある顧客の一覧は 顧客 → CSV 取り込み で入れられます。

## 3. 期限（お試し・契約）

期限が近づくと、画面の上に「ご利用期限：○月○日まで（あと○日）」が出ます。
期限を過ぎると、画面は「ご利用期間が終了しました」になります。**データは消えません。**
管理者は、その画面から全データを書き出せます。

```bash
# 続けて使ってもらう（期限なし）
npm run org -- set-end --org <組織ID> --unlimited
# 期限を決める（その日の終わりまで）
npm run org -- set-end --org <組織ID> --until 2027-03-31
# 今日から30日
npm run org -- set-end --org <組織ID> --days 30
```

## 4. パスワードを忘れたとき

- 社員：その会社の管理者が 設定 → メンバー・権限 →「パスワード再設定」で新しいパスワードを決める
- 管理者本人：提供する側で `npm run org -- reset-password --email taro@example.co.jp`（新しいパスワードが表示される）

## 5. ご解約・データの返却

管理者が 設定 →「データの書き出し」（期限後は終了画面）から ZIP をダウンロードします。
顧客・問い合わせ・案件・タスク・売上・対応履歴・メンバー・設定の CSV（Excel でそのまま開けます）が入っています。

会社のデータを DB から消すときは、書き出しを渡したあとで、Neon の SQL Editor で
`delete from organizations where id = '<組織ID>';`（関連するデータもまとめて消えます）。

## 6. 毎日のバックアップ

`.github/workflows/backup.yml` が毎日 3:00（日本時間）に DB をまるごと書き出し、暗号化して GitHub Actions に30日間保管します。
リポジトリの Settings → Secrets and variables → Actions に次の2つを入れると動きます。

- `BACKUP_DATABASE_URL`：お客さま用の DB の接続文字列（Neon の Direct connection）
- `BACKUP_PASSPHRASE`：暗号化の合言葉（20文字以上。**なくすと復元できません**）

Actions タブ →「毎日のバックアップ」→ Run workflow で、すぐに1回試せます。
GitHub は、リポジトリに60日間更新がないと定期実行を止めることがあります。止まったら Actions タブで再開してください。

### 復元

1. Actions の実行結果から `flowdesk-backup-YYYYMMDD-HHMM` をダウンロードして展開する
2. 復号する
   ```bash
   gpg --decrypt --output flowdesk.dump flowdesk-YYYYMMDD-HHMM.dump.gpg   # 合言葉を聞かれる
   ```
3. 復元先に **新しい空の DB** を用意し（Neon なら Branch を作るか新しい Database）、ロールを作ってから戻す
   ```bash
   psql "$RESTORE_URL" -c "do \$\$ begin
     if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
     if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
   end \$\$; grant anon, authenticated to current_user;"
   pg_restore --no-owner --dbname "$RESTORE_URL" flowdesk.dump
   ```
4. 中身を確かめてから、Vercel の `DATABASE_URL` / `DATABASE_URL_UNPOOLED` を復元先に切り替えて Redeploy する

Neon 自体にも、一定時間さかのぼって戻す機能（期間はプランによる）があります。直近の誤操作はそちらが早いです。
