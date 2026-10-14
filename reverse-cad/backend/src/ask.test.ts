/**
 * The engine's one question to the user — the draft angle of a plastic or cast part — and the
 * answer coming back: what is stored, and where a waiting question stands.
 */
import { describe, expect, it } from "vitest";
import { askState, cleanAnswer, cleanQuestion, publicQuestion } from "./ask";
import { McpQueue } from "./mcp-queue";

const MIN = 60_000;

describe("a question as it is stored", () => {
  it("is trimmed to one line, with at most six short suggestions", () => {
    expect(cleanQuestion({ text: "  This is an ABS moulding.\n What draft angle?  ", suggestions: ["1", " 1.5 ", "2", "1"], unit: "°" }))
      .toEqual({ text: "This is an ABS moulding. What draft angle?", suggestions: ["1", "1.5", "2"], unit: "°" });
    expect(cleanQuestion({ text: "Angle?", suggestions: "1,1.5,2" })?.suggestions).toEqual(["1", "1.5", "2"]);       // as the CLI's flag gives them
    expect(cleanQuestion({ text: "Angle?", suggestions: ["1", "2", "3", "4", "5", "6", "7"] })?.suggestions).toHaveLength(6);
    expect(cleanQuestion({ text: "x".repeat(900) })?.text).toHaveLength(500);
  });

  it("is nothing without a text", () => {
    expect(cleanQuestion({ suggestions: ["1"] })).toBeNull();
    expect(cleanQuestion({ text: "   " })).toBeNull();
    expect(cleanQuestion("What draft angle?")).toBeNull();
    expect(cleanQuestion(null)).toBeNull();
  });
});

describe("an answer as it is stored", () => {
  it("is what was typed, tidied - a number counts", () => {
    expect(cleanAnswer({ answer: "  1.5 deg " })).toBe("1.5 deg");
    expect(cleanAnswer({ answer: 2 })).toBe("2");
    expect(cleanAnswer({ answer: "0" })).toBe("0");                    // "no draft" is an answer
  });

  it("is nothing when nothing was said", () => {
    expect(cleanAnswer({ answer: "   " })).toBeNull();
    expect(cleanAnswer({})).toBeNull();
    expect(cleanAnswer(null)).toBeNull();
  });
});

describe("where a question stands", () => {
  const queue = (now: () => number) => new McpQueue({ persistPath: null, now });

  it("waits, is answered once, and the same question asked again changes nothing", () => {
    let t = 1_000_000;
    const q = queue(() => t);
    const r = q.enqueue({ prompt: "create a 3D model of this image", imagePath: "C:/u/a-p1.png" });
    expect(askState(r, t)).toEqual({ state: "none" });

    expect(q.ask(r.id, { text: "What draft angle?", suggestions: ["1", "1.5", "2"] })?.created).toBe(true);
    t += 2 * MIN;
    expect(askState(q.get(r.id), t, 15 * MIN)).toEqual({ state: "waiting", leftMs: 13 * MIN });
    // (the engine re-runs its command while it waits: the clock is not restarted)
    expect(q.ask(r.id, { text: "What draft angle?", suggestions: ["1", "1.5", "2"] })?.created).toBe(false);
    expect(q.get(r.id)?.question?.askedAt).toBe(1_000_000);

    expect(q.answer(r.id, "1.5")).toBe(true);
    expect(askState(q.get(r.id), t, 15 * MIN)).toEqual({ state: "answered", answer: "1.5" });
    expect(q.answer(r.id, "2")).toBe(false);                            // answered is answered
    expect(q.get(r.id)?.question).toMatchObject({ answer: "1.5", answeredAt: t });
    expect(q.ask(r.id, { text: "What draft angle?" })?.created).toBe(false);    // asked again after the answer: it is still there
    expect(askState(q.get(r.id), t)).toEqual({ state: "answered", answer: "1.5" });
  });

  it("is given up on when nobody answers, and is over when the request is", () => {
    let t = 0;
    const q = queue(() => t);
    const r = q.enqueue({ prompt: "p", imagePath: "C:/u/a-p1.png" });
    q.ask(r.id, { text: "What draft angle?" });
    t = 15 * MIN;
    expect(askState(q.get(r.id), t, 15 * MIN)).toEqual({ state: "gave-up" });
    expect(publicQuestion(q.get(r.id)?.question, t, 15 * MIN)).toMatchObject({ answered: false, gaveUp: true });
    q.complete(r.id);
    expect(askState(q.get(r.id), t)).toEqual({ state: "closed" });
    expect(askState(undefined, t)).toEqual({ state: "closed" });        // a request the backend no longer has
  });

  it("there is nothing to answer when nothing was asked", () => {
    const q = queue(() => 0);
    const r = q.enqueue({ prompt: "p" });
    expect(q.answer(r.id, "1.5")).toBe(false);
    expect(q.ask("no-such-request", { text: "?" })).toBeUndefined();
  });

  it("the browser gets the question, its suggestions and - once given - the answer", () => {
    const q = queue(() => 500);
    const r = q.enqueue({ prompt: "p", imagePath: "C:/u/a-p1.png" });
    q.ask(r.id, { text: "What draft angle?", suggestions: ["1", "1.5", "2"], unit: "°" });
    expect(publicQuestion(q.get(r.id)?.question, 600)).toEqual({
      text: "What draft angle?", suggestions: ["1", "1.5", "2"], unit: "°", askedAt: 500, answered: false, answer: null, gaveUp: false,
    });
    q.answer(r.id, "2");
    expect(publicQuestion(q.get(r.id)?.question, 99 * MIN)).toMatchObject({ answered: true, answer: "2", gaveUp: false });
    expect(publicQuestion(undefined, 0)).toBeNull();
  });
});
