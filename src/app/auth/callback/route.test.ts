// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { completeSignIn } from "@/features/auth/callback";
import { GET } from "./route";

// Supabase Auth には接続しない。ログインの結果だけを差し替える
vi.mock("@/features/auth/callback", () => ({ completeSignIn: vi.fn() }));

// standalone（Cloud Run）では request.url のホストがこうなる（ADR-0012）
const callbackRequest = (query: string) =>
  new Request(`https://0.0.0.0:8080/auth/callback${query}`);

describe("GET /auth/callback", () => {
  afterEach(() => vi.mocked(completeSignIn).mockReset());

  it("ログインできたらトップに戻す。戻り先は request.url のホストを使わない相対パス", async () => {
    vi.mocked(completeSignIn).mockResolvedValue("ok");
    const response = await GET(callbackRequest("?code=c1"));
    expect(completeSignIn).toHaveBeenCalledWith("c1");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/");
  });

  it("失敗したらログイン画面に理由を付けて戻す", async () => {
    vi.mocked(completeSignIn).mockResolvedValue("domain");
    const response = await GET(callbackRequest(""));
    expect(completeSignIn).toHaveBeenCalledWith(null);
    expect(response.headers.get("location")).toBe("/login?error=domain");
  });
});
