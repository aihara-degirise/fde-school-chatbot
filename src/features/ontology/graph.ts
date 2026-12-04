import generated from "./graph.generated.json";
import { createOntology, type Ontology } from "./ontology";
import { graphSchema } from "./schema";

let cached: Ontology | undefined;

/**
 * 社内資料のオントロジー（`pnpm rag:ontology` で作った graph.generated.json）。
 * 資料か knowledge/ontology/ を直したら作り直す（古いままだと graph.test.ts が落ちる）。
 * 読み込みは初めて使うときに行う（形が壊れていても、チャットは検索の失敗として資料なしで答える）。
 */
export function getOntology(): Ontology {
  cached ??= createOntology(graphSchema.parse(generated));
  return cached;
}
