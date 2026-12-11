import { afterEach, describe, expect, it, vi } from "vitest";
import { createGeminiProvider } from "./gemini";

const { createVertex } = vi.hoisted(() => ({
  createVertex: vi.fn((options: unknown) => ({ options })),
}));
vi.mock("@ai-sdk/google-vertex", () => ({ createVertex }));

describe("createGeminiProvider", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    createVertex.mockClear();
  });

  it("プロジェクトとロケーション（既定は global）で Vertex AI のプロバイダを作る", () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "project-a");
    vi.stubEnv("GOOGLE_VERTEX_LOCATION", "");
    expect(createGeminiProvider()).toEqual({
      options: { project: "project-a", location: "global" },
    });
  });

  it("同じ設定ならプロバイダを使い回す（認証のトークンを毎回取り直さない）", () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "project-b");
    const first = createGeminiProvider();
    expect(createGeminiProvider()).toBe(first);
    expect(createVertex).toHaveBeenCalledTimes(1);
  });

  it("設定が変わったら作り直す", () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "project-c");
    const first = createGeminiProvider();
    vi.stubEnv("GOOGLE_VERTEX_LOCATION", "asia-northeast1");
    expect(createGeminiProvider()).not.toBe(first);
    expect(createVertex).toHaveBeenLastCalledWith({
      project: "project-c",
      location: "asia-northeast1",
    });
  });

  it("プロジェクトが無ければエラーにする", () => {
    vi.stubEnv("GOOGLE_VERTEX_PROJECT", "");
    expect(() => createGeminiProvider()).toThrow("GOOGLE_VERTEX_PROJECT");
  });
});
