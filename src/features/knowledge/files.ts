import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** knowledge/ の社内資料（README.md 以外の .md）のパスを返す。取り込みとテストで使う */
export function listKnowledgeFiles(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return listKnowledgeFiles(path);
      return name.endsWith(".md") && name !== "README.md" ? [path] : [];
    });
}
