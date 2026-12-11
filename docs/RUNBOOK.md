# 運用手順書（Runbook）

本番の社内ヘルプチャットを動かし続けるための手順。障害が起きたときは「[障害対応](#障害対応)」から読む。

> **前提（未決定のものを含む）**：本番は Google Cloud の Cloud Run（プロジェクト `fde-school-517206`、東京リージョン、サービス `helpchat`）に置き、キーは Secret Manager から渡す（ADR-0011・ADR-0012）。main にマージして push すると GitHub Actions が Cloud Run に出す（ADR-0014。下の「[リリースの手順](#リリースの手順)」）。Stripe はまだテストモード（サンドボックス）。`（未定）` の欄は担当が決まったら埋める。料金は 2026-12 時点の公開価格の目安で、契約の前に各社の料金ページで確かめる。
>
> 本番の URL：https://helpchat-363066933195.asia-northeast1.run.app

## 体制と連絡先

| 役割                       | 担当     | 代理     | 連絡手段 |
| -------------------------- | -------- | -------- | -------- |
| 運用の責任者               | （未定） | （未定） | （未定） |
| 障害の一次対応             | （未定） | （未定） | （未定） |
| 利用者からの問い合わせ窓口 | （未定） | —        | （未定） |

- 各サービス（Google Cloud・Supabase・Stripe・Sentry）の管理画面に入れる人を 2 人以上にしておく（1 人が休むと何もできなくなるため）。
- キーと管理画面の権限は個人のアカウントに付け、共有アカウントを使わない。

## サービスレベルの目標（SLO）

社内ツールなので契約上の SLA ではなく、運用の目標として置く。

| 項目                           | 目標                                                        | 測り方                                                                                |
| ------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 稼働率                         | 月 99.5%（平日 9〜18 時）                                   | 死活監視（下の「監視」）の失敗の時間。月の許容は約 54 分（20 営業日 × 9 時間 × 0.5%） |
| 障害の初動（検知から対応開始） | 重さ S1：30 分以内、S2：営業時間内 2 時間以内、S3：翌営業日 | 通知の時刻と対応開始の時刻を障害の記録に残す                                          |
| 問い合わせへの最初の返事       | 営業日 1 日以内                                             | 問い合わせ窓口の記録                                                                  |

- 依存先（Vertex AI・Supabase・Cloud Run）の停止も、利用者から見て使えなければ稼働率に含める（原因は記録に分けて書く）。
- 時間外（夜間・休日）は対応しない。時間外に気づいた障害は翌営業日の朝に S の判定からやり直す。

### 障害の重さ

| 重さ | 例                                                                                 |
| ---- | ---------------------------------------------------------------------------------- |
| S1   | 全員が使えない（画面が開かない・ログインできない・AI が答えない）                  |
| S2   | 一部の機能・一部の人が使えない（支払ったのに有料プランにならない、履歴が開けない） |
| S3   | 回避できる・影響が小さい（回答の質の低下、表示の崩れ）                             |

個人情報の漏れ（別の人の会話が見える、Sentry に質問の文面が入っている）は、影響の大きさにかかわらず **S1** として扱う。

## 依存しているサービス

| サービス                  | 使い道                          | 止まったときの症状（画面・エラーコード）                                                | 稼働状況の確認先                                              |
| ------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Cloud Run・Secret Manager | アプリの置き場所・キー          | 画面が開かない。キーを読めないと新しいインスタンスが起動しない                          | https://status.cloud.google.com                               |
| Supabase（DB）            | 会話・回数・契約・資料の検索    | 保存・読み込みの案内（`storage`）、送信できない。検索だけ失敗したときは資料なしで答える | https://status.supabase.com                                   |
| Supabase Auth / Google    | ログイン                        | 「ログインできませんでした」                                                            | https://status.supabase.com 、https://status.cloud.google.com |
| Vertex AI（Gemini）       | 回答と埋め込み                  | `unauthorized`（権限の誤り）・`rate_limit`・`unknown` の案内。資料の検索も止まる        | https://status.cloud.google.com                               |
| Stripe                    | 有料プランの支払い              | 申し込み・契約の管理に進めない。Webhook が届かないとプランが切り替わらない              | https://status.stripe.com                                     |
| Sentry                    | エラーの監視                    | 利用者には影響なし（監視が見えなくなるだけ）                                            | https://status.sentry.io                                      |
| Langfuse                  | AI の呼び出しの記録（ADR-0016） | 利用者には影響なし（記録が残らないだけ。応答を閉じるのが最大 2 秒遅れる）               | https://status.langfuse.com                                   |

## 監視

| 何を              | どうやって                                                                                                | 通知先   |
| ----------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| エラー            | Sentry（ADR-0010）。アラートのルールを 2 つ作る：①新しい種類のエラー ②同じエラーが 1 時間に 20 件を超えた | （未定） |
| 死活              | Sentry の Uptime Monitor で本番の `/login` を 5 分おきに確かめる（ログインなしで 200 が返る唯一の画面）   | （未定） |
| Stripe の Webhook | Stripe のダッシュボードの Webhooks で、失敗が続くと登録したメールに通知が来る                             | （未定） |
| 使用量            | 週に 1 回、下の「定期の作業」で見る                                                                       | —        |

- **`/login` の死活監視でわかるのは「アプリが起動しているか」だけ**。DB・Vertex AI が止まっていても成功する。それらは Sentry のエラーの急増で気づく。DB と Vertex AI まで確かめるヘルスチェック用の API（`/api/health`）はまだ無い（作るなら proxy.ts で通し、中身はエラーコードだけを返す）。
- Sentry の DSN（`NEXT_PUBLIC_SENTRY_DSN`）が本番に入っていないと何も届かない。リリースの後に一度確かめる。

## 障害対応

### 1. 検知して重さを決める（5 分）

1. 通知（Sentry・死活監視・利用者の問い合わせ）を受けたら、**自分で本番の画面を開いて**症状を確かめる（ログイン → 質問を 1 つ送る）。
2. 上の「障害の重さ」で S1〜S3 を決め、連絡手段に「対応を始めた」ことと重さを書く（二重に対応しないため）。

### 2. 切り分ける

次の順に見る。上から当たったところで止まる。

1. **直前にデプロイしたか**：Cloud Run の「リビジョン」（`gcloud run revisions list --service helpchat --region asia-northeast1`）で、症状が出始めた時刻の前に新しいリビジョンがあれば、まずそれを疑う。キーの更新でもリビジョンは増える。
2. **依存先の稼働状況**：上の表の確認先を見る。Vertex AI は Google Cloud の稼働状況のページ（Vertex Gemini API）を見る。
3. **Sentry**：症状が出始めた時刻のエラーを見る（どこで・何件・何人）。サーバーのログは Cloud Run のログ（コンソールの Cloud Run → helpchat → ログ、または `gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="helpchat"' --freshness=1h`。`[<場所>]` の接頭辞で `reportError` の場所がわかる）。

症状ごとの見当：

| 症状                                         | まず疑う所                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| AI が答えない（認証の案内）`unauthorized`    | `helpchat-run` の `roles/aiplatform.user` が外れた・Vertex AI の API が無効（ADR-0013）  |
| AI が答えない（混雑の案内）`rate_limit`      | Vertex AI の割り当て（Quotas）の上限。コンソールの IAM と管理 → 割り当てで見る           |
| AI が答えない（返事を作れない）`unknown`     | `GOOGLE_VERTEX_PROJECT`・`GOOGLE_VERTEX_LOCATION` の誤り、モデルがそのロケーションに無い |
| 保存・読み込みの案内 `storage`、送信できない | Supabase の停止・`SUPABASE_SECRET_KEY` の誤り・マイグレーションの適用漏れ                |
| 全員がログインできない                       | Supabase Auth の Google の設定、`SUPABASE_PUBLISHABLE_KEY`・`ALLOWED_EMAIL_DOMAINS` が空 |
| 一部の人だけログインできない                 | その人のメールのドメインが `ALLOWED_EMAIL_DOMAINS` に無い（仕様どおり）                  |
| 支払ったのに無料プランのまま                 | Webhook が届いていない（下の「よくある対処」）                                           |
| 回答の内容が古い・間違っている               | knowledge/ の資料の誤りか、資料を直した後の `pnpm rag:ingest` 忘れ                       |

### 3. 暫定の対処で止血する

- **直前のデプロイが原因なら、一つ前のリビジョンに通信を戻す**（`gcloud run services update-traffic helpchat --region asia-northeast1 --to-revisions <一つ前のリビジョン>=100`）。原因の調査は戻した後に行う。直したものを出すときは `--to-latest` で最新に戻すのを忘れない（戻したままだと新しいリビジョンに通信が行かない）。
  - **戻す前に、そのデプロイにマイグレーションが含まれていたかを見る**（`supabase/migrations/` の差分）。関数の引数を変えたマイグレーションの後に古いコードへ戻すと、会話を保存できなくなる（docs/DATA_MODEL.md の「運用」）。その場合はコードを戻さず、直したものを出す。
- 依存先の停止なら、こちらでできることは無い。利用者に案内して復旧を待ち、稼働状況のページを追う。
- キーの誤り・期限切れなら、下の「[キーを替える](#キーを替える)」で Secret Manager に新しい版を足し、新しいリビジョンを出す（値を足すだけでは動いているインスタンスに反映されない）。

### 4. 利用者に案内する

S1・S2 は対応を始めてから 30 分以内に、下の「[案内文のひな形](#案内文のひな形)」で知らせる。直ったらもう一度知らせる。

### 5. 直ったことを確かめて記録する

1. 本番で、ログイン → 質問を送る → 履歴を開く、を確かめる。Sentry のエラーが止まったことを見る。
2. 2 営業日以内に「[障害の記録](#障害の記録のひな形)」を書く。再発防止の作業は docs/TASKS.md に足す。

### よくある対処

- **支払ったのに有料プランにならない**：Stripe のダッシュボード → Webhooks → 本番の送り先で、失敗したイベントを見る。原因（`STRIPE_WEBHOOK_SECRET` の誤り・送り先の URL の誤り・アプリの停止）を直してから、失敗したイベントを **Resend** で送り直す。プランは Webhook でだけ切り替わるので、DB を手で書き換えない（ADR-0009）。
- **回数を使い切ったと言われるが心当たりがない**：AI のエラーでも 1 回と数える仕様（ADR-0009）。日本時間の 0 時に戻る。困っている人がいれば理由を説明する。
- **Sentry に個人情報（質問の文面・メールアドレス）が入っていた**：S1。Sentry でその issue のイベントを消し、`src/lib/sentry/scrub.ts` とそのテストを直して出す。
- **Langfuse にメールアドレス・名前が入っていた**：S1。Langfuse でそのトレースを消し、`src/lib/langfuse/mask.ts` とそのテストを直して出す。止めるだけなら `infra/terraform.tfvars` の `langfuse_public_key` を空にして apply する（何も送らなくなる）。
- **質問がどう答えられたかを調べる**：Langfuse（日本リージョン）の Tracing で、会話の id（URL `/c/<id>` の id。Sessions）かユーザーの id（Users）で探す。取り出した条は `chat` の metadata の `retrieved`。見られるのは直近 30 日（無料プラン）。
- **回答が資料と違う**：knowledge/ の該当の資料を直し、`pnpm rag:ingest`（表を直したら `pnpm rag:ontology` も）を実行する。`pnpm eval:rag` で他の答えが崩れていないかを確かめる。

## リリースの手順

1. 作業ブランチで `pnpm check`・`pnpm typecheck`・`pnpm test`・`pnpm build` を通す（docs/WORKFLOW.md）。
2. マイグレーションがあれば、`pnpm supabase db push --remote` で**マージの前に**適用する（main に入るとすぐ本番に出るため。関数の引数を変えるものは同時に出す。docs/DATA_MODEL.md）。
3. 新しい環境変数があれば、**マージの前に** Cloud Run に入れる（`.env.example` と見比べる）。`infra/` の Terraform を直して apply する（下の「[Google Cloud の土台](#google-cloud-の土台terraformadr-0015)」。ADR-0012・ADR-0015）。
4. main にマージして push する。GitHub Actions の `deploy`（`.github/workflows/deploy.yml`、ADR-0014）が、チェック → イメージを作って Artifact Registry に push → Cloud Run に出す → `/login` を確かめる、まで行う（5〜10 分）。結果は GitHub の Actions のタブか `gh run list --workflow deploy` で見る。チェック・ビルド・デプロイで失敗したら本番は前のリビジョンのまま（新しいリビジョンが起動できなければ Cloud Run は通信を移さない）。**最後の `/login` の確認だけが失敗したときは、新しいリビジョンにもう通信が向いている**ので、下の「[暫定の対処で止血する](#3-暫定の対処で止血する)」で一つ前に戻す。
   - イメージだけを替えるので、環境変数・シークレット・サービスアカウントなどの設定は前のリビジョンから引き継ぐ。
   - 同じ commit をもう一度出したいときは `gh workflow run deploy`（main のみ）。

   **予備：Actions が使えないときに手で出す**（Apple シリコンの Mac でも `--platform linux/amd64` を付ける。OrbStack の docker で `--platform` が通らないときは `docker-buildx build` を直接使う）：

   ```bash
   IMG=asia-northeast1-docker.pkg.dev/fde-school-517206/app/helpchat:$(git rev-parse HEAD)
   docker buildx build --platform linux/amd64 --build-arg NEXT_PUBLIC_SENTRY_DSN=<DSN> -t "$IMG" --load .
   gcloud auth print-access-token | docker login -u oauth2accesstoken --password-stdin https://asia-northeast1-docker.pkg.dev
   docker push "$IMG"
   gcloud run deploy helpchat --region asia-northeast1 --image "$IMG"
   ```

5. デプロイしたら、本番でログイン → 質問を送る → 履歴、を確かめ、30 分ほど Sentry と Cloud Run のログを見る。
6. 利用者に影響する変更（止める時間がある、使い方が変わる）は、前日までに案内する。

### キーを替える

値は画面・シェルの履歴に残さない（ファイルやクリップボードから標準入力で渡す）。

```bash
pbpaste | gcloud secrets versions add <名前> --data-file=-   # 例：STRIPE_SECRET_KEY
gcloud run services update helpchat --region asia-northeast1 --update-labels rotated=$(date +%Y%m%d%H%M)   # 設定を変えて新しいリビジョンを出し、latest を読み直させる
gcloud run revisions list --service helpchat --region asia-northeast1 --limit 2   # 新しいリビジョンが出て、通信が向いていることを確かめる
```

`--update-secrets <名前>=<名前>:latest` だけでは設定が変わらず、新しいリビジョンが出ないことがある（もう `latest` を指しているため）。ラベルを変えて必ず出す。

確かめたら、古い版を無効にする（`gcloud secrets versions disable <版> --secret <名前>`）。元のサービス（Supabase・Stripe など）でも古いキーを取り消す。

### Google Cloud の土台（Terraform。ADR-0015）

Google Cloud のもの（API・Artifact Registry・サービスアカウントと権限・Workload Identity・シークレットの入れ物・Cloud Run の設定）は `infra/` の Terraform で持つ。**Terraform で持つものは `gcloud` で変えない**（次の `plan` で戻す差分になる）。シークレットの値と、動かすイメージは Terraform の外。

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # 初回だけ。値は gcloud run services describe helpchat で見る。コミットしない
terraform init
terraform plan    # 差分を確かめる
terraform apply   # plan と同じ差分であることを確かめてから yes
```

- 認証はプロジェクトの権限があるアカウントの ADC（`gcloud auth application-default login`）。GitHub Actions からは apply しない。
- 通信の割り当て（切り戻しの `update-traffic`）とイメージは Terraform が見ない（`ignore_changes`）。切り戻した後も apply で戻らない。
- 環境変数を足す・変える：`infra/cloud_run.tf`（値は `terraform.tfvars`）を直して apply。新しいリビジョンが、いま動いているイメージで出る。
- シークレットを足す：`infra/locals.tf` の `secret_names` に足して apply → `gcloud secrets versions add` で値を入れる → 下の「キーを替える」のとおり新しいリビジョンを出す。
- Langfuse を本番で有効にする（ADR-0016）：① apply（`LANGFUSE_SECRET_KEY` の入れ物ができる） ② `pbpaste | gcloud secrets versions add LANGFUSE_SECRET_KEY --data-file=-` で秘密キーを入れる ③ `terraform.tfvars` に `langfuse_public_key = "pk-lf-..."` を書いて apply（新しいリビジョンが出て、送り始める）。順番を守る（値の入っていないシークレットを渡すと、新しいリビジョンが起動できない）。止めるときは `langfuse_public_key` を空に戻して apply。

### 最初に作ったもの（作り直すときの控え）

- プロジェクト `fde-school-517206`（請求先アカウントの紐付けは 5 件が上限。足りなければ使っていないプロジェクトを外す）
- tfstate のバケット `gs://fde-school-517206-tfstate`（東京、非公開、版管理あり。`gcloud storage buckets create` で作った。Terraform の外）
- それ以外の Google Cloud のものは `infra/`（Terraform）を見る。作り直すときは `infra/imports.tf` を消し、次の順に進める（Cloud Run は値の入ったシークレットと push 済みのイメージが無いと作れない）：① `terraform apply -target=google_secret_manager_secret_iam_member.helpchat_run -target=google_artifact_registry_repository_iam_member.github_deploy_writer` ② `gcloud secrets versions add` で値を入れる ③ 「リリースの手順」の予備の手順でイメージを push し、`:latest` のタグも付ける（`cloud_run.tf` の最初のイメージ） ④ `terraform apply`
- GitHub のリポジトリの Variables に `NEXT_PUBLIC_SENTRY_DSN`（Sentry を作ったら）
- 使っていないシークレット `GEMINI_API_KEY` が残っている（Vertex AI に移して不要。Terraform の外）
- Supabase Auth の Redirect URLs に `<本番の URL>/auth/callback`
- Stripe（サンドボックス）の Webhook：送り先 `<本番の URL>/api/stripe/webhook`、イベントは `src/features/billing/constants.ts` の `STRIPE_WEBHOOK_EVENTS` と同じ 6 つ。その署名の秘密が `STRIPE_WEBHOOK_SECRET`

## 定期の作業

| いつ                   | やること                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 毎週                   | Sentry の未解決の issue を見て、直すものを docs/TASKS.md に足す。Stripe の Webhook の失敗、Supabase の使用量（DB の容量・接続数）を見る |
| 毎月                   | 稼働率と障害の件数を出す。下の費用の見積もりと実際の請求を比べる                                                                        |
| 社内資料が変わったとき | knowledge/ を直して `pnpm rag:ingest`（と `pnpm rag:ontology`）、`pnpm eval:rag` で確かめる                                             |
| 3 か月ごと             | 依存の更新（deps-upgrade）、キーの棚卸し（使っていないキーを消す、管理画面に入れる人を見直す）                                          |
| 人が抜けたとき         | 管理画面の権限を外し、その人が触れたキーを作り直す                                                                                      |

## 案内文のひな形

**障害の発生**

> 【社内ヘルプチャット】ただいま、{症状：例「AI が質問に答えられない」}状態になっています。{時刻}ごろから発生しており、原因を調べています。
> お急ぎの手続きは、各担当部署（経費は経理部、休暇は人事部、IT は情報システム部）に直接お問い合わせください。
> 復旧しましたら、あらためてお知らせします。

**復旧**

> 【社内ヘルプチャット】{時刻}に復旧しました。ご不便をおかけしました。
> {影響：例「{時刻}〜{時刻}に送った質問は、回数が減っている場合があります（翌日の 0 時に戻ります）」}

**計画停止**

> 【社内ヘルプチャット】{日付}の{時刻}〜{時刻}に、{理由：例「更新作業」}のため使えなくなります。

## 障害の記録のひな形

docs の下に incidents フォルダを作り（最初の 1 件のとき）、「日付-短い名前.md」（例：2026-12-10-ai-relay-down.md）で残す。

```markdown
# YYYY-MM-DD <何が起きたか>

- 重さ：S1 / S2 / S3
- 影響：<誰が・何をできなかったか>（<開始>〜<復旧>、計 <分>）
- 検知：<何で気づいたか>（<時刻>）

## 経過

- HH:MM 〜

## 原因

<直接の原因と、それが起きた理由>

## 対処

<暫定の対処と恒久の対処>

## 再発防止

- [ ] <作業>（docs/TASKS.md に足した）
```

責める人を探さず、仕組みで防げなかった理由を書く。

## 月の費用の見積もり

**前提**：社員 100 人、営業日 20 日、1 人 1 日 3 回の質問（月 6,000 回）、有料プランの人 10 人（月額 980 円）、1 ドル 150 円。前提が変わったら数字を入れ直す。

| 項目                           | 前提                                                                                                                                                                                                                                        | 月額の目安                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Cloud Run ほか（Google Cloud） | 最小 0 台。月 6,000 回・1 回 10 秒ほどなら Cloud Run の無料枠（リクエスト課金の CPU・メモリ・200 万リクエスト）に収まる。Artifact Registry は 0.5GB を超えた分（イメージ 1 つ約 440MB。古いものを消す）、Secret Manager は 5 つで無料枠の内 | 数十〜数百円                                   |
| Supabase                       | Pro（$25）。Free は 1 週間使われないと止まるので本番には使わない                                                                                                                                                                            | 約 3,750 円                                    |
| Sentry                         | Developer（無料、1 人・エラー月 5,000 件・Uptime Monitor 1 つ）。2 人以上で見るなら Team（$26）                                                                                                                                             | 0 円（Team なら約 3,900 円）                   |
| Langfuse                       | Hobby（無料、月 5 万ユニット・直近 30 日・2 人）。1 回の質問で 6 ユニットほど（月 6,000 回で約 3.6 万）。3 人以上で見る・90 日見るなら Core（$29）                                                                                          | 0 円                                           |
| Gemini（Vertex AI）            | 1 回あたり入力 約 4,000 トークン（指示＋資料 約 2,500 字＋直近の会話）・出力 約 500 トークン・埋め込み 1 回 → 月に入力 約 2,400 万・出力 約 300 万トークン                                                                                  | 約 9,000 円（$58。下の注）                     |
| Stripe                         | 有料プランの売上 9,800 円 × 3.6%（国内のカード）                                                                                                                                                                                            | 約 350 円                                      |
| Google ログイン                | OAuth は無料                                                                                                                                                                                                                                | 0 円                                           |
| **合計**                       |                                                                                                                                                                                                                                             | **約 1.3 万円**（Sentry Team なら約 1.7 万円） |

- 有料プランの売上（この前提で月 9,800 円）は費用より小さい。費用を回収する仕組みではない点を持ち主と共有しておく。
- Gemini は Vertex AI の Standard（従量）・`global` の単価（2026-12 時点、1M トークンあたり）：`gemini-4-hydrogen` は入力 $1.50・出力 $7.50（考えたトークンも出力に数える）、`gemini-embedding-2` は $0.20。東京など global 以外は 1 割高い。上の月額は入力 2,400 万 × $1.50 ＋ 出力 300 万 × $7.50 ＝ $58.5（$1 ＝ 155 円）。埋め込みは月に数円。料金は https://cloud.google.com/vertex-ai/generative-ai/pricing で確かめる。
- 増えやすいのは Gemini（質問の回数と資料の長さに比例する）。回数の上限（無料 1 日 10 回・有料 1 日 200 回）が上限の目安になる：全員が上限まで使うと月に最大 1.8 万回（無料 90 人 × 10 回 × 20 日）＋ 4 万回（有料 10 人 × 200 回 × 20 日）。
- Cloud Run・Supabase は含まれる使用量（無料枠）を超えると従量で増える。最小台数を 1 にすると（起動待ちを無くす）常に CPU とメモリの料金がかかる。毎月の「定期の作業」で請求と比べる。
