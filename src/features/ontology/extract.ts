/**
 * 社内資料（knowledge/ の Markdown）から、オントロジーの構造的な関係を機械的に取り出し、
 * 手で書き起こした組織・決裁権限（knowledge/ontology/*.json）と合わせて 1 つのグラフにする。
 * `pnpm rag:ontology` とテストから使う。実行時（チャット）はできあがった graph.generated.json を読むだけ。
 */
import {
  chunkDocument,
  type KnowledgeChunk,
  readFrontmatterField,
  toCitation,
  toShortTitle,
} from "@/features/knowledge/chunk";
import {
  type Authority,
  aliasesSchema,
  authoritySchema,
  type DocumentNode,
  graphSchema,
  type OntologyGraph,
  type Organization,
  organizationSchema,
} from "./schema";

/** "[正社員, 契約社員]" → ["正社員", "契約社員"] */
const parseList = (value: string | undefined) =>
  value
    ?.replace(/^\[|\]$/g, "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "") ?? [];

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 本文（引用のための見出しの行を除く） */
const bodyOf = (chunk: KnowledgeChunk) =>
  chunk.content.slice(chunk.content.indexOf("\n\n") + 2);

type Reference = { target: string; index: number };

/**
 * 本文の中の、ほかの条への参照を見つける。
 * - 「経費規程 第14条」「組織規程 第5条・第6条」：文書名つき（今の版の文書へ）
 * - 「第16条から第19条」「第5条第2項」：文書名なし（同じ文書の中）
 * - 「社内FAQ NW-02」：FAQ の項目
 * コーパスに無い文書（賞与規程など）への参照は飛ばす。
 */
function findReferences(
  text: string,
  ownDocId: string,
  docIdByTitle: Map<string, string>,
): Reference[] {
  const titles = [...docIdByTitle.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  const references: Reference[] = [];
  const article = new RegExp(
    `(?:(${titles}) ?の? ?)?第(\\d+)条((?:・第\\d+条)*)`,
    "g",
  );
  for (const match of text.matchAll(article)) {
    const [, title, first, rest] = match;
    if (
      !title &&
      /(規程|規則|規約|法) ?の? ?$/.test(text.slice(0, match.index))
    ) {
      // 「賞与規程 第3条」のような、コーパスに無い文書への参照
      continue;
    }
    const docId = title ? docIdByTitle.get(title) : ownDocId;
    if (!docId) continue;
    const numbers = [first, ...[...rest.matchAll(/\d+/g)].map((m) => m[0])];
    for (const number of numbers) {
      references.push({ target: `${docId}#${number}`, index: match.index });
    }
  }
  const faqId = docIdByTitle.get("社内FAQ");
  if (faqId) {
    for (const match of text.matchAll(/社内FAQ ?([A-Z]+-\d+)/g)) {
      references.push({ target: `${faqId}#${match[1]}`, index: match.index });
    }
  }
  return references.sort((a, b) => a.index - b.index);
}

/** 用語の定義の条から、用語 → 定義している条を取り出す（表の行と、「〇〇」は△△規程 第N条による） */
function findTerms(
  chunk: KnowledgeChunk,
  docIdByTitle: Map<string, string>,
): { term: string; definedIn: string }[] {
  if (!chunk.heading.includes("用語の定義")) return [];
  const body = bodyOf(chunk);
  const terms: { term: string; definedIn: string }[] = [];
  for (const line of body.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 4 || cells[1] === "用語" || /^-+$/.test(cells[1]))
      continue;
    terms.push({ term: cells[1], definedIn: chunk.id });
  }
  // 「所属長」「営業日」は就業規則 第3条の定義による、のような文：参照の手前に並ぶ用語を、その参照の条に結び付ける
  for (const sentence of body.split("。")) {
    const references = findReferences(sentence, chunk.docId, docIdByTitle);
    let pending: { term: string; index: number }[] = [];
    const quoted = [...sentence.matchAll(/「(.+?)」/g)].map((m) => ({
      term: m[1],
      index: m.index,
    }));
    for (const ref of references) {
      pending = quoted.filter(
        (q) => q.index < ref.index && !terms.some((t) => t.term === q.term),
      );
      for (const { term } of pending)
        terms.push({ term, definedIn: ref.target });
    }
  }
  return terms;
}

/** 資料の本文と手で書いた JSON から、オントロジーのグラフを作る */
export function buildOntologyGraph({
  documents: sources,
  organization,
  authority,
  aliases,
}: {
  documents: string[];
  organization: unknown;
  authority: unknown;
  aliases: unknown;
}): { graph: OntologyGraph; missingReferences: string[] } {
  const parsed = sources.map((source) => ({
    chunks: chunkDocument(source),
    id: readFrontmatterField(source, "id") ?? "",
    title: toShortTitle(readFrontmatterField(source, "title") ?? ""),
    version: readFrontmatterField(source, "version") ?? null,
    appliesTo: parseList(readFrontmatterField(source, "applies_to")),
    supersededBy: readFrontmatterField(source, "superseded_by") ?? null,
  }));

  const chunks = parsed.flatMap((doc) => doc.chunks);
  const articleIds = new Set(chunks.map((chunk) => chunk.id));
  // 文書名 → 今の版の文書ID（旧版は文書名で参照されない）
  const docIdByTitle = new Map(
    parsed
      .filter((doc) => doc.supersededBy === null)
      .map((doc) => [doc.title, doc.id]),
  );

  const documents: DocumentNode[] = parsed.map((doc) => ({
    id: doc.id,
    title: doc.title,
    version: doc.version,
    appliesTo: doc.appliesTo,
    supersededBy: doc.supersededBy,
    scopeArticle:
      doc.chunks.find((chunk) => chunk.heading.includes("適用範囲"))?.id ??
      null,
  }));

  const missingReferences = new Set<string>();
  const refersTo = new Map<string, { from: string; to: string }>();
  // 改定履歴・附則の「第N条を変更」は依存ではないので、条と FAQ 項目からだけ取る
  const isArticle = (chunk: KnowledgeChunk) =>
    /^(\d+|[A-Z]+-\d+)$/.test(chunk.anchor);
  const currentDocIds = new Set(docIdByTitle.values());
  for (const chunk of chunks.filter(isArticle)) {
    for (const { target } of findReferences(
      bodyOf(chunk),
      chunk.docId,
      docIdByTitle,
    )) {
      if (target === chunk.id) continue;
      if (!articleIds.has(target)) {
        // 抜粋版に載っていない条など
        missingReferences.add(`${chunk.id} → ${target}`);
        continue;
      }
      refersTo.set(`${chunk.id}>${target}`, { from: chunk.id, to: target });
    }
  }

  const terms = new Map<string, { term: string; definedIn: string }>();
  // 用語は今の版の定義だけを使う
  for (const chunk of chunks.filter((c) => currentDocIds.has(c.docId))) {
    for (const term of findTerms(chunk, docIdByTitle)) {
      if (articleIds.has(term.definedIn))
        terms.set(`${term.term}>${term.definedIn}`, term);
    }
  }

  const graph = graphSchema.parse({
    documents,
    articles: chunks.map((chunk) => ({
      id: chunk.id,
      docId: chunk.docId,
      citation: toCitation(chunk),
    })),
    refersTo: [...refersTo.values()],
    terms: [...terms.values()],
    organization: organizationSchema.parse(organization) satisfies Organization,
    authority: authoritySchema.parse(authority) satisfies Authority,
    aliases: aliasesSchema.parse(aliases).aliases,
  });
  return { graph, missingReferences: [...missingReferences] };
}
