// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completeSignIn } from "./callback";

// Supabase Auth には接続しない。コードの交換とログアウトを差し替える
const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  createSupabaseAuthClient: () => ({ auth }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));

const signedInAs = (email: string) =>
  auth.exchangeCodeForSession.mockResolvedValue({
    data: { user: { id: "u1", email }, session: {} },
    error: null,
  });

describe("completeSignIn", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "example.co.jp");
    auth.signOut.mockResolvedValue({ error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    auth.exchangeCodeForSession.mockReset();
    auth.signOut.mockReset();
  });

  it("許可したドメインのアカウントならログインを完了する", async () => {
    signedInAs("taro@example.co.jp");
    await expect(completeSignIn("code-1")).resolves.toBe("ok");
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("code-1");
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("ほかのドメインのアカウントは、すぐにログアウトして domain を返す", async () => {
    signedInAs("taro@gmail.com");
    await expect(completeSignIn("code-1")).resolves.toBe("domain");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("コードが無い（Google の画面で取り消した）ときは failed", async () => {
    await expect(completeSignIn(null)).resolves.toBe("failed");
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("コードの交換に失敗したら failed（中身はログにだけ出す）", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { user: null, session: null },
      error: new Error("invalid flow state"),
    });
    await expect(completeSignIn("code-1")).resolves.toBe("failed");
  });

  it("許可するドメインが設定されていなければ、誰もログインできない", async () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "");
    signedInAs("taro@example.co.jp");
    await expect(completeSignIn("code-1")).resolves.toBe("domain");
  });
});
