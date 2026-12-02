# Deploying ANVIL DRAW 3D

The app runs as **one process**: the backend serves both the API and the built
page. That is the whole trick — the frontend asks for relative paths
(`/api/…`, and `new EventSource("/api/preview/stream")`), and in development
those only work because of the `server.proxy` block in
`frontend/vite.config.ts`. That proxy is **dev-only**; `vite build` emits plain
static files with no proxy in them. Serve the build from anywhere other than
the backend's own origin and every `/api` call lands on the static host, which
answers with `index.html` — the browser then rejects the event stream for not
being `text/event-stream`, and nothing works.

Keeping page and API on one origin removes that problem rather than
configuring around it.

## Build and run

```bash
# 1. the page
cd frontend
npm ci
npm run build          # -> frontend/dist

# 2. the server
cd ../backend
npm ci
npm run build          # -> backend/dist
npm start              # serves the API *and* the page
```

### Serving it under a sub-path

The commands above build for the site root. If the app is mounted somewhere
else — the AWC deployment serves it at `/2dto3d/` — build the page with
`VITE_BASE` and everything follows from it:

```bash
cd frontend
VITE_BASE=2dto3d npm run build          # -> /2dto3d/assets/…, /2dto3d/api/…
```

**Write it without slashes.** `VITE_BASE=/2dto3d/` works in PowerShell and on
Linux, but Git Bash on Windows rewrites a leading-slash value into a local
path, and the build then silently ships asset URLs like
`/C:/Users/you/AppData/Local/Programs/Git/2dto3d/assets/…`. The config accepts
`2dto3d`, `/2dto3d` and `/2dto3d/` and normalises all three, so the slash-free
form is the one that cannot go wrong.

What it covers: Vite rewrites the JS chunks, the 50 MB wasm and the web-worker
URLs; `src/base-path.ts` prefixes the ~36 absolute `/api/…` strings the code
contains, including the `EventSource` that carries the model push — that one
does not go through `fetch`, so a fetch-only prefix leaves the stream pointing
at the site root.

Verify before shipping: `frontend/dist/index.html` should reference
`/2dto3d/assets/…`, and the bundle should contain the base once as
`"/2dto3d/".replace(…)`. At the root (no `VITE_BASE`) none of this is
installed — `fetch` is left untouched.

The server prints which build it is serving:

```
CAD-as-Code backend  :4001  provider=anthropic
Serving the built app from …/frontend/dist — open http://localhost:4001
```

If it instead says *"No frontend build found; API only"*, `frontend/dist` is
missing — run the frontend build, or point `WEB_ROOT` at the build.

**Rebuild the frontend on every deploy.** The server serves whatever is in
`dist`; a stale build is served happily and silently.

### Restart, then prove the new process is the one answering

A build changes files on disk; the running server keeps what it loaded at
startup, `.env` included. Restart it (`systemctl restart …`, `nssm restart …`,
or stop and `npm start`), and then check — do not assume:

```bash
curl -s https://your-host/2dto3d/api/health
# {"status":"ok","provider":"anthropic"}   ← "groq" here means the old process is still up
```

If the old process is still holding the port, the new one exits at startup
with *"Port 4001 is already in use"* and nothing visibly changes. That is the
single most common way a correct deploy appears not to have worked.

### Verify the whole thing

```bash
node reverse-cad/scripts/deploy-doctor.mjs                                  # on the server
node reverse-cad/scripts/deploy-doctor.mjs https://your-host/2dto3d/        # through the proxy
```

It checks the build output, the `.env` (setting names only — it never prints a
key), whether an engine is available, `/api` routing, the page and its bundle,
SSE content-type and time to first byte, and the engine's own auth state. Each
`[FAIL]` names its fix; it exits 1 on any failure, so it can gate a deploy
script. Makes no model call, so nothing is billed.

## Environment

Set these in the host's environment or in `backend/.env`, never in a committed
file. `backend/.env` is git-ignored; keep it that way.

**The key decides how the generator reaches Claude.** Supply an
`ANTHROPIC_API_KEY` and chat generation uses it; leave it out and generation
goes through the installed Claude Code CLI on the subscription it is signed in
to. Nothing else has to change between the two, so the same build runs
keyless on a developer machine and keyed in production.

The **ARC engine** runs the Claude Code CLI with the MCP CAD tools, so that
binary must be installed on the host whichever way you configure the
generator. But it too can authenticate either way:

- `ARC_WORKER_USE_API_KEY=1` with an `ANTHROPIC_API_KEY` — the engine bills the
  key, no subscription involved, **one credential for the whole app**. An
  `ANTHROPIC_API_KEY` takes precedence over any stored claude.ai login, which
  the CLI states explicitly when both are present.
- `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` — the engine bills the
  subscription. Required if you have no API key.

Without the flag the key is **removed** from the engine's child process, so a
host given only a key gets an engine that refuses every job. The backend logs a
note at startup when it sees that combination, and
`GET /api/worker/status` names all three remedies.

| Variable | Needed | Notes |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | unless `ARC_WORKER_USE_API_KEY=1` | From `claude setup-token`. Authenticates the engine, and generation when no API key is set. |
| `ARC_WORKER_USE_API_KEY` | no | `1` runs the engine on `ANTHROPIC_API_KEY`, replacing the token. |
| `ANTHROPIC_API_KEY` | no | Set it and generation bills per token; omit it and generation runs on the subscription. |
| `LLM_PROVIDER` | with a key | `anthropic`. Only needed when a key is set *and* another vendor's key might also be — Groq is picked first by default and cannot see an uploaded drawing. |
| `LLM_TRANSPORT` | no | Override the automatic choice: `cli` ignores a key that is present, `api` insists on the key path. |
| `LLM_MODEL` | no | API path only. A model **id**, default `claude-sonnet-4-6`. |
| `CLAUDE_CLI_MODEL` | no | CLI path only. A model **alias** — `sonnet` (default), `opus`, `haiku`. |
| `CLAUDE_CLI_CONCURRENCY` | no | Simultaneous CLI calls, default 2. |
| `PORT` | no | Defaults to `4001`. Most hosts set this for you. |
| `WEB_ROOT` | no | Absolute path to the built page. Defaults to `../../frontend/dist` relative to the backend build. |

Start from `backend/.env.production.example`, which lays the two cases out
side by side with one blank to fill.

### Choosing between them

The same Claude either way; only the billing path and a few characteristics
differ. The usual split is **CLI locally** (no key to distribute, no per-token
cost while developing) and **API in production** (faster, and it scales past
one subscription):

| | CLI (`LLM_TRANSPORT=cli`) | API (`LLM_TRANSPORT=api`) |
|---|---|---|
| Credential | `CLAUDE_CODE_OAUTH_TOKEN` | `ANTHROPIC_API_KEY` |
| Billing | the subscription | per token |
| Model naming | aliases (`sonnet`) | ids (`claude-sonnet-4-6`) |
| Per-call overhead | ~25 k tokens of CLI preamble | none |
| Speed | slower — a plate took ~75 s | faster |
| Needs a binary on the host | yes | no |

The per-call overhead is the real cost of the CLI path: the binary re-sends its
own system prompt and tool definitions on every call, and one generation makes
several (research, generation, critique). On a subscription that is quota
rather than money, but it is why `CLAUDE_CLI_CONCURRENCY` exists.

**Model ids are not shared between the two.** The CLI resolves its own
catalogue, and an API-style id the subscription doesn't carry fails the entire
call with *"It may not exist or you may not have access to it"* —
`claude-sonnet-4-5` does exactly that today. Use an alias on the CLI path.

### Python and CadQuery — only for legacy models

**Since 2026-12-02 chat generation emits the DSL, not CadQuery.** Both paths —
AI chat and the ARC engine's drawing → 3D — now compile through the OpenCascade
kernel, so a fresh deployment needs **no Python at all**.

Python is still needed for exactly one thing: an **in-place edit of a model
generated as CadQuery before that change**. Such an edit goes back to the model
as Python (the call carries `language: "python"`) and is compiled by the
CadQuery executor. Without Python it returns 200 with the code, no geometry,
and a warning — easy to mistake for a model that failed to render:

```
[cadquery] attempt 1 failed: Python + CadQuery not found. Tried: py, python, python3
```

So install Python 3 and `pip install cadquery` only if the library carries
Python-era models you still want to edit in place. For a new deployment, skip
it — nothing else on either path uses Python.

## Behind nginx, Cloudflare, or a hosting router

The app's live status and the model push are **server-sent events**, and the
default proxy settings break them. The three SSE routes set
`X-Accel-Buffering: no`, send a priming comment, and heartbeat every 15 s, but
nginx needs telling as well:

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:4001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";

    # SSE: without these the stream is buffered and the browser sees nothing,
    # then the connection is cut mid-generation.
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 15m;   # a build can be quiet for minutes
}

location / {
    proxy_pass http://127.0.0.1:4001;
}
```

On Cloudflare, note the 100-second limit on a response that has sent no bytes;
the heartbeat keeps the stream under it, but a **non-streaming** `/api/generate`
call (one made without `Accept: text/event-stream`) can still exceed it.

## Before you put it on a public URL

**The API has no authentication.** Anyone who finds the address can generate
models on your Claude subscription. Put the gate at the edge, not in the app —
Cloudflare Access, your host's own password protection, or nginx:

```nginx
auth_basic           "ANVIL DRAW 3D";
auth_basic_user_file /etc/nginx/.htpasswd;
```

Edge protection also leaves the loopback path open, which matters: the ARC
worker talks to `127.0.0.1:<PORT>` directly and would otherwise be locked out
of its own backend.

## Running the drawing → 3D engine live

Everything above gives you the viewer, the editor, the exports and chat
generation. The ARC worker — the part that turns an uploaded drawing into a
part — needs more, because it is not a web service: it spawns the **Claude Code
CLI as a child process** with the repository as its working directory
(`mcp-worker.ts`, `cwd: repoRoot`), and that process reads and writes the
checkout for up to 30 minutes a job.

So it cannot run on a PaaS container. It needs a VM you keep.

### The machine

| | |
|---|---|
| Shape | A VM with a persistent disk — not a container with an ephemeral filesystem |
| vCPU | 4 minimum. Kernel builds are CPU-bound and effectively single-threaded per build, and a stuck one holds a core until it is killed |
| RAM | 8 GB. OpenCascade on a large assembly is the high-water mark |
| Disk | 20 GB. `backend/assets` is already 242 MB and grows with every part; `node_modules` and the 50 MB WASM sit on top |
| OS | **Windows Server** keeps everything identical to the dev machine: BNC CAD runs, and job preemption uses `taskkill /T`, which takes the whole process tree. Linux works too — see the note at the end of this section |

### Install (Windows)

Install **Node 20+**, **BNC CAD** (or FreeCAD), **Python 3 + CadQuery** only if
you need the legacy-model edits above, and
**Claude Code** — the CLI is not optional any more, it is how the app reaches
Claude at all — then:

```powershell
git clone <your repo> C:\anvil
cd C:\anvil

# INSTALL ORDER MATTERS: frontend first. The backend takes opencascade.js as a
# `file:../frontend/node_modules/opencascade.js` dependency, so installing the
# backend first links nothing and the kernel fails to load.
cd reverse-cad\frontend ; npm ci ; npm run build
cd ..\backend           ; npm ci ; npm run build
cd ..\mcp-server        ; npm ci      # .mcp.json points into its node_modules
```

Check the kernel is found — the backend looks in `%ProgramFiles%\BNC CAD\bin\
BNCCADcmd.exe` and any `FreeCAD*\bin\FreeCADCmd.exe` automatically. If it sits
anywhere else, set `BNC_CAD_CMD` to its full path.

Install Claude Code with the **native installer or npm**, not the VS Code
extension: the extension path is what this dev machine resolves to today, and a
server has no VS Code. Confirm with `GET /api/worker/status`, which reports the
binary it found and where it came from.

> **On Linux instead:** everything has a POSIX branch and works, with two
> differences. BNC CAD is Windows-only, so parametric export runs on stock
> `freecadcmd` — fine unless the FCStd has to match the BNC CAD GUI exactly.
> And job preemption degrades: the POSIX branch of `defaultKillTree()` sends a
> plain `SIGTERM` to the direct child, so the CLI's grandchildren can survive.
> Use `KillMode=control-group` in the systemd unit.

### Authenticate the CLI — headless

There is no interactive terminal on a server, so mint a token instead of using
`/login`:

```bash
claude setup-token          # run once, locally or over SSH
```

Put the result in `backend/.env` as `CLAUDE_CODE_OAUTH_TOKEN=…`. This is the
credential for the whole app — chat generation and the engine both. The worker
preflights it on startup and refuses to claim jobs until it passes; check
`GET /api/worker/status`, which reports exactly why it is inactive.

(`ARC_WORKER_USE_API_KEY=1` would hand the engine an `ANTHROPIC_API_KEY` to
bill instead. Leave it off: it re-introduces the second meter this setup exists
to avoid, and there is no key to hand it.)

### `.mcp.json` — nothing to change

The repo-root `.mcp.json` names the CAD MCP server by a path **relative to the
repo root**, so it resolves on the VM as it does here:

```json
"args": ["reverse-cad/mcp-server/node_modules/tsx/dist/cli.mjs", …]
```

Two things it still depends on. `npm install` must have run in
`reverse-cad/mcp-server` — the path points into its `node_modules`. And the
engine must start from the repo root; it does (`cwd: repoRoot` in
`mcp-worker.ts`), but a human running `claude` from a subfolder would not.

Get this wrong and the worker still runs, with no tools to validate or push a
model — it looks busy and produces nothing. `GET /api/worker/status` is the
quickest check.

### Env

Copy `backend/.env.production.example` to `backend/.env` on the VM — it is the
deployment set, commented, with one value to fill in. Do not copy the dev
machine's `.env`: it carries that machine's own credentials.

| Variable | Set it to |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | the `claude setup-token` output — **unless** you set `ARC_WORKER_USE_API_KEY=1`, which authenticates the engine with the API key instead |
| `ARC_WORKER_USE_API_KEY` | `1` to put the engine on `ANTHROPIC_API_KEY` — the whole app on one credential and one meter |
| `ANTHROPIC_API_KEY` | the key, to bill generation per token — or leave it out to run generation on the subscription too |
| `LLM_PROVIDER` | `anthropic`, **if** you set a key and any other vendor's key could also be present |
| `CLAUDE_CLI_MODEL` | `sonnet` (an alias, not an API id). Ignored when a key is set |
| `ARC_AUTO_WORKER` | leave unset (`0` turns the engine off) |
| `BNC_CAD_CMD` | the kernel path, only if it is not where the backend looks |
| `ARC_WORKER_TIMEOUT_MS` | 30 min per job by default; raise for large assemblies |

With a key set you are on **two meters**: the key bills chat generation, the
token bills the engine. `ARC_WORKER_USE_API_KEY=1` collapses both onto the key.
Without a key there is one meter and one credential.

`buildChildEnv()` (engine) and `buildCliEnv()` (generator) each strip
`ANTHROPIC_API_KEY` from the child process they spawn, so a key in the
environment never reaches a CLI run by accident — it is used only on the API
path, deliberately.

**`LLM_PROVIDER` is about vendors, not transports.** It selects between Groq,
OpenAI, Kimi and the rest, each needing its own key, and none of them can see
an uploaded drawing. Set it to `anthropic` when you supply a key; leave it
unset on the keyless path, where it does nothing but mislead.

### Keep it running (Windows service)

`npm start` in an RDP session dies when the session ends. Register it as a
service instead — [NSSM](https://nssm.cc) is the least ceremony:

```powershell
nssm install AnvilDraw3D "C:\Program Files\nodejs\node.exe" "dist\index.js"
nssm set AnvilDraw3D AppDirectory C:\anvil\reverse-cad\backend
nssm set AnvilDraw3D AppStdout    C:\anvil\logs\out.log
nssm set AnvilDraw3D AppStderr    C:\anvil\logs\err.log
nssm set AnvilDraw3D Start        SERVICE_AUTO_START
nssm start AnvilDraw3D
```

Two things to get right:

- **Run it as a real user account, not `LocalSystem`.** The engine shells out to
  Claude Code, which reads its credentials from the user profile, and the
  parametric export launches BNC CAD. `LocalSystem` has neither.
- **Open the port**, or put IIS/nginx in front of it:
  `New-NetFirewallRule -DisplayName "Anvil" -Direction Inbound -LocalPort 4001 -Protocol TCP -Action Allow`

On Linux the equivalent is a systemd unit with `Restart=always` and
`KillMode=control-group`.

### Watch for stuck kernel builds

A cancelled or timed-out build can leave a `node` process running OpenCascade
at 100 % of a core indefinitely. Four of them took the dev machine to a crawl
on 12 Nov and made every later build appear to "stall".

On Windows, preempting a job runs `taskkill /T`, which takes the whole process
tree, so most strays are handled for you. What it does **not** reach is a build
nobody preempted — one that hung on its own, or was abandoned by a browser
refresh. When throughput drops:

```powershell
Get-Process node | Sort-Object CPU -Descending |
  Select-Object Id, StartTime, CPU -First 6
```

Anything burning a full core since before the current job is a stray. Leave the
service's own process alone. Go by start time — WMI is broken on the dev
machine, so command lines can't be read to tell them apart.

### One job at a time

The worker claims a single request at a time and preempts the running one when
a new prompt arrives. It is a single-user engine; several people prompting at
once will interrupt each other rather than queue politely.
