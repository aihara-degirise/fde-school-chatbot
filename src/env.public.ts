/**
 * ブラウザにも出してよい値（ADR-0010）。秘密はここに置かない（サーバーのキーは src/env.ts）。
 * `NEXT_PUBLIC_` の値はビルド時に埋め込まれるので、`process.env.NEXT_PUBLIC_…` と書いたまま読む。
 * zod を使わない（ブラウザのバンドルを小さく保つため）。
 */

// biome-ignore lint/style/noProcessEnv: 環境変数は src/env.ts とこのファイルでだけ読む
const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const publicEnv = {
  /** Sentry の DSN（イベントの送り先。読み書きの権限は無い）。空なら Sentry に何も送らない */
  NEXT_PUBLIC_SENTRY_DSN: sentryDsn?.trim() || undefined,
};
