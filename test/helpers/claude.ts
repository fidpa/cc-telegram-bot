/**
 * Stand-in for the Agent SDK's query(), installed by test/setup.ts.
 *
 * A test sets `claude.reply` to the turn it needs. The event objects carry only
 * the fields src/session.ts reads.
 */

type Turn = (prompt: string) => AsyncIterable<unknown>;

export const claude: { prompts: string[]; reply: Turn } = {
  /** Every prompt that reached Claude, in order. */
  prompts: [],
  reply: () => answer("ok"),
};

export function fakeQuery({ prompt }: { prompt: string }): AsyncIterable<unknown> {
  claude.prompts.push(prompt);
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
