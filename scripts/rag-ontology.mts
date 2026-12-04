// 社内資料（knowledge/）と、手で書き起こしたオントロジー（knowledge/ontology/*.json）から、
// 検索を広げるためのグラフ（src/features/ontology/graph.generated.json）を作り直す。
// 使い方: pnpm rag:ontology   （資料か knowledge/ontology/ を直したら実行してコミットする。ネットワークは使わない）
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildOntologyGraph } from "@/features/ontology/extract";
import { loadOntologySources } from "@/features/ontology/sources";

const root = join(import.meta.dirname, "..");
const { graph, missingReferences } = buildOntologyGraph(
  loadOntologySources(join(root, "knowledge")),
);

const out = join(root, "src", "features", "ontology", "graph.generated.json");
writeFileSync(out, `${JSON.stringify(graph, null, 2)}\n`);

console.log(
  `文書 ${graph.documents.length}・条 ${graph.articles.length}・参照 ${graph.refersTo.length}・用語 ${graph.terms.length}・役職者 ${graph.organization.posts.length}・決裁事項 ${graph.authority.matters.length}`,
);
if (missingReferences.length > 0) {
  console.log(
    `コーパスに無い条への参照（抜粋版に載っていない条など）：${missingReferences.join("、")}`,
  );
}
console.log("書き出し：src/features/ontology/graph.generated.json");
