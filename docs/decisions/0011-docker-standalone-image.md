# ADR-0011: 本番は Next.js の standalone 出力を Docker のイメージにして動かす

- 日付：2026-12-09
- 状態：承認

## 背景

本番の置き場所を Google Cloud（Cloud Run を想定）にし、GitHub Actions で main へのマージから自動で公開する計画にした。Vercel のようにソースを渡せば動く所ではないので、アプリを「どこでも同じように動く形」にまとめる必要がある。置き場所（Cloud Run・Secret Manager）の判断は別の ADR に書く。この ADR はコンテナの作り方だけを決める。

## 決定

- `next.config.ts` に `output: "standalone"` を足し、`next build` が必要なファイルだけを `.next/standalone` に集めるようにする。
- リポジトリの直下の `Dockerfile` で、3 段のマルチステージビルドにする。
  - `deps`：`pnpm install --frozen-lockfile --ignore-scripts`（lefthook の git フックと supabase CLI のダウンロードはコンテナでは要らない）
  - `builder`：`pnpm build`
  - `runner`：`.next/standalone`・`.next/static`・`public/` だけを載せ、`node server.js` を `node` ユーザー（root ではない）で動かす。ポートは `PORT=8080`（Cloud Run の既定）、`HOSTNAME=0.0.0.0`
- ベースは `node:26-slim`（手元の Node と同じメジャー）。Node 26 には corepack が無いので、pnpm は `npm install -g pnpm@<版>` で版を固定して入れる。
- **秘密情報（キー）はイメージに入れない**。`.dockerignore` で `.env*`（`.env.example` 以外）を除き、実行時に環境変数で渡す（本番は Secret Manager から。別の ADR）。
- ビルド時に要るのは `NEXT_PUBLIC_SENTRY_DSN`（ブラウザのコードに埋め込まれる。秘密ではない。ADR-0010）だけで、`--build-arg` で渡す。ソースマップを Sentry に送るときの `SENTRY_AUTH_TOKEN` は BuildKit のシークレット（`--secret id=sentry_auth_token`）で渡し、イメージの層に残さない。`SENTRY_ORG`・`SENTRY_PROJECT` は `--build-arg`。
- `--mount=type=secret` と `--mount=type=cache` を使うので、ビルドには BuildKit（`docker buildx build`）が要る。

## 検討した選択肢

- 案A：standalone を使わず、`node_modules` を丸ごと載せて `next start` で動かす。設定は小さいが、devDependencies まで入りイメージが大きくなる。
- 案B（採用）：standalone 出力を載せる。Next.js が必要なファイルだけを追跡して集める。
- 案C：Cloud Run の「ソースからデプロイ」（Buildpacks）に任せ、Dockerfile を書かない。手軽だが、pnpm の版・Node の版・ビルドの引数（Sentry の DSN）を細かく決めにくく、手元で同じイメージを再現しにくい。

## 理由・トレードオフ

- standalone のイメージは約 440MB（ベースの node:26-slim を含む）で、案A より小さく起動も速い。
- 手元で `docker run` すれば本番と同じものを確かめられ、Cloud Run 以外に移るときもそのまま使える。
- standalone は `import` と `fs` を静的に追ってファイルを集める。実行時に `fs` で読むファイルを足すと漏れることがある（今は実行時に `fs` で読む所は無い。knowledge/ を読むのは scripts/ とテストだけで、オントロジーは `graph.generated.json` を import する）。足したときは `outputFileTracingIncludes` で含める。
- ビルドの環境変数で決まるのは `NEXT_PUBLIC_` の値だけなので、イメージは環境（開発・本番）をまたいで使い回せる。DSN が違う環境では作り直す。

## 影響

- イメージは `docker buildx build -t fde-school-chatbot .`、手元で動かすのは `docker run --rm -p 8080:8080 --env-file .env.local fde-school-chatbot`。
- 手元で `http://localhost:8080` から Google ログインを試すときは、Supabase の Redirect URLs に `http://localhost:8080/auth/callback` を足す（ADR-0008）。
- Cloud Run は linux/amd64 しか動かせない。Apple シリコンの Mac で Cloud Run 用に作るときは `--platform linux/amd64` を付ける（ADR-0012）。
- pnpm の版を上げたら Dockerfile の `pnpm@<版>` も上げる。Node のメジャーを上げたら `NODE_VERSION` も上げる。
- 実行時に `fs` で読むファイルを足したら、イメージの中で読めるかを確かめる（漏れていたら `outputFileTracingIncludes`）。
- `.dockerignore` で docs/・eval/・supabase/ を除いている。ビルドにそれらが要るようになったら外す。
