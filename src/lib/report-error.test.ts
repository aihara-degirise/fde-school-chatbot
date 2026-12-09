import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "./report-error";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

describe("reportError", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(Sentry.captureException).mockClear();
  });

  it("ログに残し、場所をタグにして Sentry に送る", () => {
    const error = new Error("DB に接続できない");
    reportError("api/chat", error);
    expect(console.error).toHaveBeenCalledWith("[api/chat]", error);
    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { area: "api/chat" },
    });
  });

  it("中断（AbortError）はログにだけ残し、Sentry には送らない", () => {
    const error = new DOMException("aborted", "AbortError");
    reportError("api/chat", error);
    expect(console.error).toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
