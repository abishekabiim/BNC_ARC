/**
 * A request the backend holds open (the engine waiting for the user's answer) must still be
 * answered when the wait is over, and must stop being watched when the caller goes away.
 *
 * What the REQUEST's "close" means has changed between Node versions (on this machine's
 * Node 24 it fired only after the reply; in others it can fire once the request has been
 * read, and a held GET that stops watching there never answers). holdOpen listens to the
 * RESPONSE's "close", which is the connection going away — these tests hold that it does.
 */
import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdOpen } from "./ask";

let server: ReturnType<ReturnType<typeof express>["listen"]>;
let base = "";
let answered = false;
let watching = 0;

beforeAll(async () => {
  const app = express();
  app.get("/held", (req, res) => {
    watching++;
    holdOpen(res, {
      everyMs: 20,
      check: () => (answered ? { state: "answered" } : null),
      timeoutMs: Number(req.query.wait) || 150,
      onTimeout: () => ({ state: "waiting" }),
      onGone: () => { watching--; },
    });
  });
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

describe("a request held open", () => {
  it("is answered when its wait is over - it is not dropped the moment it has been read", async () => {
    answered = false;
    const t0 = Date.now();
    const r = await (await fetch(`${base}/held?wait=150`)).json();
    expect(r).toEqual({ state: "waiting" });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(120);
  });

  it("is answered as soon as there is something to say", async () => {
    answered = false;
    setTimeout(() => { answered = true; }, 60);
    const t0 = Date.now();
    const r = await (await fetch(`${base}/held?wait=5000`)).json();
    expect(r).toEqual({ state: "answered" });
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it("stops being watched when the caller hangs up", async () => {
    answered = false;
    watching = 0;
    const gone = new AbortController();
    const pending = fetch(`${base}/held?wait=5000`, { signal: gone.signal }).catch(() => "aborted");
    await new Promise((r) => setTimeout(r, 80));
    expect(watching).toBe(1);
    gone.abort();
    expect(await pending).toBe("aborted");
    await new Promise((r) => setTimeout(r, 120));
    expect(watching).toBe(0);
  });
});
