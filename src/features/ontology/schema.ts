/**
 * 社内資料のオントロジー（クラスと関係）の形。設計は docs/decisions/0007-ontology-graph-expansion.md、
 * 書き方は knowledge/README.md の「オントロジー」。
 *
 * - 手で書き起こす部分：knowledge/ontology/organization.json（組織・職位・役職者）・authority.json（決裁権限）・aliases.json（表記ゆれ）
 * - 機械的に取り出す部分：条の参照（refers_to）・旧版の置き換え（supersedes）・適用範囲（applies_to）・用語の定義（defines）
 * どちらも `pnpm rag:ontology` で graph.generated.json にまとめ、実行時はそれを読むだけにする。
 *
 * すべての事実に根拠の条（チャンクの ID。例：REG-ORG-001#4）を付ける。回答の引用と評価で、条へ戻れるようにするため。
 */
import { z } from "zod";

/** 根拠の条（チャンクの ID） */
const source = z.string().regex(/^[A-Z]+(-[A-Z]+)?-\d{3}#.+$/);
const sources = z.array(source).min(1);

// ---- 組織（organization.json） ----

/** 職位（一般社員・課長職・部長職以上）と、それにあたる等級 */
const positionClass = z.object({
  name: z.string(),
  grades: z.array(z.string()).min(1),
  sources,
});

/** 役職・呼称（主任・副部長など）と等級。役員のように等級の無いものは positionClass を直接書く */
const title = z.object({
  name: z.string(),
  grades: z.array(z.string()).default([]),
  positionClass: z.string().optional(),
  note: z.string().optional(),
  /** 質問の語と結び付けるか（「担当」は「担当部署」「担当役員」にも出るので結び付けない） */
  link: z.boolean().default(true),
  sources,
});

/** 部・室と、その課 */
const department = z.object({
  name: z.string(),
  /** 部長にあたる役職（経営企画室は室長） */
  headTitle: z.string().default("部長"),
  sections: z.array(z.string()),
  hasDeputy: z.boolean(),
  note: z.string().optional(),
  sources,
});

/** 役職者（組織規程 第4条の表の 1 行） */
const post = z.object({
  department: z.string(),
  section: z.string().nullable(),
  title: z.string(),
  person: z.string(),
  /** 兼務（営業推進課長を営業部長が兼ねる、など） */
  concurrent: z.boolean().default(false),
  sources,
});

/** 担当役員と、担当する部 */
const officer = z.object({
  person: z.string(),
  title: z.string(),
  departments: z.array(z.string()).min(1),
  sources,
});

/** 規程で決めた役割（情報セキュリティ責任者など）と、それにあたる役職 */
const role = z.object({
  name: z.string(),
  department: z.string(),
  title: z.string(),
  sources,
});

export const organizationSchema = z.object({
  positionClasses: z.array(positionClass),
  titles: z.array(title),
  departments: z.array(department),
  posts: z.array(post),
  officers: z.array(officer),
  president: z.object({ person: z.string(), title: z.string(), sources }),
  roles: z.array(role),
  /** 所属長・代理・兼務などの決まり（解決のルールはコード。ここは引用する条） */
  rules: z.object({
    supervisor: sources,
    deputy: sources,
    sameApprover: sources,
    absentApprover: sources,
  }),
});

// ---- 決裁権限（authority.json） ----

/** 承認者の段階。役割（所属長・部長・担当役員・社長）か、特定の部の長（人事部長など）か、規程の役割 */
const approver = z.string();

const authorityCase = z.object({
  /** 金額帯・種類（例：10万円以上、海外出張） */
  label: z.string(),
  /** 金額（税込・円）の範囲。min 以上・max 未満 */
  min: z.number().optional(),
  max: z.number().optional(),
  /** この場合だけに当てはまる語（海外・秘密保持など）。質問にあれば、この場合を選ぶ */
  keywords: z.array(z.string()).default([]),
  approvers: z.array(approver).min(1),
});

const authorityMatter = z.object({
  matter: z.string(),
  /** 質問にこの語があれば、この事項を引く */
  keywords: z.array(z.string()).min(1),
  cases: z.array(authorityCase).min(1),
  /** 審査する部署 */
  review: z.string().optional(),
  /** 承認の前の合議など、添える決まり */
  notes: z.array(z.string()).default([]),
  sources,
});

export const authoritySchema = z.object({
  matters: z.array(authorityMatter),
});

// ---- 表記ゆれ（aliases.json） ----

/** 名前 → 質問での別の書き方 */
export const aliasesSchema = z.object({
  aliases: z.record(z.string(), z.array(z.string())),
});

// ---- 機械的に取り出す部分と、まとめたグラフ（graph.generated.json） ----

const documentNode = z.object({
  id: z.string(),
  title: z.string(),
  version: z.string().nullable(),
  appliesTo: z.array(z.string()),
  supersededBy: z.string().nullable(),
  /** 適用範囲の条（無ければ null） */
  scopeArticle: source.nullable(),
});

const articleNode = z.object({
  id: source,
  docId: z.string(),
  citation: z.string(),
});

const edge = z.object({ from: source, to: source });

const termNode = z.object({
  term: z.string(),
  definedIn: source,
});

export const graphSchema = z.object({
  documents: z.array(documentNode),
  articles: z.array(articleNode),
  refersTo: z.array(edge),
  terms: z.array(termNode),
  organization: organizationSchema,
  authority: authoritySchema,
  aliases: aliasesSchema.shape.aliases,
});

export type Organization = z.infer<typeof organizationSchema>;
export type Authority = z.infer<typeof authoritySchema>;
export type AuthorityMatter = Authority["matters"][number];
export type OntologyGraph = z.infer<typeof graphSchema>;
export type DocumentNode = OntologyGraph["documents"][number];

/** プロンプトに入れる事実（グラフをたどって組み立てた 1 文と、その根拠の条） */
export type Fact = { text: string; sources: string[] };
