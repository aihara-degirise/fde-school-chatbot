import { describe, expect, it } from "vitest";
import { buildSystemPrompt, SYSTEM_PROMPT } from "@/features/chat/prompt";
import { formatKnowledgeContext } from "./format";

describe("formatKnowledgeContext", () => {
  it("チャンクごとに引用名と施行日を付ける", () => {
    expect(
      formatKnowledgeContext([
        {
          docTitle: "経費規程",
          heading: "第5条（締め日と申請期限）",
          content: "本文A",
          effectiveDate: "2026-04-01",
        },
        {
          docTitle: "社内FAQ",
          heading: "IT-01 パスワードを忘れました",
          content: "本文B",
          effectiveDate: null,
        },
      ]),
    ).toBe(
      '<資料 引用名="経費規程 第5条（締め日と申請期限）">（施行日：2026-04-01）\n本文A\n</資料>\n\n<資料 引用名="社内FAQ IT-01 パスワードを忘れました">\n本文B\n</資料>',
    );
  });
});

describe("formatKnowledgeContext（事実つき）", () => {
  it("事実を資料の前に置き、根拠の引用名を〔〕で添える", () => {
    expect(
      formatKnowledgeContext(
        [
          {
            docTitle: "経費規程",
            heading: "第9条（宿泊費）",
            content: "本文",
            effectiveDate: null,
          },
        ],
        [
          {
            text: "主任は等級G3で、職位は一般社員",
            citations: ["組織規程 第3条（職位と等級）"],
          },
        ],
      ),
    ).toBe(
      '<事実 説明="社内資料の表（組織・決裁権限など）から組み立てたもの。〔〕内は根拠の引用名">\n- 主任は等級G3で、職位は一般社員〔組織規程 第3条（職位と等級）〕\n</事実>\n\n<資料 引用名="経費規程 第9条（宿泊費）">\n本文\n</資料>',
    );
  });
});

describe("buildSystemPrompt", () => {
  it("資料があれば基本の指示の後ろに足す", () => {
    const prompt = buildSystemPrompt("<資料>本文</資料>");
    expect(prompt.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(prompt).toContain("# 社内資料\n<資料>本文</資料>");
  });

  it("該当が無いときと、検索に失敗したときを区別して伝える", () => {
    expect(buildSystemPrompt("")).toContain("見つかりませんでした");
    expect(buildSystemPrompt(null)).toContain("参照できませんでした");
  });
});
