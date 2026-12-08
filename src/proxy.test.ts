// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

// Supabase Auth には接続しない。JWT の確認（getClaims）の結果を差し替える
const auth = vi.hoisted(() => ({ getClaims: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  createSupabaseAuthClient: () => ({ auth }),
}));

const signedInAs = (email: string | undefined) =>
  auth.getClaims.mockResolvedValue({
    data: { claims: { sub: "u1", email } },
    error: null,
  });
const signedOut = () =>
  auth.getClaims.mockResolvedValue({ data: null, error: null });

const get = (path: string) =>
  proxy(new NextRequest(new URL(path, "http://localhost:3000")));

describe("proxy", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "example.co.jp");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    auth.getClaims.mockReset();
  });

  it("ログインしていなければ、画面はログイン画面に移す", async () => {
    signedOut();
    const res = await get("/c/0b6f6c87-f9e5-4d3a-ac2f-827ef655166c");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("ログインしていなければ、API は 401 とエラーコードだけを返す", async () => {
    signedOut();
    const res = await get("/api/chat");
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("unauthenticated");
  });

  it("許可していないドメインのアカウントは、ログインしていないものとして扱う", async () => {
    signedInAs("taro@gmail.com");
    const res = await get("/conversations");
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("ログインしていれば、そのまま通す", async () => {
    signedInAs("taro@example.co.jp");
    const res = await get("/conversations");
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("ログイン画面とログインの戻り先は、ログインしていなくても開ける", async () => {
    signedOut();
    for (const path of ["/login", "/auth/callback?code=abc"]) {
      const res = await get(path);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("Server Action は、ログインしていなくても移動させずに通す（中で確かめる）", async () => {
    signedOut();
    const res = await proxy(
      new NextRequest(new URL("/c/x", "http://localhost:3000"), {
        method: "POST",
        headers: { "next-action": "abc" },
      }),
    );
    expect(res.headers.get("location")).toBeNull();
  });

  it("ログイン済みでログイン画面を開いたら、チャットに移す", async () => {
    signedInAs("taro@example.co.jp");
    const res = await get("/login");
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("Supabase の設定が無い・つながらないときは、ログインしていないものとして扱う", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth.getClaims.mockRejectedValue(new Error("fetch failed"));
    const res = await get("/");
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("Stripe の Webhook はログインしていなくても通す（署名は route.ts で確かめる）", async () => {
    signedOut();
    const res = await proxy(
      new NextRequest(new URL("/api/stripe/webhook", "http://localhost:3000"), {
        method: "POST",
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(auth.getClaims).not.toHaveBeenCalled();
  });
});
