# syntax=docker/dockerfile:1
# 本番用のコンテナ（ADR-0011）。Next.js の standalone 出力だけを載せ、node で server.js を動かす
#   docker buildx build -t fde-school-chatbot --build-arg NEXT_PUBLIC_SENTRY_DSN=... .
#   docker run --rm -p 8080:8080 --env-file .env.local fde-school-chatbot
# 秘密情報（キー）はイメージに入れない。実行時に環境変数で渡す

ARG NODE_VERSION=26

# ---- 依存を入れる ----
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
RUN npm install -g pnpm@12.23.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# lefthook（git フック）と supabase CLI のダウンロードはコンテナでは要らないので scripts を動かさない
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts

# ---- ビルドする ----
FROM node:${NODE_VERSION}-slim AS builder
WORKDIR /app
RUN npm install -g pnpm@12.23.0
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Sentry の DSN はビルド時にブラウザのコードへ埋め込まれる（秘密ではない。ADR-0010）
ARG NEXT_PUBLIC_SENTRY_DSN=""
ENV NEXT_PUBLIC_SENTRY_DSN=${NEXT_PUBLIC_SENTRY_DSN}
# ソースマップを Sentry に送るときだけ SENTRY_ORG・SENTRY_PROJECT とシークレット sentry_auth_token を渡す
ARG SENTRY_ORG=""
ARG SENTRY_PROJECT=""
ENV SENTRY_ORG=${SENTRY_ORG} SENTRY_PROJECT=${SENTRY_PROJECT}
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm build

# ---- 動かす ----
FROM node:${NODE_VERSION}-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 8080
CMD ["node", "server.js"]
