#!/usr/bin/env node
import { execFileSync } from "node:child_process";
// AGENTS.md / CLAUDE.md / docs/ とコードのズレを機械的に検出する。
// 使い方: node check-docs.mjs [プロジェクトのルート]   （既定はカレントディレクトリ）
// 終了コード: error が1件でもあれば 1
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const root = process.argv[2] ?? process.cwd();
const results = [];
const seen = new Set();
const add = (level, check, message) => {
  const key = `${level}|${check}|${message}`;
  if (!seen.has(key)) {
    seen.add(key);
    results.push({ level, check, message });
  }
};
const read = (p) =>
  existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : null;

const walk = (dir) => {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const p = join(dir, name);
    return statSync(join(root, p)).isDirectory()
      ? walk(p)
      : p.endsWith(".md")
        ? [p]
        : [];
  });
};

const agents = read("AGENTS.md");
const claude = read("CLAUDE.md");
const pkg = JSON.parse(read("package.json") ?? "{}");
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
const docFiles = walk("docs");
const allDocs = [
  ["AGENTS.md", agents],
  ...docFiles.map((f) => [f, read(f)]),
].filter(([, t]) => t);

// 1. AGENTS.md の存在と長さ（next dev が管理するブロックは数えない）
if (!agents) add("error", "agents", "AGENTS.md がない");
else {
  const managed =
    /<!-- BEGIN:nextjs-agent-[\w-]+ -->[\s\S]*?<!-- END:nextjs-agent-[\w-]+ -->/g;
  if (!agents.includes("BEGIN:nextjs-agent-rules"))
    add(
      "warn",
      "agents",
      "nextjs-agent-rules ブロックがない（next dev を一度起動するか codemod を実行）",
    );
  const lines = agents.replace(managed, "").split("\n").length;
  if (lines > 150)
    add(
      "warn",
      "agents",
      `AGENTS.md が ${lines} 行（目安150行）。詳細を docs/ に移す`,
    );
}

// 2. CLAUDE.md が AGENTS.md を取り込んでいるか
if (!claude)
  add(
    "error",
    "claude",
    "CLAUDE.md がない（`@AGENTS.md` と Claude Code 固有の補足だけで作る）",
  );
else if (!claude.includes("@AGENTS.md"))
  add("error", "claude", "CLAUDE.md が @AGENTS.md を取り込んでいない");
else {
  // 許可するのは @AGENTS.md と「Claude Code 固有の補足」の節だけ
  const rest = claude
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^##\s*Claude Code 固有[\s\S]*$/m, "")
    .replace(/^#\s*CLAUDE\.md\s*$/m, "");
  if (rest.split("\n").some((l) => l.trim() && l.trim() !== "@AGENTS.md"))
    add(
      "warn",
      "claude",
      "CLAUDE.md に @AGENTS.md と「Claude Code 固有の補足」以外の内容がある。プロジェクトのルールは AGENTS.md か docs/ に移す",
    );
}

// 3. 埋め忘れのプレースホルダ
for (const [file, text] of allDocs) {
  const m = text.match(/\{\{[^}]+\}\}/g);
  if (m && !/_template\.md$/.test(file))
    add(
      "error",
      "placeholder",
      `${file}: 未記入のプレースホルダ ${[...new Set(m)].join(", ")}`,
    );
}

// 4. 参照しているパスが存在するか
const pathRe =
  /(?<![\w./-])((?:docs|src|e2e|prisma|messages)\/[\w./\-[\]()]+)/g;
for (const [file, text] of allDocs) {
  for (const [, raw] of text.matchAll(pathRe)) {
    const p = raw.replace(/[.,)]+$/, "");
    if (/[<*{]/.test(p) || p.includes("<")) continue; // パターン表記は対象外
    if (existsSync(join(root, p))) continue;
    // docs/ への参照は必ず存在すべき。src/ などは計画中の可能性があるので warn
    add(
      p.startsWith("docs/") ? "error" : "warn",
      "path",
      `${file}: ${p} が存在しない`,
    );
  }
}

// 4b. Markdown の相対リンク（[x](PRD.md) など）の参照先が存在するか
for (const [file, text] of allDocs) {
  for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const target = join(dirname(file), href.split("#")[0]);
    if (!existsSync(join(root, target)))
      add("error", "link", `${file}: リンク先 ${href} が存在しない`);
  }
}

// 4c. src/env.ts・src/env.public.ts の環境変数と docs/ARCHITECTURE.md の表が一致しているか
// ブラウザにも出す値は src/env.public.ts（ADR-0010）
const envTs = read("src/env.ts") + (read("src/env.public.ts") ?? "");
const arch = read("docs/ARCHITECTURE.md");
if (envTs && arch) {
  const inEnv = new Set(
    [...envTs.matchAll(/^\s+([A-Z][A-Z0-9_]+)\s*:/gm)].map((m) => m[1]),
  );
  const inDoc = new Set(
    [...arch.matchAll(/^\|\s*`([A-Z][A-Z0-9_]+)`/gm)].map((m) => m[1]),
  );
  for (const v of inEnv)
    if (!inDoc.has(v))
      add(
        "warn",
        "env",
        `${v} が src/env.ts にあるが docs/ARCHITECTURE.md の環境変数の表に無い`,
      );
  for (const v of inDoc)
    if (!inEnv.has(v))
      add(
        "warn",
        "env",
        `${v} が docs/ARCHITECTURE.md にあるが src/env.ts に無い`,
      );
}

// 4d. PROGRESS.md が長くなりすぎていないか
const progress = read("docs/PROGRESS.md");
if (progress && progress.split("\n").length > 300)
  add(
    "warn",
    "progress",
    `docs/PROGRESS.md が ${progress.split("\n").length} 行。古いログを要約して短くする`,
  );

// 4e. スキーマの変更を commit しようとしているのに DATA_MODEL.md が含まれていないか（lefthook から呼ばれたとき）
try {
  const staged = execFileSync("git", ["diff", "--cached", "--name-only"], {
    cwd: root,
    encoding: "utf8",
  }).split("\n");
  const schema = staged.some((f) =>
    /^(src\/lib\/db\/schema|prisma\/schema\.prisma|src\/db\/schema)/.test(f),
  );
  if (schema && !staged.includes("docs/DATA_MODEL.md"))
    add(
      "warn",
      "data-model",
      "DB スキーマの変更を commit しようとしているが docs/DATA_MODEL.md が含まれていない",
    );
} catch {}

// 5. AGENTS.md の pnpm コマンドが package.json にあるか
const builtin = new Set([
  "add",
  "dlx",
  "create",
  "install",
  "i",
  "exec",
  "ls",
  "remove",
  "update",
  "why",
  "run",
]);
if (agents) {
  for (const [, script] of agents.matchAll(/\bpnpm (?:run )?([\w:-]+)/g)) {
    if (builtin.has(script) || pkg.scripts?.[script]) continue;
    add(
      "error",
      "command",
      `AGENTS.md の \`pnpm ${script}\` が package.json の scripts にない`,
    );
  }
}

// 6. Biome で禁止しているパッケージが依存に入っていないか
const biome = read("biome.json") ?? read("biome.jsonc");
if (biome) {
  try {
    const conf = JSON.parse(biome.replace(/^\s*\/\/.*$/gm, ""));
    const paths =
      conf?.linter?.rules?.style?.noRestrictedImports?.options?.paths ?? {};
    for (const name of Object.keys(paths))
      if (deps[name])
        add(
          "error",
          "restricted",
          `禁止 import の ${name} が package.json の依存にある`,
        );
  } catch {
    add(
      "warn",
      "restricted",
      "biome.json を解析できなかった（禁止 import の確認をスキップ）",
    );
  }
} else add("warn", "restricted", "biome.json がない");

// 7. docs のどこにも書かれていない依存（ADR か技術スタック表への追記が必要かもしれない）
const docText = allDocs.map(([, t]) => t).join("\n");
const ignore =
  /^(@types\/|typescript$|react$|react-dom$|next$|@biomejs\/|@tailwindcss\/|tailwindcss$|tw-animate-css$|postcss$|class-variance-authority$|clsx$|tailwind-merge$|@radix-ui\/|radix-ui$|jsdom$|vite-tsconfig-paths$|@vitejs\/|@testing-library\/|@hookform\/|@tanstack\/react-query-devtools$|@hono\/)/;
for (const name of Object.keys(deps)) {
  if (ignore.test(name)) continue;
  const bare = name.replace(/^@[^/]+\//, "");
  const re = (s) =>
    new RegExp(
      `(^|[^\\w-])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\w-]|$)`,
      "i",
    );
  if (!re(name).test(docText) && !re(bare).test(docText))
    add(
      "info",
      "undocumented",
      `${name} が docs のどこにも出てこない（新しく足したなら技術スタック表か ADR に書く）`,
    );
}

// 出力
const icon = { error: "✗", warn: "!", info: "·" };
for (const level of ["error", "warn", "info"])
  for (const r of results.filter((r) => r.level === level))
    console.log(`${icon[level]} [${r.level}] ${r.check}: ${r.message}`);
const count = (l) => results.filter((r) => r.level === l).length;
console.log(
  `\n${relative(process.cwd(), root) || "."}: error ${count("error")} / warn ${count("warn")} / info ${count("info")}`,
);
process.exit(count("error") ? 1 : 0);
