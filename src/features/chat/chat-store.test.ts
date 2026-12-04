import { describe, expect, it } from "vitest";
import { getMessageText, toConversationTitle } from "./chat-store";
import { CONVERSATION_TITLE_MAX } from "./constants";

describe("toConversationTitle", () => {
  it("短い質問はそのまま名前にする", () => {
    expect(toConversationTitle("経費の締め日は？")).toBe("経費の締め日は？");
  });

  it("改行や連続した空白は 1 つの空白にまとめる", () => {
    expect(toConversationTitle("  1行目\n\n2行目  ")).toBe("1行目 2行目");
  });

  it("長い質問は上限で切り、… を付ける", () => {
    const title = toConversationTitle("あ".repeat(CONVERSATION_TITLE_MAX + 10));
    expect(title).toBe(`${"あ".repeat(CONVERSATION_TITLE_MAX)}…`);
  });
});

describe("getMessageText", () => {
  it("text パーツだけをつなぐ", () => {
    expect(
      getMessageText({
        id: "m1",
        role: "assistant",
        parts: [
          { type: "step-start" },
          { type: "text", text: "締め日は" },
          { type: "text", text: "月末です" },
        ],
      }),
    ).toBe("締め日は月末です");
  });
});
