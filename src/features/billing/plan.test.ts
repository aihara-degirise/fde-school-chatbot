import { describe, expect, it } from "vitest";
import { DAILY_QUESTION_LIMITS } from "./constants";
import {
  getDailyQuestionLimit,
  hasLiveSubscription,
  planFromStatus,
  remainingQuestions,
} from "./plan";

describe("planFromStatus", () => {
  it.each(["active", "trialing"])("%s は有料プラン", (status) => {
    expect(planFromStatus(status)).toBe("pro");
  });

  it.each([
    "past_due",
    "unpaid",
    "canceled",
    "incomplete",
    "incomplete_expired",
    "paused",
  ])("%s は無料プランに戻す", (status) => {
    expect(planFromStatus(status)).toBe("free");
  });

  it("契約が無ければ無料プラン", () => {
    expect(planFromStatus(null)).toBe("free");
    expect(planFromStatus(undefined)).toBe("free");
  });
});

describe("hasLiveSubscription", () => {
  it.each(["active", "trialing", "past_due", "unpaid", "paused", "incomplete"])(
    "%s は続いている契約（新しく申し込ませない）",
    (status) => {
      expect(hasLiveSubscription(status)).toBe(true);
    },
  );

  it.each(["canceled", "incomplete_expired", null, undefined])(
    "%s は終わっている（申し込める）",
    (status) => {
      expect(hasLiveSubscription(status)).toBe(false);
    },
  );
});

describe("getDailyQuestionLimit", () => {
  it("無料プランは 1 日 10 回、有料プランは 200 回", () => {
    expect(getDailyQuestionLimit("free")).toBe(10);
    expect(getDailyQuestionLimit("pro")).toBe(200);
    expect(DAILY_QUESTION_LIMITS).toEqual({ free: 10, pro: 200 });
  });
});

describe("remainingQuestions", () => {
  it("上限から使った回数を引く", () => {
    expect(remainingQuestions({ plan: "free", used: 3, limit: 10 })).toBe(7);
  });

  it("使いすぎてもマイナスにしない（有料プランから戻ったときなど）", () => {
    expect(remainingQuestions({ plan: "free", used: 50, limit: 10 })).toBe(0);
  });
});
