/**
 * オントロジーのグラフを引きやすくし、組織の決まり（所属長・兼務・承認者の段階）を解決する。
 * 決まりの根拠：所属長は就業規則 第3条・組織規程 第5条、承認者が重なる場合は職務権限規程 第3条。
 */
import type { Fact, OntologyGraph } from "./schema";

type Post = OntologyGraph["organization"]["posts"][number];

/** 承認者の 1 段階（解決できたら人の名前が付く） */
export type ApprovalStep = {
  role: string;
  person: string | null;
  /** 兼務・格上げなどの説明 */
  note: string | null;
};

/** 職務権限規程 第3条第2項：上の段階は、その 1 つ上位の者が行う */
const ESCALATION: Record<string, string> = {
  所属長: "部長",
  部長: "担当役員",
  担当役員: "社長",
};

export type Unit = { department: string; section: string | null };

export function createOntology(graph: OntologyGraph) {
  const org = graph.organization;
  const articles = new Map(graph.articles.map((a) => [a.id, a]));
  const documents = new Map(graph.documents.map((d) => [d.id, d]));
  const departments = new Map(org.departments.map((d) => [d.name, d]));

  const citation = (id: string) => articles.get(id)?.citation ?? id;

  /** 旧版の条 → 置き換えた今の版の同じ番号の条（無ければ null）。今の版の条はそのまま */
  const currentArticle = (id: string): string | null => {
    const [docId, anchor] = id.split("#");
    const doc = documents.get(docId);
    if (!doc?.supersededBy) return id;
    const replaced = `${doc.supersededBy}#${anchor}`;
    return articles.has(replaced) ? currentArticle(replaced) : null;
  };

  const referencesFrom = (id: string) =>
    graph.refersTo.filter((e) => e.from === id).map((e) => e.to);

  const findPost = (
    department: string,
    section: string | null,
    title: string,
  ) =>
    org.posts.find(
      (p) =>
        p.department === department &&
        p.section === section &&
        p.title === title,
    );

  /** 役職の呼び方（「営業部長」「経理課長」「経営企画室長」「経理部 副部長」） */
  const postTitle = (post: Pick<Post, "department" | "section" | "title">) => {
    const unit = post.section ?? post.department;
    const head = post.title.slice(-1) === "長" && unit.endsWith(post.title[0]);
    return head ? `${unit}長` : `${unit} ${post.title}`;
  };

  /** 「営業部長 橋本 和也」「経理課長 小林 由美」 */
  const postLabel = (post: Post) => `${postTitle(post)} ${post.person}`;

  /** 部の長の呼び方（「人事部長」「経営企画室長」） */
  const headName = (department: string) => {
    const dept = departments.get(department);
    return dept
      ? postTitle({ department, section: null, title: dept.headTitle })
      : department;
  };

  /** 部の長（部長。経営企画室は室長） */
  const headOf = (department: string) => {
    const dept = departments.get(department);
    return dept ? findPost(department, null, dept.headTitle) : undefined;
  };

  const officerOf = (department: string) =>
    org.officers.find((o) => o.departments.includes(department));

  /**
   * 所属長（課の課長。課を置かない部は部長。課長を部長が兼務する課は、その部長）。
   * 課のある部で課が分からないときは決められない（undefined）
   */
  const supervisorOf = (unit: Unit) => {
    if (unit.section === null) {
      if ((departments.get(unit.department)?.sections.length ?? 0) > 0)
        return undefined;
      const head = headOf(unit.department);
      return head ? { post: head, concurrent: false } : undefined;
    }
    const chief = findPost(unit.department, unit.section, "課長");
    return chief ? { post: chief, concurrent: chief.concurrent } : undefined;
  };

  /** 「人事部長」のような、特定の部の長を指す語 → その人 */
  const namedHead = (role: string) => {
    for (const dept of org.departments) {
      if (role === headName(dept.name)) return headOf(dept.name);
    }
    return undefined;
  };

  const resolveRole = (role: string, unit: Unit | null): string | null => {
    if (role === "社長")
      return `${org.president.title} ${org.president.person}`;
    const head = namedHead(role);
    if (head) return head.person;
    const named = org.roles.find((r) => r.name === role);
    if (named) {
      const post = findPost(named.department, null, named.title);
      return post ? `${named.department} ${named.title} ${post.person}` : null;
    }
    if (unit === null) return null;
    if (role === "所属長") {
      const supervisor = supervisorOf(unit);
      return supervisor ? postLabel(supervisor.post) : null;
    }
    if (role === "部長") {
      const head = headOf(unit.department);
      return head ? postLabel(head) : null;
    }
    if (role === "担当役員") {
      const officer = officerOf(unit.department);
      return officer ? `${officer.title} ${officer.person}` : null;
    }
    return null;
  };

  /** 1 つ上位の役割（人事部長のような部の長は、部長と同じく担当役員） */
  const escalationOf = (role: string): string | undefined =>
    ESCALATION[role] ?? (namedHead(role) ? "担当役員" : undefined);

  /** 名前だけを取り出す（「営業部長 橋本 和也」→「橋本 和也」）。同じ人かを比べるため */
  const personOf = (label: string) => label.split(" ").slice(-2).join(" ");

  /**
   * 承認者の段階に人を当てる。同じ人が 2 つの段階にあたるときは、
   * 上の段階を 1 つ上位の者に上げる（職務権限規程 第3条第2項）。
   */
  const resolveApprovers = (
    roles: string[],
    unit: Unit | null,
  ): { steps: ApprovalStep[]; escalated: boolean } => {
    const steps: ApprovalStep[] = [];
    let escalated = false;
    for (const original of roles) {
      let role = original;
      let person = resolveRole(role, unit);
      let note: string | null = null;
      while (
        person !== null &&
        steps.some(
          (s) =>
            s.person !== null && personOf(s.person) === personOf(person ?? ""),
        ) &&
        escalationOf(role)
      ) {
        const sameAs = person;
        role = escalationOf(role) ?? role;
        person = resolveRole(role, unit);
        note = `${personOf(sameAs)}が前の段階と重なるため、1つ上位の${role}が承認する`;
        escalated = true;
      }
      steps.push({
        role: role === original ? role : `${original}→${role}`,
        person,
        note,
      });
    }
    return { steps, escalated };
  };

  /** 文中の「人事部長」「情報システム部長」に名前を添える（例：人事部長（高橋 誠）） */
  const annotateHeads = (text: string): { text: string; used: boolean } => {
    let used = false;
    let result = text;
    for (const dept of org.departments) {
      const name = headName(dept.name);
      const head = headOf(dept.name);
      if (head && result.includes(name) && !result.includes(head.person)) {
        result = result.replaceAll(name, `${name}（${head.person}）`);
        used = true;
      }
    }
    return { text: result, used };
  };

  /** 部・課についての事実（所属長・兼務・副部長・担当役員） */
  const unitFacts = (unit: Unit): Fact[] => {
    const dept = departments.get(unit.department);
    if (!dept) return [];
    const head = headOf(dept.name);
    const deputy = dept.hasDeputy
      ? findPost(dept.name, null, "副部長")
      : undefined;
    const officer = officerOf(dept.name);
    const facts: Fact[] = [];
    if (unit.section !== null) {
      const supervisor = supervisorOf(unit);
      if (supervisor?.concurrent) {
        facts.push({
          text: `${unit.section}は${dept.name}の課。${unit.section}の課長は${headName(dept.name)}の${supervisor.post.person}が兼務しているので、${unit.section}の社員の所属長は${supervisor.post.person}（${headName(dept.name)}）`,
          sources: [
            ...dept.sources,
            ...supervisor.post.sources,
            ...org.rules.supervisor,
          ],
        });
      } else if (supervisor) {
        facts.push({
          text: `${unit.section}は${dept.name}の課。${unit.section}の社員の所属長は${postLabel(supervisor.post)}`,
          sources: [
            ...dept.sources,
            ...supervisor.post.sources,
            ...org.rules.supervisor,
          ],
        });
      }
    }
    const parts = [
      head ? `${dept.headTitle}は${head.person}` : null,
      dept.hasDeputy
        ? deputy
          ? `副部長は${deputy.person}`
          : null
        : "副部長は置かない",
      dept.sections.length > 0
        ? `課は${dept.sections.join("・")}`
        : `課を置かない（${dept.name}の社員の所属長は${dept.headTitle}${head ? `の${head.person}` : ""}）`,
      officer ? `担当役員は${officer.title} ${officer.person}` : null,
      dept.note ?? null,
    ].filter((part) => part !== null);
    facts.push({
      text: `${dept.name}：${parts.join("。")}`,
      sources: [
        ...dept.sources,
        ...(head?.sources ?? []),
        ...(officer?.sources ?? []),
        ...(dept.sections.length === 0 ? org.rules.supervisor : []),
      ],
    });
    return facts;
  };

  return {
    graph,
    articles,
    documents,
    departments,
    citation,
    currentArticle,
    referencesFrom,
    headOf,
    officerOf,
    supervisorOf,
    postLabel,
    headName,
    resolveApprovers,
    annotateHeads,
    unitFacts,
  };
}

export type Ontology = ReturnType<typeof createOntology>;
