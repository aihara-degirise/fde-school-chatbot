import generated from "./graph.generated.json";
import { createOntology } from "./ontology";
import { graphSchema } from "./schema";

/**
 * 社内資料のオントロジー（`pnpm rag:ontology` で作った graph.generated.json）。
 * 資料か knowledge/ontology/ を直したら作り直す（古いままだと graph.test.ts が落ちる）。
 */
export const ontology = createOntology(graphSchema.parse(generated));
