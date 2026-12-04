// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chunkDocument, toCitation } from "./chunk";
import { listKnowledgeFiles } from "./files";

const ROOT = join(import.meta.dirname, "..", "..", "..");

const SAMPLE = `---
id: REG-XX-001
title: サンプル規程（抜粋）
effective_date: 2026-04-01
---

# サンプル規程

前文です。

## 第1章 総則

### 第1条（目的）

目的の本文。

### 第2条（定義）

定義の本文。

## 附則

1. 施行する。

### 改定履歴

| 版 | 内容 |
`;

describe("chunkDocument", () => {
  const chunks = chunkDocument(SAMPLE);

  it("### 見出し・本文のある ## 見出し・前文をチャンクにする（本文の無い章見出しは飛ばす）", () => {
    expect(chunks.map((chunk) => chunk.id)).toEqual([
      "REG-XX-001#前文",
      "REG-XX-001#1",
      "REG-XX-001#2",
      "REG-XX-001#附則",
      "REG-XX-001#改定履歴",
    ]);
  });

  it("文書名は括弧書きを除き、本文の先頭に文書名・章・見出しを付ける", () => {
    const article = chunks[1];
    expect(article.docTitle).toBe("サンプル規程");
    expect(article.heading).toBe("第1条（目的）");
    expect(article.effectiveDate).toBe("2026-04-01");
    expect(article.content).toBe(
      "サンプル規程 / 第1章 総則 / 第1条（目的）\n\n目的の本文。",
    );
    expect(toCitation(article)).toBe("サンプル規程 第1条（目的）");
  });

  it("CRLF の改行でも同じように分ける", () => {
    expect(chunkDocument(SAMPLE.replaceAll("\n", "\r\n"))).toEqual(chunks);
  });

  it("frontmatter が無い文書はエラーにする", () => {
    expect(() => chunkDocument("# 見出しだけ")).toThrow("frontmatter");
  });

  it("同じ番号の見出しが 2 つあればエラーにする", () => {
    expect(() =>
      chunkDocument(
        "---\nid: X-001\ntitle: X\n---\n### 第1条（a）\n本文\n### 第1条（b）\n本文\n",
      ),
    ).toThrow("重複");
  });
});

describe("knowledge/ の実際の資料", () => {
  const chunks = listKnowledgeFiles(join(ROOT, "knowledge")).flatMap((path) =>
    chunkDocument(readFileSync(path, "utf8")),
  );
  const ids = new Set(chunks.map((chunk) => chunk.id));

  it("条・FAQ項目・問い合わせ先がチャンクになる", () => {
    expect(ids).toContain("REG-HR-001#17");
    expect(ids).toContain("REG-FIN-001#6");
    expect(ids).toContain("FAQ-001#IT-01");
    expect(ids).toContain("FAQ-001#問い合わせ先");
  });

  it("評価用の質問集の根拠がすべてチャンクの ID にある", () => {
    const { questions } = JSON.parse(
      readFileSync(join(ROOT, "eval", "rag", "questions.json"), "utf8"),
    ) as { questions: { sources: string[] }[] };
    for (const source of questions.flatMap((q) => q.sources)) {
      expect(ids, source).toContain(source);
    }
  });
});
