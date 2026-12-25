import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { startAlertSocket } from "../src/alert-socket";
import { ALERT_SOCKET_PATH, ALERT_USER_ID } from "../src/config";
import { handleAlert } from "../src/handlers/commands";
import { getSession } from "../src/session";
import { answer, claude, text, turn } from "./helpers/claude";
import { fakeChat, type FakeChat } from "./helpers/telegram";

// The rate limit counts per minute. Each test starts in a later minute, so
// that it does not inherit the count of the one before.
let clockOffset = 0;
const realNow = Date.now;
const clock = spyOn(Date, "now").mockImplementation(() => realNow() + clockOffset);

let group: FakeChat;
let stopSocket: () => void;

beforeEach(() => {
  clockOffset += 120_000;
  claude.prompts.length = 0;
  claude.reply = () => answer("Checked.");
  group = fakeChat({ chatId: -1001 });
  stopSocket = startAlertSocket(group.bot);
});

afterEach(async () => {
  stopSocket();
  await getSession(ALERT_USER_ID).kill();
});

async function sendAlert(message: string): Promise<void> {
  const socket = await Bun.connect({
    unix: ALERT_SOCKET_PATH,
    socket: { data() {} },
  });
  socket.write(JSON.stringify({ type: "disk", message }) + "\n");
  socket.end();
}

async function until(condition: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 300; i++) {
    if (condition()) return;
    await Bun.sleep(10);
  }
  throw new Error(`Timed out waiting: ${what}`);
}

const seen = (part: string) => claude.prompts.some((p) => p.includes(part));

/** Starts /alert with a turn that lasts until the returned function is called. */
function startManualAlert(): { finish: () => Promise<void> } {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  claude.reply = (prompt) =>
    prompt.includes("[MANUAL via /alert]")
      ? (async function* () {
          await held;
          yield* turn(text("Manual work done."));
        })()
      : answer("Checked.");

  const running = handleAlert(fakeChat({ text: "/alert look into it" }).ctx);
  return {
    finish: async () => {
      release();
      await running;
    },
  };
}

test("an alert is answered in the group", async () => {
  await sendAlert("DISK A");
  await until(() => group.visible().length === 1, "answer in the group");

  expect(group.visible()).toEqual(["Checked."]);
  expect(seen("DISK A")).toBe(true);
});

test("an alert during /alert waits and is then answered, as is the next one", async () => {
  await sendAlert("FIRST TODAY");
  await until(() => group.visible().length === 1, "first alert");

  const manual = startManualAlert();
  await until(() => seen("look into it"), "/alert reaches Claude");
  await sendAlert("DISK FULL");
  await Bun.sleep(300);
  expect(seen("DISK FULL")).toBe(false);

  await manual.finish();
  await until(() => seen("DISK FULL"), "waiting alert");
  await until(() => group.visible().length === 2, "answer to the waiting alert");

  await sendAlert("SERVICE DOWN");
  await until(() => group.visible().length === 3, "answer to the next alert");
  expect(seen("SERVICE DOWN")).toBe(true);
});

test("the first alert of the day waits for a running /alert too", async () => {
  // A day later than the previous tests, so the alert session starts over.
  const tomorrow = new Date(realNow() + 86_400_000).toISOString();
  const iso = spyOn(Date.prototype, "toISOString").mockReturnValue(tomorrow);
  try {
    const manual = startManualAlert();
    await until(() => seen("look into it"), "/alert reaches Claude");
    await sendAlert("DISK FULL");
    await Bun.sleep(300);
    expect(seen("DISK FULL")).toBe(false);

    await manual.finish();
    await until(() => group.visible().length === 1, "answer to the waiting alert");
    expect(seen("DISK FULL")).toBe(true);
  } finally {
    iso.mockRestore();
  }
});

test("/alert and an alert at the same moment run one after the other", async () => {
  await sendAlert("FIRST TODAY");
  await until(() => group.visible().length === 1, "first alert");

  const manual = startManualAlert();
  await sendAlert("DISK FULL");
  await Bun.sleep(300);
  expect(claude.prompts.filter((p) => !p.includes("FIRST TODAY"))).toHaveLength(1);

  await manual.finish();
  await until(() => group.visible().length === 2, "answer to the waiting alert");
});

test("both paths hold the session before their request starts", async () => {
  const session = getSession(ALERT_USER_ID);
  const heldAtStart: boolean[] = [];
  const send = spyOn(session, "sendMessageStreaming").mockImplementation(async () => {
    heldAtStart.push(session.isRunning);
    return "ok";
  });
  try {
    await handleAlert(fakeChat({ text: "/alert look into it" }).ctx);
    await sendAlert("DISK FULL");
    await until(() => heldAtStart.length === 2, "both requests");
    await until(() => !session.isRunning, "session released");

    expect(heldAtStart).toEqual([true, true]);
  } finally {
    send.mockRestore();
  }
});

test("several waiting alerts are answered in order", async () => {
  await sendAlert("FIRST TODAY");
  await until(() => group.visible().length === 1, "first alert");

  const manual = startManualAlert();
  await until(() => seen("look into it"), "/alert reaches Claude");
  for (const name of ["ALERT-1", "ALERT-2", "ALERT-3"]) {
    await sendAlert(name);
    await Bun.sleep(20);
  }
  await manual.finish();
  await until(() => group.visible().length === 4, "answers to all alerts");

  const order = claude.prompts.flatMap((p) => p.match(/ALERT-\d/g) ?? []);
  expect(order).toEqual(["ALERT-1", "ALERT-2", "ALERT-3"]);
});

test("more than ten alerts in a minute still hit the rate limit", async () => {
  for (let i = 0; i < 12; i++) {
    await sendAlert(`ALERT-${i}`);
    await Bun.sleep(5);
  }
  await until(() => group.visible().length === 10, "ten answers");
  await Bun.sleep(100);
  expect(group.visible()).toHaveLength(10);
});

test("the mocked clock is what the rate limit reads", () => {
  expect(clock).toHaveBeenCalled();
});
