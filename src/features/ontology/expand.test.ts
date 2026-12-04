// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  expandWithOntology,
  linkEntities,
  MAX_ADDED_ARTICLES,
  parseAmounts,
  selectSeeds,
} from "./expand";
import { getOntology } from "./graph";

const ontology = getOntology();

const expand = (question: string, seeds: string[]) =>
  expandWithOntology(question, seeds, ontology);
const factText = (question: string, seeds: string[] = []) =>
  expand(question, seeds)
    .facts.map((f) => f.text)
    .join("\n");

describe("parseAmounts", () => {
  it("万円・カンマ・全角を円の数にする", () => {
    expect(parseAmounts("15万円と1,500円と３００万円")).toEqual([
      150_000, 1_500, 3_000_000,
    ]);
  });
});

describe("linkEntities", () => {
  it("長い名前を優先する（副部長の中の部長、課長代理の中の課長を拾わない）", () => {
    expect(linkEntities("副部長と課長代理", ontology).titles).toEqual([
      "課長代理",
      "副部長",
    ]);
  });

  it("「担当役員」「担当部署」から役職の「担当」を拾わない", () => {
    expect(linkEntities("担当役員と担当部署", ontology).titles).toEqual([]);
  });

  it("「人事部長」「営業推進課長」のような承認者の名前は、質問した人の所属にしない", () => {
    const links = linkEntities(
      "人事部長と営業推進課長と経理部副部長の承認は要る？",
      ontology,
    );
    expect(links.departments).toEqual([]);
    expect(links.sections).toEqual([]);
    expect(
      linkEntities("情報システム部の副部長", ontology).departments,
    ).toEqual(["情報システム部"]);
  });

  it("別名で雇用区分を結び付ける", () => {
    expect(
      linkEntities("派遣で働いています", ontology).employmentTypes,
    ).toEqual(["派遣社員"]);
  });
});

describe("selectSeeds", () => {
  it("旧版を今の版にそろえて重複を除き、count 件を選ぶ", () => {
    expect(
      selectSeeds(
        [
          "OLD-HR-001#11",
          "REG-HR-001#11",
          "OLD-HR-001#10",
          "REG-HR-001#10",
          "OLD-HR-001#12",
          "REG-HR-001#12",
          "REG-HR-001#13",
        ],
        4,
        ontology,
      ),
    ).toEqual([
      "REG-HR-001#11",
      "REG-HR-001#10",
      "REG-HR-001#12",
      "REG-HR-001#13",
    ]);
  });
});

describe("expandWithOntology", () => {
  it("旧版の条を今の版の同じ条に差し替え、重複を除く", () => {
    const result = expand("在宅勤務の申請は何時まで？", [
      "OLD-HR-001#12",
      "REG-HR-001#12",
      "OLD-HR-001#11",
    ]);
    expect(result.seeds).toEqual(["REG-HR-001#12", "REG-HR-001#11"]);
  });

  it("兼務の課は、所属長が部長になり、部長の段階が担当役員に上がる（Q035）", () => {
    const text = factText(
      "営業推進課の社員が15万円の経費を精算するとき、承認の流れはどうなりますか？",
    );
    expect(text).toContain("所属長は橋本 和也（営業部長）");
    expect(text).toContain("1件10万円以上：所属長（営業推進課長 橋本 和也）");
    expect(text).toContain("担当役員（常務取締役 遠藤 康弘");
    // 金額に合わない帯は出さない
    expect(text).not.toContain("10万円未満");
  });

  it("課のある部で課が分からなければ、所属長を決めず、格上げもしない", () => {
    const text = factText("経理部の社員が15万円の経費を精算したら誰が承認？");
    expect(text).toContain(
      "1件10万円以上：所属長 → 部長（経理部長 山本 直子）",
    );
    expect(text).not.toContain("担当役員（");
  });

  it("承認者の名前に出てくる部署で、承認者を解かない", () => {
    const text = factText("経費の精算で人事部長の承認は要りますか？");
    expect(text).not.toContain("所属長（");
  });

  it("課を置かない部は、所属長が部長になる（Q036）", () => {
    expect(factText("企画部の社員が有給休暇を取るときは誰の承認？")).toContain(
      "所属長は部長の岡田 智子",
    );
  });

  it("役職から職位を引く（Q039・Q040）", () => {
    expect(factText("副部長が名古屋に泊まる")).toContain(
      "副部長は等級M2で、職位は部長職以上",
    );
    expect(factText("主任です。宿泊費の上限は？")).toContain(
      "主任は等級G3で、職位は一般社員",
    );
  });

  it("適用しない雇用区分では、種の文書の適用範囲の条を足す（Q030）", () => {
    const result = expand(
      "派遣社員です。有給休暇の申請はどうすればいいですか？",
      ["REG-HR-001#17"],
    );
    expect(result.added.map((a) => a.id)).toContain("REG-HR-001#2");
    expect(result.facts[0].text).toContain(
      "派遣社員に適用しない資料：就業規則",
    );
  });

  it("「」で囲んだ用語の定義の条を足す（Q007）", () => {
    const result = expand("経費の申請期限の「営業日」に土曜日は入りますか？", [
      "REG-FIN-001#5",
    ]);
    expect(result.added[0]).toEqual({
      id: "REG-HR-001#3",
      reason: "用語「営業日」の定義",
    });
  });

  it("承認者を尋ねていなければ、決裁権限の事実を足さない", () => {
    expect(factText("15万円の経費の締め日はいつ？")).not.toContain("承認者");
  });

  it("部の長の名前を添える（情報システム部長の合議・人事部長）", () => {
    const text = factText(
      "年間50万円のクラウドサービスを導入したい。誰の承認が要る？",
    );
    expect(text).toContain("1件30万円以上100万円未満：部長 → 担当役員");
    expect(text).toContain("情報システム部長（林 雅人）");
  });

  it("承認する人の不在のときは、代理の決まりの条を足す（Q055）", () => {
    const ids = expand(
      "部長が1週間休暇を取っている間に経費申請が来た。承認は？",
      [],
    ).added.map((a) => a.id);
    expect(ids).toEqual(
      expect.arrayContaining(["REG-AUTH-001#4", "REG-ORG-001#6"]),
    );
    // 本人の休暇の質問では足さない
    expect(
      expand("有給休暇を取るときは誰の承認が必要？", []).added.map((a) => a.id),
    ).not.toContain("REG-ORG-001#6");
  });

  it("足す条は上限まで", () => {
    const result = expand("在宅勤務の費用", [
      "REG-HR-001#14",
      "REG-PAY-001#3",
      "REG-AUTH-001#2",
    ]);
    expect(result.added.length).toBeLessThanOrEqual(MAX_ADDED_ARTICLES);
  });
});
