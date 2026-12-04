import { afterEach, describe, expect, it, vi } from "vitest";
import { getChatModel } from "./model";

vi.mock("@ai-sdk/google", () => ({
  createGoogleGenerativeAI: () => (id: string) => ({ modelId: id }),
}));

describe("getChatModel", () => {
  afterEach(() => vi.unstubAllEnvs());

  const configure = () => {
    vi.stubEnv("GOOGLE_GEMINI_BASE_URL", "https://relay.example/gemini");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
  };

  it("既定は gemini-4-hydrogen で、考える量は low", () => {
    configure();
    expect(getChatModel()).toEqual({
      model: { modelId: "gemini-4-hydrogen" },
      providerOptions: {
        google: { thinkingConfig: { thinkingLevel: "low" } },
      },
    });
  });

  it("thinkingLevel を受け付けない古いモデルには送らない", () => {
    configure();
    expect(getChatModel("gemini-2.5-flash").providerOptions).toEqual({
      google: {},
    });
  });

  it("考える量を指定できる（評価の AI 採点用）", () => {
    configure();
    expect(
      getChatModel("gemini-4-hydrogen", { thinkingLevel: "medium" })
        .providerOptions,
    ).toEqual({ google: { thinkingConfig: { thinkingLevel: "medium" } } });
  });

  it("中継の URL かキーが無ければエラーにする", () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(() => getChatModel()).toThrow("GEMINI_API_KEY");
  });
});
