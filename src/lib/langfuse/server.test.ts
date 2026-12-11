// @vitest-environment node
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-node";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isLangfuseEnabled, startLangfuse } from "./server";

// 初期化が失敗する場合（設定の誤りなど）を作る
vi.mock("@langfuse/otel", () => ({
  LangfuseSpanProcessor: class {
    constructor() {
      throw new Error("設定が正しくない");
    }
  },
}));

describe("startLangfuse", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("キーが無ければ始めない", () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    startLangfuse();
    expect(isLangfuseEnabled()).toBe(false);
  });

  it("公開キーだけでは始めない", () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    startLangfuse();
    expect(isLangfuseEnabled()).toBe(false);
  });

  it("初期化が失敗しても投げず、エラーとして残して記録なしで続ける", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    expect(() =>
      startLangfuse({ exporter: new InMemorySpanExporter() }),
    ).not.toThrow();

    expect(isLangfuseEnabled()).toBe(false);
    expect(consoleError).toHaveBeenCalledWith("[langfuse]", expect.any(Error));
  });
});
