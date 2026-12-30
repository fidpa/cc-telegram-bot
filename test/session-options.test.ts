import { afterEach, beforeEach, expect, test } from "bun:test";
import { homedir } from "os";
import { ASK_USER_SERVER_KEY, BOT_ID, MCP_SERVERS } from "../src/config";
import { handleText } from "../src/handlers/text";
import { getSession } from "../src/session";
import type { McpStdioConfig } from "../src/types";
import { answer, claude } from "./helpers/claude";
import { fakeChat } from "./helpers/telegram";

beforeEach(async () => {
  await getSession(42).kill();
  claude.options.length = 0;
});

const configured = { ...MCP_SERVERS };
afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  for (const name of Object.keys(MCP_SERVERS)) delete MCP_SERVERS[name];
  Object.assign(MCP_SERVERS, configured);
});

// This shows that the bot asks for it. Whether the CLI complies needs a real session.
test("a session asks for the bot's own MCP servers only", async () => {
  claude.reply = () => answer("ok");

  await handleText(fakeChat({ text: "Question" }).ctx);

  expect(claude.options).toHaveLength(1);
  expect(claude.options[0]!.strictMcpConfig).toBe(true);
});

test("keywords in the message raise the thinking level", async () => {
  claude.reply = () => answer("ok");

  for (const text of ["Question", "Think about it", "Ultrathink about it"]) {
    await handleText(fakeChat({ text }).ctx);
  }

  expect(claude.options.map(({ thinking, effort }) => [thinking?.type, effort])).toEqual([
    ["disabled", undefined],
    ["adaptive", "high"],
    ["adaptive", "max"],
  ]);
});

// On the command line, other users of the machine could read their env and headers.
test("a session does not put the MCP servers on the command line", async () => {
  claude.reply = () => answer("ok");

  await handleText(fakeChat({ text: "Question" }).ctx);

  expect(claude.options).toHaveLength(1);
  expect(claude.options[0]!.mcpServersDelivery).toBe("initialize");
});

test("ask-user gets the user and its own settings, not the bot's environment", async () => {
  claude.reply = () => answer("ok");
  process.env.ANTHROPIC_API_KEY = "test-key-not-real";
  MCP_SERVERS[ASK_USER_SERVER_KEY] = { command: "bun", env: { EXTRA: "1" } };

  await handleText(fakeChat({ text: "Question" }).ctx);

  expect(claude.options).toHaveLength(1);
  const { env } = claude.options[0]!.mcpServers![ASK_USER_SERVER_KEY] as McpStdioConfig;
  // Names only: a failure must not print the values of a real environment.
  expect(Object.keys(env!).sort()).toEqual(["ASK_USER_USER_ID", "BOT_ID", "EXTRA", "HOME"]);
  expect(env!.ASK_USER_USER_ID).toBe("42");
  expect(env!.BOT_ID).toBe(BOT_ID);
  expect(env!.HOME).toBe(homedir());
});
