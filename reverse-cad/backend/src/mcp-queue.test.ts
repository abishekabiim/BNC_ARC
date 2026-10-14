import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { McpQueue, MCP_MAX_ATTEMPTS, MCP_MAX_INTERRUPTIONS } from "./mcp-queue";

// A queue with a controllable clock and no persistence.
function mk(opts: { max?: number; persistPath?: string | null } = {}) {
  let t = 1_000_000;
  const q = new McpQueue({ persistPath: null, now: () => t, ...opts });
  return { q, tick: (ms: number) => { t += ms; } };
}

describe("McpQueue — claiming", () => {
  it("claims FIFO and atomically (a second claim never returns the same request)", () => {
    const { q } = mk();
    const a = q.enqueue({ prompt: "a" });
    const b = q.enqueue({ prompt: "b" });
    expect(q.claimNext("worker")?.id).toBe(a.id);
    expect(q.claimNext("external")?.id).toBe(b.id);
    expect(q.claimNext("worker")).toBeUndefined();
    expect(q.counts()).toEqual({ pending: 0, claimed: 2, done: 0, error: 0 });
    expect(q.get(a.id)?.claimedBy).toBe("worker");
    expect(q.get(b.id)?.claimedBy).toBe("external");
  });

  it("normalises effort and reports queue position for pending requests only", () => {
    const { q } = mk();
    const a = q.enqueue({ prompt: "a", effort: "bogus" });
    const b = q.enqueue({ prompt: "b", effort: "xhigh" });
    expect(a.effort).toBe("high");
    expect(b.effort).toBe("xhigh");
    expect(q.positionOf(a.id)).toBe(1);
    expect(q.positionOf(b.id)).toBe(2);
    q.claimNext("worker");
    expect(q.positionOf(a.id)).toBeNull();
    expect(q.positionOf(b.id)).toBe(1);
  });

  it("complete() marks done or error and clears the child pid", () => {
    const { q } = mk();
    const a = q.enqueue({ prompt: "a" });
    q.claimNext("worker");
    q.setChildPid(a.id, 4242);
    expect(q.get(a.id)?.childPid).toBe(4242);
    expect(q.complete(a.id)?.status).toBe("done");
    expect(q.get(a.id)?.childPid).toBeUndefined();
    const b = q.enqueue({ prompt: "b" });
    q.claimNext("worker");
    expect(q.complete(b.id, "boom")).toMatchObject({ status: "error", error: "boom" });
    expect(q.complete("nope")).toBeUndefined();
  });
});

describe("McpQueue — duplicate prompts", () => {
  it("finds an unfinished request for the same prompt, ignoring case and punctuation", () => {
    const { q } = mk();
    const first = q.enqueue({ prompt: "create a sugarcane machine" });
    expect(q.findActiveDuplicate("Create a sugarcane machine!")?.id).toBe(first.id);
    // Still a duplicate once the worker has it — that is the case that matters,
    // since a second entry would preempt and kill the build already running.
    q.claimNext("worker");
    expect(q.findActiveDuplicate("create a sugarcane machine")?.id).toBe(first.id);
  });

  it("does not attach to a finished request, a different prompt, or one built from a photo", () => {
    const { q } = mk();
    const done = q.enqueue({ prompt: "a bolt" });
    q.claimNext("worker");
    q.complete(done.id);
    expect(q.findActiveDuplicate("a bolt")).toBeUndefined();

    // A photo request is only a duplicate of the SAME photo.
    q.enqueue({ prompt: "a bolt", imagePath: "C:/tmp/ref.png", imageHash: "aaa" });
    expect(q.findActiveDuplicate("a bolt")).toBeUndefined();
    expect(q.findActiveDuplicate("a bolt", "bbb")).toBeUndefined();
    expect(q.findActiveDuplicate("a bolt", "aaa")?.prompt).toBe("a bolt");

    const live = q.enqueue({ prompt: "a nut" });
    expect(q.findActiveDuplicate("a nut")?.id).toBe(live.id);
    expect(q.findActiveDuplicate("a washer")).toBeUndefined();
    expect(q.findActiveDuplicate("   ")).toBeUndefined();
  });

  it("a check of a model against a drawing is not a duplicate of the build from that drawing", () => {
    const q = new McpQueue({ persistPath: null });
    const build = q.enqueue({ prompt: "create a 3d model of this drawing", imagePath: "C:/u/d-p1.png", imageHash: "abc" });
    expect(q.findActiveDuplicate("Create a 3D model of this drawing", "abc")?.id).toBe(build.id);
    expect(q.findActiveDuplicate("Create a 3D model of this drawing", "abc", "drawing-check")).toBeUndefined();
    const check = q.enqueue({
      prompt: "check this model against the drawing", imagePath: "C:/u/d-p1.png", imageHash: "abc",
      kind: "drawing-check", modelPath: "C:/u/d-model.dsl", checkPath: "C:/u/d-check.json",
    });
    expect([check.kind, check.modelPath, check.checkPath]).toEqual(["drawing-check", "C:/u/d-model.dsl", "C:/u/d-check.json"]);
    // asked for twice while it runs: the second attaches to the first
    expect(q.findActiveDuplicate("Check this model against the drawing", "abc", "drawing-check")?.id).toBe(check.id);
  });
});

describe("McpQueue — requeue / stale-claim reaper", () => {
  it("requeues a claimed request once, then fails it for good", () => {
    const { q } = mk();
    const a = q.enqueue({ prompt: "a" });
    q.claimNext("worker");
    expect(q.get(a.id)?.attempts).toBe(1);
    q.requeue(a.id, "lost");
    expect(q.get(a.id)).toMatchObject({ status: "pending", attempts: 1 });
    expect(q.get(a.id)?.claimedBy).toBeUndefined();
    q.claimNext("worker");
    expect(q.get(a.id)?.attempts).toBe(MCP_MAX_ATTEMPTS);
    q.requeue(a.id, "lost again");
    expect(q.get(a.id)?.status).toBe("error");
    expect(q.get(a.id)?.error).toMatch(/lost again — gave up after 2 attempts/);
  });

  it("requeue() is a no-op for requests that are not claimed", () => {
    const { q } = mk();
    const a = q.enqueue({ prompt: "a" });
    expect(q.requeue(a.id, "x")?.status).toBe("pending");
    expect(q.requeue("missing", "x")).toBeUndefined();
  });

  it("reaps only EXTERNAL claims older than the TTL; worker claims are left alone", () => {
    const { q, tick } = mk();
    const ext = q.enqueue({ prompt: "external" });
    const wrk = q.enqueue({ prompt: "worker" });
    const fresh = q.enqueue({ prompt: "fresh external" });
    q.claimNext("external"); // ext
    q.claimNext("worker");   // wrk
    tick(10 * 60_000);
    q.claimNext("external"); // fresh, claimed 10 min later
    tick(30 * 60_000);       // ext is 40 min old, fresh is 30 min old

    const touched = q.reapStale(35 * 60_000);
    expect(touched.map((r) => r.id)).toEqual([ext.id]);
    expect(q.get(ext.id)?.status).toBe("pending");
    expect(q.get(wrk.id)?.status).toBe("claimed");
    expect(q.get(fresh.id)?.status).toBe("claimed");
  });
});

describe("McpQueue — duplicate photo prompts", () => {
  it("attaches a re-sent identical photo instead of superseding the build in flight", () => {
    const { q } = mk();
    // Three submissions of the same board killed each other in turn: each new
    // one superseded the build running for the last, so nothing ever finished.
    const first = q.enqueue({ prompt: "create a CAD model of this object", imagePath: "C:/u/a.jpg", imageHash: "h1" });
    q.claimNext("worker");
    expect(q.findActiveDuplicate("create a cad model of this object", "h1")?.id).toBe(first.id);
    // A different photo with the same words is a genuinely different request.
    expect(q.findActiveDuplicate("create a cad model of this object", "h2")).toBeUndefined();
  });
});

describe("McpQueue — cancel on refresh", () => {
  it("abandons every pending and claimed request, leaving finished ones alone", () => {
    const { q } = mk();
    const done = q.enqueue({ prompt: "old" });
    q.claimNext("worker");
    q.complete(done.id);
    const running = q.enqueue({ prompt: "running" });
    q.claimNext("worker");
    const waiting = q.enqueue({ prompt: "waiting" });

    const cancelled = q.cancelAll("Cancelled — the browser was refreshed.");
    expect(cancelled.map((r) => r.id).sort()).toEqual([running.id, waiting.id].sort());
    expect(q.get(running.id)?.status).toBe("error");
    expect(q.get(waiting.id)?.status).toBe("error");
    expect(q.get(running.id)?.claimedBy).toBeUndefined();
    // A model already delivered is not undone by a refresh.
    expect(q.get(done.id)?.status).toBe("done");
    expect(q.counts()).toMatchObject({ pending: 0, claimed: 0 });
  });
});

describe("McpQueue — interruptions", () => {
  it("hands the attempt back when the BACKEND is what failed, up to its own cap", () => {
    const { q } = mk();
    const r = q.enqueue({ prompt: "create a sugarcane machine" });
    // A restart mid-run is not evidence the prompt is bad — four of these in a
    // row once failed the same prompt without one real attempt ever finishing.
    for (let i = 0; i < MCP_MAX_INTERRUPTIONS - 1; i++) {
      q.claimNext("worker");
      q.requeue(r.id, "worker child lost across a backend restart", { interrupted: true });
      expect(q.get(r.id)?.status).toBe("pending");
    }
    // A genuine attempt still counts normally after all that churn.
    q.claimNext("worker");
    expect(q.get(r.id)?.attempts).toBe(1);

    // …but the interruption cap does eventually stop a crash loop.
    q.requeue(r.id, "worker child lost across a backend restart", { interrupted: true });
    q.claimNext("worker");
    q.requeue(r.id, "worker child lost across a backend restart", { interrupted: true });
    expect(q.get(r.id)).toMatchObject({ status: "error" });
    expect(q.get(r.id)?.error).toMatch(/gave up after \d+ interruptions/);
  });
});

describe("McpQueue — trimming", () => {
  it("drops finished entries oldest-first and never drops pending or claimed ones", () => {
    const { q } = mk({ max: 3 });
    const d1 = q.enqueue({ prompt: "done-1" });
    q.claimNext("worker"); q.complete(d1.id);
    const p1 = q.enqueue({ prompt: "pending-1" });
    const c1 = q.enqueue({ prompt: "claimed-1" });
    // Claim c1 (skipping p1 would break FIFO, so claim p1 first then requeue it).
    q.claimNext("worker"); q.requeue(p1.id, "test");
    q.claimNext("worker"); // c1 is now claimed (p1 back to pending goes after? no — FIFO by array order)
    const ids = () => q.list().map((r) => r.id);
    expect(ids()).toEqual([d1.id, p1.id, c1.id]);
    q.enqueue({ prompt: "pending-2" });
    q.enqueue({ prompt: "pending-3" });
    // Over the cap of 3 → only d1 (finished) can be dropped; the rest survive.
    expect(ids()).not.toContain(d1.id);
    expect(q.list().length).toBe(4);
    expect(q.list().every((r) => r.status === "pending" || r.status === "claimed")).toBe(true);
  });
});

describe("McpQueue — persistence", () => {
  it("round-trips through disk, keeps ids monotonic, requeues external claims and returns worker claims for adoption", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mcpq-")), "queue.json");
    const q1 = new McpQueue({ persistPath: file });
    const a = q1.enqueue({ prompt: "worker-claimed" });
    const b = q1.enqueue({ prompt: "external-claimed" });
    const c = q1.enqueue({ prompt: "still pending" });
    const d = q1.enqueue({ prompt: "already done" });
    q1.claimNext("worker"); q1.setChildPid(a.id, 777);
    q1.claimNext("external");
    // d is done: claim c & d out of order is not possible, so complete d via a direct claim sequence.
    q1.claimNext("worker"); // c
    q1.claimNext("worker"); // d
    q1.complete(d.id);
    q1.requeue(c.id, "put back for the test");

    const q2 = new McpQueue({ persistPath: file });
    const adoptable = q2.load();
    expect(adoptable.map((r) => r.id)).toEqual([a.id]);
    expect(q2.get(a.id)).toMatchObject({ status: "claimed", claimedBy: "worker", childPid: 777 });
    expect(q2.get(b.id)?.status).toBe("pending"); // external claim handed back
    expect(q2.get(c.id)?.status).toBe("pending");
    expect(q2.get(d.id)?.status).toBe("done");
    // New ids continue after the persisted ones — a browser polling an old id never collides.
    const e = q2.enqueue({ prompt: "after restart" });
    expect(Number(e.id)).toBeGreaterThan(Number(d.id));
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });

  it("survives a corrupt persistence file", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mcpq-")), "queue.json");
    fs.writeFileSync(file, "{not json");
    const logs: string[] = [];
    const q = new McpQueue({ persistPath: file, log: (m) => logs.push(m) });
    expect(q.load()).toEqual([]);
    expect(logs.length).toBe(1);
    expect(q.enqueue({ prompt: "ok" }).id).toBe("1");
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});
