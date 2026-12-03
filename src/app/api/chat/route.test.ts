// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const request = (body: unknown) =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/chat", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("キーが無いときは OpenRouter を呼ばず unauthorized だけを返す", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await POST(request({ messages: [] }));

    expect(res.status).toBe(500);
    expect(await res.text()).toBe("unauthorized");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("形のおかしいリクエストは中身を返さずに断る", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(request({ messages: "not-an-array" }));

    expect(res.status).toBe(400);
    expect(await res.text()).toBe("unknown");
  });
});
