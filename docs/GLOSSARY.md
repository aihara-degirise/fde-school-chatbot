# 用語集

| 用語                 | 意味                                                                                                                                  | コード上の名前                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| サンプル商事         | このアプリを使う架空の会社                                                                                                            | —                                                |
| 社内ヘルプチャット   | このアプリの名前（ヘッダーの表示）                                                                                                    | —                                                |
| ボット               | 質問に答える側。Lv.2 から AI が返事をする                                                                                             | `role: "bot"`                                    |
| システムプロンプト   | ボットの役割と守ることを AI に伝える文                                                                                                | `SYSTEM_PROMPT`                                  |
| エラーコード         | サーバーが画面に返すエラーの種類（中身は出さない）                                                                                    | `ChatErrorCode`                                  |
| エラーの案内         | エラーコードに対応する日本語の文                                                                                                      | `CHAT_ERROR_MESSAGES`                            |
| 会話                 | 1 つのやりとりのまとまり。URL `/c/[id]` で開く                                                                                        | `conversations`、`conversationId`                |
| 会話の履歴           | 保存した会話の一覧（自分の会話だけ）                                                                                                  | `/conversations`、`listConversations`            |
| ログイン             | Google アカウントで本人を確かめること（Supabase Auth）。ログインしていない人はログイン画面に移す                                      | `src/features/auth/`、`/login`、`getCurrentUser` |
| 許可するドメイン     | ログインできるメールのドメイン。これ以外のアカウントは断る                                                                            | `ALLOWED_EMAIL_DOMAINS`、`isAllowedEmail`        |
| 会話の持ち主         | 会話を作った人。持ち主だけが読み書きできる。ログインを入れる前の会話は持ち主がいない（誰にも見せない）                                | `conversations.user_id`                          |
| ログイン切れ         | API を呼んだときにログインしていない（切れた）こと                                                                                    | エラーコード `unauthenticated`                   |
| 保存のエラー         | 履歴の保存・読み込みの失敗                                                                                                            | エラーコード `storage`                           |
| よくある質問         | 最初の画面に出す 4 つの質問ボタン                                                                                                     | `FAQ_ITEMS`                                      |
| 社内資料             | RAG で参照する規程・FAQ（すべて架空）。回答の根拠になる正のデータ                                                                     | `knowledge/`                                     |
| 文書ID               | 社内資料を指す変わらない ID。ファイル名ではなくこれで参照する                                                                         | frontmatter の `id`（`REG-HR-001` など）         |
| 条項 / FAQ項目       | 社内資料の見出しの単位（第N条、IT-01 など）。検索・引用の単位                                                                         | `<文書ID>#<番号>`                                |
| 評価用の質問集       | RAG の回答を段階ごとに比べるための、正しい答えと根拠付きの質問                                                                        | `eval/rag/questions.json`                        |
| チャンク             | 検索の単位。社内資料の見出し 1 つ（条・FAQ項目・本文のある節）                                                                        | `KnowledgeChunk`、`knowledge_chunks`             |
| 埋め込み             | 文の意味を表すベクトル。近い文ほど近いベクトルになる                                                                                  | `embedDocuments`、`embedQuery`                   |
| 引用名               | 回答の根拠として書く名前（例：経費規程 第5条（締め日と申請期限））                                                                    | `toCitation`                                     |
| 素朴な RAG           | 最新の発言だけで検索し、上位 5 件をそのまま渡す RAG。比較の基準                                                                       | `retrieveKnowledge`                              |
| AI 採点              | 評価で、AI が回答を想定回答と比べて正解・一部正解・不正解を付けること（LLM-as-a-judge）                                               | `scripts/rag-eval.mts`（`judgeAnswer`）          |
| 旧版                 | 廃止した前の版の規程（frontmatter の `status: superseded`）。版の取り違えを測るために置く。チャットの検索からは除き、評価でだけ混ぜる | `knowledge/archive/`                             |
| オントロジー         | 社内資料の概念（部署・職位・役職者・決裁事項・用語・版）と関係（参照・定義・置き換え・承認者）を明示したもの                          | `src/features/ontology/`、`knowledge/ontology/`  |
| エンティティリンク   | 質問の語（「営業推進課」「主任」「派遣」）を、オントロジーの名前に結び付けること。辞書の一致だけで行う                                | `linkEntities`                                   |
| グラフ展開           | ベクトル検索の結果と質問から、オントロジーを 1 ホップたどって条と事実を足すこと                                                       | `expandWithOntology`、`retrieveWithOntology`     |
| 事実                 | オントロジーから組み立てた根拠付きの 1 文（所属長・承認者の氏名など）。プロンプトの `<事実>` に入れる                                 | `Fact`                                           |
| 検索の再現率         | 質問集の根拠のうち、検索の上位 5 件に入った割合                                                                                       | `retrievalRecall`（eval）                        |
| プラン               | 無料プランと有料プラン（月額、Stripe で支払う）。Stripe の契約が有効なら有料プラン                                                    | `Plan`、`planFromStatus`、`/plan`                |
| 質問回数             | 1 日（日本時間の 0 時で区切る）に受け付けた質問の数。無料は 10 回、有料は 200 回まで                                                  | `daily_usage`、`DAILY_QUESTION_LIMITS`           |
| 回数の上限           | 今日の質問回数を使い切ったこと（AI 側の上限の `rate_limit` とは別）                                                                   | エラーコード `quota_exceeded`                    |
| 契約                 | Stripe のサブスクリプション。状態（`active` など）でプランが決まる。Webhook でだけ DB に写す                                          | `subscriptions`、`syncCustomerSubscription`      |
| Lv.1 〜 Lv.6         | 段階。Lv.1 はフロントだけ、Lv.2 で AI、Lv.3 で履歴の保存、Lv.4 で RAG、Lv.5 で Google ログイン、Lv.6 でプランと回数の制限             | —                                                |
| トレース（Langfuse） | 質問 1 回分の記録。検索の埋め込みと回答の入出力・トークン数・待ち時間が入る（ADR-0016）。Sentry のトレースとは別物                    | `withChatTrace`、`CHAT_TRACE_NAME`               |
