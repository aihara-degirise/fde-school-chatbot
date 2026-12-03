#!/usr/bin/env node
// 表示速度に効く問題を、ビルドせずにソースから検出する（docs/conventions/performance.md の [自動] の項目）。
// 使い方: node scripts/check-perf.mjs [プロジェクトのルート]
// 終了コード: error が1件でもあれば 1
//
// 意図的な例外は、該当行かその直前の行に `perf-ignore: <理由>` とコメントを書くと無視する。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, sep } from "node:path";

const root = process.argv[2] ?? process.cwd();
const results = [];
const add = (level, check, file, message) =>
  results.push({ level, check, file, message });

const walk = (dir, skip = /node_modules|\.next|\.git/) => {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const p = join(dir, name);
    if (skip.test(name)) return [];
    return statSync(join(root, p)).isDirectory() ? walk(p, skip) : [p];
  });
};
const read = (p) => readFileSync(join(root, p), "utf8");
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const ignored = (text, line) => {
  const lines = text.split("\n");
  return (
    /perf-ignore:/.test(lines[line - 1] ?? "") ||
    /perf-ignore:/.test(lines[line - 2] ?? "")
  );
};

// ---------- 1. public/ の画像サイズ ----------
const IMAGE = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".bmp",
  ".tif",
  ".tiff",
]);
for (const f of walk("public")) {
  const ext = extname(f).toLowerCase();
  if (!IMAGE.has(ext)) continue;
  const kb = Math.round(statSync(join(root, f)).size / 1024);
  if (kb > 500)
    add(
      "error",
      "image-size",
      f,
      `${kb}KB。500KB を超える画像は圧縮するか WebP/AVIF にする`,
    );
  else if (kb > 200) add("warn", "image-size", f, `${kb}KB。目安は 200KB 以下`);
  if ((ext === ".bmp" || ext === ".tif" || ext === ".tiff") && kb > 50)
    add("error", "image-format", f, "BMP/TIFF は Web で使わない");
  if ((ext === ".png" || ext === ".jpg" || ext === ".jpeg") && kb > 100)
    add(
      "info",
      "image-format",
      f,
      `${kb}KB の ${ext}。写真なら WebP/AVIF にすると小さくなる`,
    );
}

// ---------- 2. ソースのパターン ----------
const src = walk("src").filter(
  (f) => /\.(tsx?|jsx?)$/.test(f) && !/\.test\.|\.spec\./.test(f),
);
const HEAVY = [
  "recharts",
  "@tiptap/",
  "react-pdf",
  "@react-pdf/renderer",
  "exceljs",
  "shiki",
  "@dnd-kit/",
  "papaparse",
  "pdf-lib",
  "react-markdown",
  "streamdown",
  "embla-carousel-react",
];
const isClient = (text) =>
  /^\s*(['"])use client\1/m.test(text.split("\n").slice(0, 5).join("\n"));
const posix = (p) => p.split(sep).join("/");

for (const f of src) {
  const text = read(f);
  const file = posix(f);
  const client = isClient(text);

  // page / layout に "use client"
  if (client && /\/app\/(.*\/)?(page|layout|template)\.(t|j)sx?$/.test(file))
    add(
      "error",
      "client-page",
      file,
      `${file.split("/").pop()} に "use client" がある。操作が必要な部分だけを Client Component に切り出す`,
    );

  // force-dynamic
  for (const m of text.matchAll(
    /export\s+const\s+dynamic\s*=\s*['"]force-dynamic['"]/g,
  )) {
    const line = lineOf(text, m.index);
    if (!ignored(text, line))
      add(
        "warn",
        "force-dynamic",
        `${file}:${line}`,
        "force-dynamic を使っている。必要なら理由を `perf-ignore:` で書く",
      );
  }

  // next/image の fill に sizes が無い
  for (const m of text.matchAll(/<Image\b[^>]*?\bfill\b[^>]*?\/?>/gs)) {
    const line = lineOf(text, m.index);
    if (!/\bsizes\s*=/.test(m[0]) && !ignored(text, line))
      add(
        "warn",
        "image-sizes",
        `${file}:${line}`,
        "fill の Image に sizes が無い。表示サイズに合った画像が選ばれず重くなる",
      );
  }

  // Google Fonts を <link> や @import で読み込んでいる
  for (const m of text.matchAll(/fonts\.googleapis\.com/g)) {
    const line = lineOf(text, m.index);
    if (!ignored(text, line))
      add(
        "error",
        "font",
        `${file}:${line}`,
        "Google Fonts を直接読み込んでいる。next/font/google を使う",
      );
  }

  // next/script の beforeInteractive
  for (const m of text.matchAll(/strategy\s*=\s*['"{]*beforeInteractive/g)) {
    const line = lineOf(text, m.index);
    if (!ignored(text, line))
      add(
        "warn",
        "script",
        `${file}:${line}`,
        "beforeInteractive は表示を遅らせる。afterInteractive か lazyOnload にする",
      );
  }

  // 生の <script src>
  for (const m of text.matchAll(/<script\b[^>]*\bsrc\s*=/g)) {
    const line = lineOf(text, m.index);
    if (!ignored(text, line))
      add(
        "warn",
        "script",
        `${file}:${line}`,
        "外部スクリプトは next/script で読み込む",
      );
  }

  if (!client) continue;

  // Client Component で useEffect + fetch
  if (
    /\buseEffect\s*\(/.test(text) &&
    /\bfetch\s*\(/.test(text) &&
    !/perf-ignore:/.test(text)
  )
    add(
      "warn",
      "client-fetch",
      file,
      "Client Component で useEffect と fetch を使っている。Server Component か TanStack Query で取得する",
    );

  // 重いライブラリを Client Component で静的 import
  for (const m of text.matchAll(/^import\s+[^;]*?from\s+['"]([^'"]+)['"]/gm)) {
    const mod = m[1];
    if (!HEAVY.some((h) => mod === h || mod.startsWith(h))) continue;
    if (/^import\s+type\b/.test(m[0])) continue;
    const line = lineOf(text, m.index);
    if (!ignored(text, line))
      add(
        "warn",
        "heavy-import",
        `${file}:${line}`,
        `${mod} を Client Component で直接 import している。next/dynamic で遅延読み込みするか、サーバーで処理する`,
      );
  }
}

// ---------- 3. 動的なルートに loading.tsx / Suspense が無い ----------
const appDir = existsSync(join(root, "src/app")) ? "src/app" : "app";
const pages = walk(appDir).filter((f) => /[\\/]page\.(t|j)sx?$/.test(f));
for (const page of pages) {
  const text = read(page);
  const isAsync = /export\s+default\s+async\s+function|\bawait\b/.test(text);
  if (!isAsync || /<Suspense\b/.test(text) || /perf-ignore:/.test(text))
    continue;
  // 自分か親のディレクトリに loading があるか
  let dir = posix(page).split("/").slice(0, -1);
  let found = false;
  while (dir.length >= appDir.split("/").length) {
    if (
      ["tsx", "jsx", "ts", "js"].some((e) =>
        existsSync(join(root, ...dir, `loading.${e}`)),
      )
    ) {
      found = true;
      break;
    }
    dir = dir.slice(0, -1);
  }
  if (!found)
    add(
      "info",
      "suspense",
      posix(page),
      "データを待つページだが loading.tsx も <Suspense> も無い。画面の骨格を先に出せないか検討する",
    );
}

// ---------- 4. next.config ----------
const config = ["next.config.ts", "next.config.mjs", "next.config.js"].find(
  (f) => existsSync(join(root, f)),
);
if (config) {
  const text = read(config);
  if (!/image\/avif/.test(text))
    add(
      "info",
      "config",
      config,
      "images.formats に 'image/avif' を入れると画像がさらに小さくなる",
    );
  if (!/reactCompiler\s*:\s*true/.test(text))
    add(
      "info",
      "config",
      config,
      "reactCompiler: true が無い（不要な再描画を自動で減らせる）",
    );
}

// ---------- 5. Speed Insights ----------
const layout = ["tsx", "jsx"]
  .map((e) => `${appDir}/layout.${e}`)
  .find((f) => existsSync(join(root, f)));
if (layout && !/SpeedInsights/.test(read(layout)))
  add(
    "warn",
    "measure",
    layout,
    "ルートレイアウトに <SpeedInsights /> が無い。本番の表示速度が計測できない",
  );

// ---------- 出力 ----------
const icon = { error: "✗", warn: "!", info: "·" };
for (const level of ["error", "warn", "info"])
  for (const r of results.filter((r) => r.level === level))
    console.log(
      `${icon[level]} [${r.level}] ${r.check} ${r.file}: ${r.message}`,
    );
const count = (l) => results.filter((r) => r.level === l).length;
console.log(
  `\ncheck-perf: error ${count("error")} / warn ${count("warn")} / info ${count("info")}`,
);
process.exit(count("error") ? 1 : 0);
