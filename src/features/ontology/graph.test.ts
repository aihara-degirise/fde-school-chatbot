// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chunkDocument } from "@/features/knowledge/chunk";
import { listKnowledgeFiles } from "@/features/knowledge/files";
import { buildOntologyGraph } from "./extract";
import generated from "./graph.generated.json";
import { graphSchema } from "./schema";
import { loadOntologySources } from "./sources";

const knowledgeDir = join(import.meta.dirname, "..", "..", "..", "knowledge");
const sources = loadOntologySources(knowledgeDir);
const { graph } = buildOntologyGraph(sources);
const chunks = new Map(
  listKnowledgeFiles(knowledgeDir)
    .flatMap((path) => chunkDocument(readFileSync(path, "utf8")))
    .map((chunk) => [chunk.id, chunk]),
);
const textOf = (id: string) => chunks.get(id)?.content ?? "";
const compact = (text: string) => text.replace(/\s/g, "");

/** グラフの中のすべての根拠（sources・definedIn・参照の両端） */
const allSources = () => {
  const org = graph.organization;
  return [
    ...org.positionClasses,
    ...org.titles,
    ...org.departments,
    ...org.posts,
    ...org.officers,
    org.president,
    ...org.roles,
    ...graph.authority.matters,
  ]
    .flatMap((item) => item.sources)
    .concat(Object.values(org.rules).flat())
    .concat(graph.terms.map((t) => t.definedIn))
    .concat(graph.refersTo.flatMap((e) => [e.from, e.to]));
};

describe("オントロジーのグラフ", () => {
  it("生成済みの graph.generated.json が今の資料と一致する（違えば pnpm rag:ontology を実行する）", () => {
    expect(graphSchema.parse(generated)).toEqual(graph);
  });

  it("すべての根拠が、実在する条を指す", () => {
    const missing = allSources().filter((id) => !chunks.has(id));
    expect(missing).toEqual([]);
  });

  it("役職者の部署・課・氏名が、根拠の条の本文にある", () => {
    for (const post of graph.organization.posts) {
      const text = compact(post.sources.map(textOf).join("\n"));
      for (const value of [post.department, post.section, post.person]) {
        if (value !== null) expect(text, post.person).toContain(compact(value));
      }
    }
  });

  it("職位・役職の等級と、部の課が、根拠の条の本文にある", () => {
    const org = graph.organization;
    for (const item of [...org.positionClasses, ...org.titles]) {
      const text = item.sources.map(textOf).join("\n");
      expect(text, item.name).toContain(item.name);
      for (const grade of item.grades) expect(text, item.name).toContain(grade);
    }
    for (const dept of org.departments) {
      const text = dept.sources.map(textOf).join("\n");
      for (const name of [dept.name, ...dept.sections])
        expect(text, dept.name).toContain(name);
    }
    for (const officer of org.officers) {
      const text = compact(officer.sources.map(textOf).join("\n"));
      for (const value of [officer.person, ...officer.departments])
        expect(text, officer.person).toContain(compact(value));
    }
  });

  it("役職者の表（組織規程 第4条）の行をすべて書き起こしている", () => {
    const rows = textOf("REG-ORG-001#4")
      .split("\n")
      .filter((line) => /^\| \S.*\| \S+ \S+ +\|$/.test(line.trim()));
    expect(graph.organization.posts).toHaveLength(rows.length);
  });

  it("決裁権限の承認者は、解決できる役割か、組織にある部の長・役割である", () => {
    const org = graph.organization;
    const known = new Set([
      "所属長",
      "部長",
      "担当役員",
      "社長",
      ...org.roles.map((r) => r.name),
      ...org.departments.map((d) => `${d.name.replace(/部$/, "")}部長`),
    ]);
    for (const matter of graph.authority.matters) {
      for (const c of matter.cases) {
        for (const approver of c.approvers)
          expect(known, `${matter.matter}：${approver}`).toContain(approver);
      }
    }
  });

  it("決裁権限の金額の境目が、根拠の条の本文にある", () => {
    const yen = (value: number) =>
      value >= 10_000 ? `${value / 10_000}万円` : `${value}円`;
    for (const matter of graph.authority.matters) {
      const text = matter.sources.map(textOf).join("\n");
      for (const c of matter.cases) {
        for (const value of [c.min, c.max]) {
          if (value !== undefined) expect(text, c.label).toContain(yen(value));
        }
      }
    }
  });

  it("文書名つきの参照と、用語の定義を取り出せる", () => {
    const edges = graph.refersTo.map((e) => `${e.from}>${e.to}`);
    // 経費規程 第3条「所属長」「営業日」…は就業規則 第3条の定義による
    expect(edges).toContain("REG-FIN-001#3>REG-HR-001#3");
    // 組織規程 第5条・第6条 のような並びも両方
    expect(edges).toContain("REG-HR-001#3>REG-ORG-001#5");
    expect(edges).toContain("REG-HR-001#3>REG-ORG-001#6");
    // FAQ の根拠
    expect(edges).toContain("FAQ-001#NW-05>REG-SEC-001#7");
    // 改定履歴からは取らない
    expect(edges.some((e) => e.startsWith("REG-HR-001#改定履歴"))).toBe(false);
    expect(graph.terms).toContainEqual({
      term: "営業日",
      definedIn: "REG-HR-001#3",
    });
    // 旧版の用語は使わない
    expect(graph.terms.some((t) => t.definedIn.startsWith("OLD-"))).toBe(false);
  });

  it("「〇〇規程の第N条」は、その文書の条を指す（同じ文書の条と取り違えない）", () => {
    const doc = (id: string, title: string, body: string) =>
      `---\nid: ${id}\ntitle: ${title}\n---\n\n### 第1条（目的）\n\n${body}\n\n### 第5条（本文）\n\n本文\n`;
    const { graph: g } = buildOntologyGraph({
      ...sources,
      documents: [
        doc("REG-FIN-001", "経費規程", "本文"),
        doc(
          "REG-PAY-001",
          "給与規程",
          "経費規程の第5条による。賞与規程の第5条は別。",
        ),
      ],
    });
    expect(g.refersTo).toEqual([
      { from: "REG-PAY-001#1", to: "REG-FIN-001#5" },
    ]);
  });

  it("旧版の置き換えと適用範囲を frontmatter から取る", () => {
    const old = graph.documents.find((d) => d.id === "OLD-HR-001");
    expect(old?.supersededBy).toBe("REG-HR-001");
    const hr = graph.documents.find((d) => d.id === "REG-HR-001");
    expect(hr?.appliesTo).toEqual(["正社員", "契約社員"]);
    expect(hr?.scopeArticle).toBe("REG-HR-001#2");
  });
});
