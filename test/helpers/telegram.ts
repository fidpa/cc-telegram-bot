/**
 * In-memory chat that records what the bot sends. It offers the two shapes the
 * code uses: a handler context (`ctx`) and a bot with only `api` (`bot`).
 */

import type { Bot, Context } from "grammy";

export interface FakeChat {
  /** Text of the messages visible in the chat right now, oldest first. */
  visible: () => string[];
  /** Every text that was sent or edited, including deleted messages. */
  sent: string[];
  ctx: Context;
  bot: Bot;
}

export function fakeChat(
  options: {
    chatId?: number;
    text?: string;
    message?: Record<string, unknown>;
    rejectHtml?: boolean;
  } = {}
): FakeChat {
  const { chatId = 42, rejectHtml = false } = options;
  const messages = new Map<number, string>();
  const sent: string[] = [];
  let nextId = 1;

  const accept = (text: string, extra?: { parse_mode?: string }) => {
    if (rejectHtml && extra?.parse_mode === "HTML") {
      throw new Error("400: Bad Request: can't parse entities");
    }
    if (text.length > 4096) {
      throw new Error("400: Bad Request: MESSAGE_TOO_LONG");
    }
    sent.push(text);
  };

  const api = {
    token: "test-token",
    sendMessage: async (
      _chat: number,
      text: string,
      extra?: { parse_mode?: string }
    ) => {
      accept(text, extra);
      const message_id = nextId++;
      messages.set(message_id, text);
      return { message_id, chat: { id: chatId }, text };
    },
    editMessageText: async (
      _chat: number,
      id: number,
      text: string,
      extra?: { parse_mode?: string }
    ) => {
      accept(text, extra);
      messages.set(id, text);
      return true;
    },
    deleteMessage: async (_chat: number, id: number) => messages.delete(id),
    sendChatAction: async () => true,
  };

  const ctx = {
    api,
    chat: { id: chatId, type: "private" },
    from: { id: 42, username: "tester" },
    message: { text: options.text, ...options.message },
    getFile: async () => ({ file_path: "file" }),
    reply: (text: string, extra?: { parse_mode?: string }) =>
      api.sendMessage(chatId, text, extra),
    replyWithChatAction: async () => true,
  };

  return {
    visible: () => [...messages.values()],
    sent,
    ctx: ctx as unknown as Context,
    bot: { api } as unknown as Bot,
  };
}
