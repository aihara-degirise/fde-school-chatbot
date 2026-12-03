# 社内ヘルプチャット（サンプル商事）

架空の会社「サンプル商事」の社員向け社内ヘルプチャットの画面です。Lv.1 はフロントだけで、ボットは見本の返事を返します。

## 使い方

```bash
pnpm install
pnpm dev
```

http://localhost:3000 を開きます。

## 開発

```bash
pnpm check       # Biome（lint + format）
pnpm typecheck   # 型チェック
pnpm test        # 単体テスト（Vitest）
pnpm build       # 本番ビルド
```

ルールと設計は [AGENTS.md](AGENTS.md) と [docs/](docs/README.md) にあります。
