/**
 * 社内資料（knowledge/ の Markdown）を、検索の単位（チャンク）に分ける。
 * 書き方の決まりは knowledge/README.md。チャンクは見出し 1 つ（規程の条・FAQ の項目）。
 */

export type KnowledgeChunk = {
  /** `<文書ID>#<番号>`（例：REG-FIN-001#5、FAQ-001#IT-01） */
  id: string;
  docId: string;
  /** 引用に使う短い文書名（frontmatter の title から括弧書きを除いたもの。例：就業規則） */
  docTitle: string;
  /** 条番号（"5"）・FAQ番号（"IT-01"）。それ以外の節は見出しの文字列 */
  anchor: string;
  /** 見出しの文字列（例：第5条（締め日と申請期限）） */
  heading: string;
  /** 埋め込みとプロンプトに使う文（文書名・章・見出し + 本文） */
  content: string;
  effectiveDate: string | null;
};

type Frontmatter = { id: string; title: string; effectiveDate: string | null };

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** frontmatter のキーの値（文字列のまま。配列は "[a, b]"）。オントロジーの取り出しでも使う */
export function readFrontmatterField(source: string, key: string) {
  const yaml = source.replace(/\r\n?/g, "\n").match(FRONTMATTER)?.[1];
  return yaml === undefined ? undefined : readField(yaml, key);
}

const readField = (yaml: string, key: string) =>
  yaml
    .match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1]
    .trim()
    .replace(/^["']|["']$/g, "");

function parseFrontmatter(markdown: string): {
  frontmatter: Frontmatter;
  body: string;
} {
  const match = markdown.match(FRONTMATTER);
  if (!match) throw new Error("frontmatter が無い");
  const id = readField(match[1], "id");
  const title = readField(match[1], "title");
  if (!id || !title) throw new Error("frontmatter に id か title が無い");
  return {
    frontmatter: {
      id,
      title,
      effectiveDate: readField(match[1], "effective_date") ?? null,
    },
    body: markdown.slice(match[0].length),
  };
}

/** 「就業規則（勤務・在宅勤務・休暇 抜粋）」→「就業規則」 */
export const toShortTitle = (title: string) =>
  title.replace(/（[^（）]*）$/, "");

const ARTICLE = /^第(\d+)条（.+）$/;
const FAQ_ITEM = /^([A-Z]+-\d+) /;

const toAnchor = (heading: string) =>
  heading.match(ARTICLE)?.[1] ?? heading.match(FAQ_ITEM)?.[1] ?? heading;

type Section = { chapter: string | null; heading: string; lines: string[] };

/** 1 つの文書を、### 見出しと、本文を持つ ## 見出し（附則・問い合わせ先など）と、前文に分ける */
export function chunkDocument(source: string): KnowledgeChunk[] {
  // Windows で保存した CRLF も読めるようにする
  const markdown = source.replace(/\r\n?/g, "\n");
  const { frontmatter, body } = parseFrontmatter(markdown);
  const docTitle = toShortTitle(frontmatter.title);

  const sections: Section[] = [];
  let chapter: string | null = null;
  let current: Section = { chapter: null, heading: "前文", lines: [] };
  const start = (section: Section) => {
    sections.push(current);
    current = section;
  };

  for (const line of body.split("\n")) {
    if (line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      chapter = line.slice(3).trim();
      start({ chapter: null, heading: chapter, lines: [] });
    } else if (line.startsWith("### ")) {
      start({ chapter, heading: line.slice(4).trim(), lines: [] });
    } else {
      current.lines.push(line);
    }
  }
  sections.push(current);

  const chunks = sections.flatMap((section): KnowledgeChunk[] => {
    const text = section.lines.join("\n").trim();
    if (text === "") return [];
    const anchor = toAnchor(section.heading);
    const path = [docTitle, section.chapter, section.heading]
      .filter((part) => part !== null)
      .join(" / ");
    return [
      {
        id: `${frontmatter.id}#${anchor}`,
        docId: frontmatter.id,
        docTitle,
        anchor,
        heading: section.heading,
        content: `${path}\n\n${text}`,
        effectiveDate: frontmatter.effectiveDate,
      },
    ];
  });

  const ids = chunks.map((chunk) => chunk.id);
  const duplicated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicated)
    throw new Error(`チャンクの ID が重複している：${duplicated}`);
  return chunks;
}

/** 引用名（例：経費規程 第5条（締め日と申請期限）、社内FAQ IT-01 …） */
export const toCitation = (
  chunk: Pick<KnowledgeChunk, "docTitle" | "heading">,
) => `${chunk.docTitle} ${chunk.heading}`;
