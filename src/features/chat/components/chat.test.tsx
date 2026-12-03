import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOT_REPLY_DELAY_MS, BOT_SAMPLE_REPLY, FAQ_ITEMS } from "../constants";
import { Chat } from "./chat";

const setup = () => {
  const user = userEvent.setup({ delay: null });
  render(<Chat />);
  const input = screen.getByRole("textbox", { name: "メッセージ" });
  const sendButton = screen.getByRole("button", { name: "送信" });
  return { user, input, sendButton };
};

const getLog = () => screen.getByRole("log", { name: "会話" });

describe("Chat", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("最初の画面によくある質問のボタンが4つある", () => {
    setup();
    for (const { label } of FAQ_ITEMS) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(FAQ_ITEMS).toHaveLength(4);
  });

  it("空・空白だけでは送れない", async () => {
    const { user, input, sendButton } = setup();
    expect(sendButton).toBeDisabled();

    await user.type(input, "   ");
    expect(sendButton).toBeDisabled();
    await user.keyboard("{Enter}");

    expect(screen.queryByRole("log")).not.toBeInTheDocument();
  });

  it("Enter で送信し、0.5秒後にボットが見本の返事をする", async () => {
    const { user, input } = setup();

    await user.type(input, "こんにちは{Enter}");

    const log = getLog();
    expect(within(log).getByText("こんにちは")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(within(log).queryByText(BOT_SAMPLE_REPLY)).not.toBeInTheDocument();
    expect(within(log).getByRole("status")).toHaveTextContent("入力中");

    act(() => {
      vi.advanceTimersByTime(BOT_REPLY_DELAY_MS - 1);
    });
    expect(within(log).queryByText(BOT_SAMPLE_REPLY)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(log).getByText(BOT_SAMPLE_REPLY)).toBeInTheDocument();
    expect(within(log).queryByRole("status")).not.toBeInTheDocument();
  });

  it("Shift+Enter では送信せずに改行する", async () => {
    const { user, input } = setup();

    await user.type(input, "1行目{Shift>}{Enter}{/Shift}2行目");

    expect(input).toHaveValue("1行目\n2行目");
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
  });

  it("日本語入力の変換確定の Enter では送信しない", async () => {
    const { user, input } = setup();

    await user.type(input, "けいひ");
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });

    expect(input).toHaveValue("けいひ");
    expect(screen.queryByRole("log")).not.toBeInTheDocument();
  });

  it("送信ボタンでも送れる", async () => {
    const { user, input, sendButton } = setup();

    await user.type(input, "ボタンで送信");
    await user.click(sendButton);

    expect(within(getLog()).getByText("ボタンで送信")).toBeInTheDocument();
  });

  it("よくある質問のボタンを押すと、その質問を送る", async () => {
    const { user } = setup();
    const faq = FAQ_ITEMS[0];

    await user.click(screen.getByRole("button", { name: faq.label }));

    expect(within(getLog()).getByText(faq.question)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: faq.label }),
    ).not.toBeInTheDocument();
  });
});
