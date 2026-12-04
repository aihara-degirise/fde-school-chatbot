/**
 * グラフで検索を広げる（ADR-0007）。ベクトル検索の結果（種）と質問から、
 * 1. 旧版の条を今の版の条に差し替え、
 * 2. 質問の語をオントロジーの名前に結び付け（エンティティリンク。辞書の一致だけで、AI は使わない）、
 * 3. 1 ホップだけたどって、足す条と、根拠付きの事実を返す。
 * ネットワークを使わない純粋な関数にして、テストで確かめられるようにする（条の本文は呼び出し側が読む）。
 */
import type { Ontology, Unit } from "./ontology";
import type { AuthorityMatter, Fact } from "./schema";

/** 足す条の上限（種と合わせて 10 件まで） */
export const MAX_ADDED_ARTICLES = 5;
/** 事実の上限 */
export const MAX_FACTS = 15;

export type Expansion = {
  /** 種を差し替え・重複を除いた後の条の ID（順位順） */
  seeds: string[];
  /** 足す条の ID と、足した理由 */
  added: { id: string; reason: string }[];
  facts: Fact[];
};

/** 承認者を尋ねている（このときだけ決裁権限の事実を足す） */
const ASKS_APPROVER = /承認|決裁|誰|許可|ハンコ/;
/** 承認する人が不在（「部長が1週間休暇を取っている」など） */
const ABSENT =
  /(部長|課長|所属長|承認者|上司)が[^。？]*?(休暇|不在|休み|休んで|留守|出張中)/;

const compact = (text: string) => text.normalize("NFKC").replace(/\s/g, "");

/** 「15万円」「1,500円」「1億円」→ 円の数 */
export function parseAmounts(question: string): number[] {
  const text = question.normalize("NFKC").replace(/,/g, "");
  return [...text.matchAll(/(\d+(?:\.\d+)?)(億|万)?円/g)].map(
    ([, value, unit]) =>
      Number(value) *
      (unit === "億" ? 100_000_000 : unit === "万" ? 10_000 : 1),
  );
}

/** 同じ種類の名前の中で、長いものを優先して重ならないように探す（「副部長」の中の「部長」を拾わない） */
function findNames(text: string, names: string[]): string[] {
  const taken: boolean[] = [];
  const found: string[] = [];
  for (const name of [...new Set(names)].sort((a, b) => b.length - a.length)) {
    let from = 0;
    for (;;) {
      const index = text.indexOf(name, from);
      if (index === -1) break;
      from = index + 1;
      const span = Array.from({ length: name.length }, (_, i) => index + i);
      if (span.some((i) => taken[i])) continue;
      for (const i of span) taken[i] = true;
      if (!found.includes(name)) found.push(name);
    }
  }
  return found;
}

/** 名前と別名から、質問に出てくる名前（元の名前）を返す */
function linkNames(
  text: string,
  names: string[],
  aliases: Record<string, string[]>,
): string[] {
  const byAlias = new Map<string, string>();
  for (const name of names) {
    byAlias.set(compact(name), name);
    for (const alias of aliases[name] ?? []) byAlias.set(compact(alias), name);
  }
  return [
    ...new Set(
      findNames(text, [...byAlias.keys()]).map((alias) => byAlias.get(alias)),
    ),
  ].filter((name) => name !== undefined);
}

export type Links = ReturnType<typeof linkEntities>;

/** 質問の語を、オントロジーの名前に結び付ける */
export function linkEntities(question: string, ontology: Ontology) {
  const {
    organization: org,
    aliases,
    terms,
    documents,
    authority,
  } = ontology.graph;
  const text = compact(question);
  // 「人事部長」「営業推進課長」は承認者の名前で、質問した人の所属ではない。部署を探すときは除く
  const unitNames = [
    ...org.departments.map((d) => d.name),
    ...org.departments.flatMap((d) => d.sections),
  ];
  const unitText = unitNames
    .sort((a, b) => b.length - a.length)
    .reduce(
      (rest, name) =>
        rest.replaceAll(`${name}副部長`, "＿").replaceAll(`${name}長`, "＿"),
      text,
    );
  const sections = org.departments.flatMap((d) =>
    d.sections.map((section) => ({ department: d.name, section })),
  );
  const linkedSections = linkNames(
    unitText,
    sections.map((s) => s.section),
    aliases,
  ).flatMap((name) => sections.filter((s) => s.section === name));
  const employmentTypes = [...new Set(documents.flatMap((d) => d.appliesTo))];
  const amounts = parseAmounts(question);
  const matters = authority.matters.filter((m) =>
    m.keywords.some((k) => text.includes(compact(k))),
  );
  return {
    departments: linkNames(
      unitText,
      org.departments.map((d) => d.name),
      aliases,
    ),
    sections: linkedSections,
    titles: linkNames(
      text,
      org.titles.filter((t) => t.link).map((t) => t.name),
      aliases,
    ),
    people: linkNames(
      text,
      org.posts.map((p) => compact(p.person)),
      {},
    ),
    roles: linkNames(
      text,
      org.roles.map((r) => r.name),
      aliases,
    ),
    employmentTypes: linkNames(text, employmentTypes, aliases),
    terms: [...new Set(terms.map((t) => t.term))].filter((term) =>
      text.includes(compact(term)),
    ),
    quotedTerms: [...question.matchAll(/[「『](.+?)[」』]/g)].map((m) =>
      compact(m[1]),
    ),
    matters,
    amounts,
    asksApprover: ASKS_APPROVER.test(question),
    absent: ABSENT.test(question),
  };
}

/** 事項のうち、質問の金額・語に当てはまる場合だけを選ぶ（決められなければすべて） */
function selectCases(matter: AuthorityMatter, amounts: number[], text: string) {
  let cases = matter.cases;
  const ranged = cases.filter(
    (c) => c.min !== undefined || c.max !== undefined,
  );
  if (amounts.length > 0 && ranged.length > 0) {
    const inRange = cases.filter((c) =>
      amounts.some(
        (amount) =>
          (c.min === undefined || amount >= c.min) &&
          (c.max === undefined || amount < c.max),
      ),
    );
    if (inRange.length > 0) cases = inRange;
  }
  const byKeyword = cases.filter((c) =>
    c.keywords.some((k) => text.includes(compact(k))),
  );
  return byKeyword.length > 0 ? byKeyword : cases;
}

/** 決裁権限の事実（事項ごとに 1 文。承認者の段階に、分かれば人を当てる） */
function authorityFacts(
  matters: AuthorityMatter[],
  links: Links,
  ontology: Ontology,
  question: string,
): Fact[] {
  const org = ontology.graph.organization;
  const text = compact(question);
  const unit: Unit | null =
    links.sections[0] ??
    (links.departments[0]
      ? { department: links.departments[0], section: null }
      : null);
  return matters.map((matter): Fact => {
    const sources = [...matter.sources];
    const cases = selectCases(matter, links.amounts, text).map((c) => {
      const { steps, escalated } = ontology.resolveApprovers(c.approvers, unit);
      if (steps.some((s) => s.person !== null)) {
        sources.push("REG-ORG-001#4");
        if (unit) sources.push(...org.rules.supervisor);
      }
      if (steps.some((s) => s.role.includes("担当役員") && s.person))
        sources.push("REG-ORG-001#8");
      if (escalated) sources.push(...org.rules.sameApprover);
      const chain = steps
        .map((step) => {
          const detail = [step.person, step.note].filter(Boolean).join("。");
          return detail ? `${step.role}（${detail}）` : step.role;
        })
        .join(" → ");
      return `${c.label}：${chain}`;
    });
    const extra = [
      matter.review ? `審査は${matter.review}` : null,
      ...matter.notes,
    ].filter((part) => part !== null);
    const annotated = ontology.annotateHeads(
      `${matter.matter}の承認者は、${cases.join("／")}${extra.length > 0 ? `。${extra.join("。")}` : ""}`,
    );
    if (annotated.used) sources.push("REG-ORG-001#4");
    return { text: annotated.text, sources };
  });
}

/** 「部長の承認が要るものは？」：その役割が承認者に入る事項をすべて挙げる */
function mattersApprovedBy(
  roles: string[],
  ontology: Ontology,
): AuthorityMatter[] {
  return ontology.graph.authority.matters
    .map((m) => ({
      ...m,
      cases: m.cases.filter((c) => c.approvers.some((a) => roles.includes(a))),
    }))
    .filter((m) => m.cases.length > 0);
}

/**
 * ベクトル検索の結果（近い順）を今の版の条にそろえ、重複を除いて count 件にする。
 * 旧版と今の版の同じ条が並んでも、種が減らないように多めに取った結果から選ぶ
 */
export function selectSeeds(
  ids: string[],
  count: number,
  ontology: Ontology,
): string[] {
  return [
    ...new Set(
      ids.map((id) => ontology.currentArticle(id)).filter((id) => id !== null),
    ),
  ].slice(0, count);
}

export function expandWithOntology(
  question: string,
  seedIds: string[],
  ontology: Ontology,
): Expansion {
  const { organization: org, documents } = ontology.graph;
  const links = linkEntities(question, ontology);

  // 1. 版：旧版の条を今の版の同じ条に差し替える（今の版に無ければ落とす）
  const seeds = [
    ...new Set(
      seedIds
        .map((id) => ontology.currentArticle(id))
        .filter((id) => id !== null),
    ),
  ];
  const seedDocs = new Set(seeds.map((id) => id.split("#")[0]));

  const added: Expansion["added"] = [];
  const add = (id: string, reason: string) => {
    if (seeds.includes(id) || added.some((a) => a.id === id)) return;
    if (!ontology.articles.has(id)) return;
    added.push({ id, reason });
  };

  // 2. 用語：「」で囲んだ語か、種とは別の文書で定義された語の定義の条
  for (const term of links.terms) {
    const quoted = links.quotedTerms.includes(compact(term));
    if (!quoted && term.length < 3) continue;
    for (const { definedIn } of ontology.graph.terms.filter(
      (t) => t.term === term,
    )) {
      if (quoted || !seedDocs.has(definedIn.split("#")[0]))
        add(definedIn, `用語「${term}」の定義`);
    }
  }

  // 3. 雇用区分：その区分に適用しない文書の、適用範囲の条（種の文書を優先）
  const facts: Fact[] = [];
  const currentDocs = documents.filter((d) => d.supersededBy === null);
  for (const type of links.employmentTypes) {
    const excluded = currentDocs.filter((d) => !d.appliesTo.includes(type));
    if (excluded.length === 0) continue;
    const included = currentDocs.filter((d) => d.appliesTo.includes(type));
    for (const doc of excluded) {
      if (doc.scopeArticle && seedDocs.has(doc.id))
        add(doc.scopeArticle, `${type}への適用範囲`);
    }
    facts.push({
      text: `${type}に適用する資料：${included.map((d) => d.title).join("・") || "なし"}。${type}に適用しない資料：${excluded.map((d) => d.title).join("・")}`,
      sources: [...included, ...excluded]
        .map((d) => d.scopeArticle)
        .filter((id) => id !== null),
    });
  }

  // 4. 承認者の不在：代理の決まりの条
  if (links.absent && links.asksApprover) {
    for (const id of [...org.rules.absentApprover, ...org.rules.deputy])
      add(id, "承認者の不在");
  }

  // 5. 参照：種の条が参照している条（別の文書を先に）
  const references = seeds.flatMap((id) =>
    ontology.referencesFrom(id).map((to) => ({ from: id, to })),
  );
  const crossDocument = (r: { from: string; to: string }) =>
    r.from.split("#")[0] !== r.to.split("#")[0];
  for (const r of [
    ...references.filter(crossDocument),
    ...references.filter((r) => !crossDocument(r)),
  ]) {
    add(r.to, `${r.from} からの参照`);
  }

  // ---- 事実 ----
  const units: Unit[] = [
    ...links.sections,
    ...links.departments
      .filter((d) => !links.sections.some((s) => s.department === d))
      .map((department) => ({ department, section: null })),
  ];
  for (const unit of units) facts.unshift(...ontology.unitFacts(unit));

  for (const name of links.titles) {
    const title = org.titles.find((t) => t.name === name);
    if (!title) continue;
    const classes = title.positionClass
      ? [title.positionClass]
      : org.positionClasses
          .filter((c) => title.grades.some((g) => c.grades.includes(g)))
          .map((c) => c.name);
    facts.push({
      text: `${name}は${title.grades.length > 0 ? `等級${title.grades.join("・")}で、` : ""}職位は${classes.join("・")}${title.note ? `（${title.note}）` : ""}`,
      sources: title.sources,
    });
  }

  for (const person of links.people) {
    const posts = org.posts.filter((p) => compact(p.person) === person);
    if (posts.length === 0) continue;
    facts.push({
      text: `${posts[0].person}の役職：${posts.map((p) => ontology.postLabel(p).replace(` ${p.person}`, "")).join("・")}`,
      sources: posts.flatMap((p) => p.sources),
    });
  }

  for (const name of links.roles) {
    const role = org.roles.find((r) => r.name === name);
    const head = role
      ? org.posts.find(
          (p) =>
            p.department === role.department &&
            p.section === null &&
            p.title === role.title,
        )
      : undefined;
    if (role && head)
      facts.push({
        text: `${role.name}は${role.department}の${role.title}（${head.person}）`,
        sources: [...role.sources, ...head.sources],
      });
  }

  if (links.asksApprover) {
    const approverRoles = ["所属長", "部長", "担当役員", "社長"].filter(
      (role) => compact(question).includes(role),
    );
    const matters =
      links.matters.length > 0
        ? links.matters
        : mattersApprovedBy(approverRoles, ontology);
    facts.push(...authorityFacts(matters, links, ontology, question));
  }

  return {
    seeds,
    added: added.slice(0, MAX_ADDED_ARTICLES),
    facts: dedupe(facts).slice(0, MAX_FACTS),
  };
}

const dedupe = (facts: Fact[]) =>
  facts
    .filter((fact, i) => facts.findIndex((f) => f.text === fact.text) === i)
    .map((fact) => ({ ...fact, sources: [...new Set(fact.sources)] }));
