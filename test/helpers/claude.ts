/**
 * Stand-in for the Agent SDK's query(), installed by test/setup.ts.
 *
 * A test sets `claude.reply` to the turn it needs. The event objects carry only
 * the fields src/session.ts reads.
 */

import type { Options } from "@anthropic-ai/claude-agent-sdk";

type Turn = (prompt: string) => AsyncIterable<unknown>;

export const claude: { prompts: string[]; options: Options[]; reply: Turn } = {
  /** Every prompt that reached Claude, in order. */
  prompts: [],
  /** The session options passed with each of these prompts. */
  options: [],
  reply: () => answer("ok"),
};

export function fakeQuery({
  prompt,
  options,
}: {
  prompt: string;
  options: Options;
}): AsyncIterable<unknown> {
  claude.prompts.push(prompt);
  claude.options.push(options);
  return claude.reply(prompt);
}

export function text(value: string): unknown {
  return assistant({ type: "text", text: value });
}

export function toolUse(name: string, input: Record<string, unknown>): unknown {
  return assistant({ type: "tool_use", id: "tool-1", name, input });
}

/** A complete turn: the given events, then the closing result event. */
export async function* turn(...events: unknown[]): AsyncGenerator<unknown> {
  yield* events;
  yield {
    type: "result",
    session_id: "test-session",
    total_cost_usd: 0,
    duration_ms: 1,
    usage: { input_tokens: 1, output_tokens: 1 },
  };
}

export function answer(value: string): AsyncGenerator<unknown> {
  return turn(text(value));
}

function assistant(block: unknown): unknown {
  return {
    type: "assistant",
    session_id: "test-session",
    message: { content: [block] },
  };
}
