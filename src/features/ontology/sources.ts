import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listKnowledgeFiles } from "@/features/knowledge/files";

/** グラフを作る材料（資料の本文と、手で書き起こした JSON）を読む。`pnpm rag:ontology` とテストで使う */
export function loadOntologySources(knowledgeDir: string) {
  const readJson = (name: string): unknown =>
    JSON.parse(readFileSync(join(knowledgeDir, "ontology", name), "utf8"));
  return {
    documents: listKnowledgeFiles(knowledgeDir).map((path) =>
      readFileSync(path, "utf8"),
    ),
    organization: readJson("organization.json"),
    authority: readJson("authority.json"),
    aliases: readJson("aliases.json"),
  };
}
