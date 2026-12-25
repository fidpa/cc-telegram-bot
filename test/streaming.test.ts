import { beforeEach, expect, test } from "bun:test";
import { TELEGRAM_TOKEN } from "../src/config";
import { handleText } from "../src/handlers/text";
import { getSession } from "../src/session";
import { answer, claude, text, toolUse, turn } from "./helpers/claude";
import { fakeChat } from "./helpers/telegram";

beforeEach(async () => {
  await getSession(42).kill();
});

test.each(["Ja.", "42", "Exactly 20 chars ok."])(
  "a short answer arrives: %s",
  async (reply) => {
    claude.reply = () => answer(reply);
    const chat = fakeChat({ text: "Question" });

    await handleText(chat.ctx);

    expect(chat.visible()).toEqual([reply]);
  }
);

test("a longer answer arrives exactly once", async () => {
  claude.reply = () => answer("This answer is longer than 20 characters.");
  const chat = fakeChat({ text: "Question" });

  await handleText(chat.ctx);

  expect(chat.visible()).toEqual(["This answer is longer than 20 characters."]);
});

test("a closing sentence right after a tool call arrives", async () => {
  claude.reply = () =>
    turn(
      text("Let me check that for you, one moment."),
      toolUse("Bash", { command: "true", description: "Check" }),
      text("Done, everything is running normally.")
    );
  const chat = fakeChat({ text: "Question" });

  await handleText(chat.ctx);

  expect(chat.visible()).toEqual([
    "Let me check that for you, one moment.",
    "Done, everything is running normally.",
  ]);
});

test("a long closing text right after a tool call arrives in full", async () => {
  const long = "word ".repeat(1500).trim();
  claude.reply = () =>
    turn(
      text("Let me check that for you, one moment."),
      toolUse("Bash", { command: "true", description: "Check" }),
      text(long)
    );
  const chat = fakeChat({ text: "Question" });

  await handleText(chat.ctx);

  expect(chat.visible().slice(1).join("")).toBe(long);
});

test("a short answer is redacted like any other", async () => {
  claude.reply = () => answer(TELEGRAM_TOKEN);
  const chat = fakeChat({ text: "Question" });

  await handleText(chat.ctx);

  expect(chat.visible()).toEqual(["[REDACTED]"]);
});

test("blank text before a tool call sends no message", async () => {
  claude.reply = () =>
    turn(
      text("\n\n"),
      toolUse("Bash", { command: "true", description: "Check" }),
      text("Ja.")
    );
  const chat = fakeChat({ text: "Question" });

  await handleText(chat.ctx);

  expect(chat.visible()).toEqual(["Ja."]);
});

test("a short answer arrives when Telegram rejects the HTML", async () => {
  claude.reply = () => answer("Ja.");
  const chat = fakeChat({ text: "Question", rejectHtml: true });

  await handleText(chat.ctx);

  expect(chat.visible()).toEqual(["Ja."]);
});
