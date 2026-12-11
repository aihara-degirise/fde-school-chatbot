import { afterEach, describe, expect, it, vi } from "vitest";
import { getChatModel } from "./model";

vi.mock("@ai-sdk/google-vertex", () => ({
  createVertex: () => (id: string) => ({ modelId: id }),
}));

describe("getChatModel", () => {
  afterEach(() => vi.unstubAllEnvs());

  const configure = () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "test-project");
  };

  it("既定は gemini-4-hydrogen で、考える量は low", () => {
    configure();
    expect(getChatModel()).toEqual({
      model: { modelId: "gemini-4-hydrogen" },
      providerOptions: {
        vertex: { thinkingConfig: { thinkingLevel: "low" } },
      },
    });
  });

  it("thinkingLevel を受け付けない古いモデルには送らない", () => {
    configure();
    expect(getChatModel("gemini-2.5-flash").providerOptions).toEqual({
      vertex: {},
    });
  });

  it("考える量を指定できる（評価の AI 採点用）", () => {
    configure();
    expect(
      getChatModel("gemini-4-hydrogen", { thinkingLevel: "medium" })
        .providerOptions,
    ).toEqual({ vertex: { thinkingConfig: { thinkingLevel: "medium" } } });
  });

  it("Vertex AI のプロジェクトが無ければエラーにする", () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "");
    expect(() => getChatModel()).toThrow("GOOGLE_VERTEX_PROJECT");
  });
});
