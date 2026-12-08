import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeQuestion, getQuestionUsage } from "./billing-store";

// Supabase には接続しない。subscriptions の読み込み（maybeSingle）と rpc の結果を差し替える
const supabase = vi.hoisted(() => {
  const state = {
    subscription: null as { status: string } | null,
    rpc: vi.fn(),
  };
  const builder: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq"]) {
    builder[method] = () => builder;
  }
  builder.maybeSingle = async () => ({ data: state.subscription, error: null });
  builder.rpc = (...args: unknown[]) => state.rpc(...args);
  return { state, client: builder };
});

vi.mock("@/lib/supabase", () => ({
  createSupabaseServerClient: () => supabase.client,
}));

const USER_ID = "user-1";

describe("consumeQuestion", () => {
  afterEach(() => {
    supabase.state.subscription = null;
    supabase.state.rpc.mockReset();
  });

  it("無料プランは上限 10 で数える", async () => {
    supabase.state.rpc.mockResolvedValue({
      data: [{ allowed: true, used: 1 }],
      error: null,
    });

    const result = await consumeQuestion(USER_ID);

    expect(supabase.state.rpc).toHaveBeenCalledWith("consume_question", {
      p_user_id: USER_ID,
      p_limit: 10,
    });
    expect(result).toEqual({ plan: "free", limit: 10, used: 1, allowed: true });
  });

  it("有効な契約があれば上限 200 で数える", async () => {
    supabase.state.subscription = { status: "active" };
    supabase.state.rpc.mockResolvedValue({
      data: [{ allowed: true, used: 11 }],
      error: null,
    });

    const result = await consumeQuestion(USER_ID);

    expect(supabase.state.rpc).toHaveBeenCalledWith("consume_question", {
      p_user_id: USER_ID,
      p_limit: 200,
    });
    expect(result.plan).toBe("pro");
  });

  it("上限なら allowed: false をそのまま返す", async () => {
    supabase.state.rpc.mockResolvedValue({
      data: [{ allowed: false, used: 10 }],
      error: null,
    });
    expect(await consumeQuestion(USER_ID)).toMatchObject({
      allowed: false,
      used: 10,
    });
  });

  it("DB のエラーは投げる（route.ts が storage にする）", async () => {
    const error = { code: "XX000", message: "db down" };
    supabase.state.rpc.mockResolvedValue({ data: null, error });
    await expect(consumeQuestion(USER_ID)).rejects.toBe(error);
  });
});

describe("getQuestionUsage", () => {
  afterEach(() => {
    supabase.state.subscription = null;
    supabase.state.rpc.mockReset();
  });

  it("今日使った回数とプランの上限を返す", async () => {
    supabase.state.rpc.mockResolvedValue({ data: 4, error: null });
    expect(await getQuestionUsage(USER_ID)).toEqual({
      plan: "free",
      used: 4,
      limit: 10,
    });
    expect(supabase.state.rpc).toHaveBeenCalledWith("get_question_usage", {
      p_user_id: USER_ID,
    });
  });
});
