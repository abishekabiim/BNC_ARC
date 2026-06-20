import type { GenerateResponse, ClarifyResult } from "./types";
import { loadSettings, getActiveConfig } from "./lib/settings";

/**
 * Ask the backend whether a prompt needs clarification before generating.
 * Fail-open: any network/parse error resolves to needsClarification:false so
 * the chat can always fall through to generation.
 */
export async function clarifyPrompt(prompt: string): Promise<ClarifyResult> {
  const config = getActiveConfig(loadSettings());
  const body: Record<string, string> = { prompt };
  if (config) {
    body.provider = config.provider;
    body.apiKey = config.apiKey;
    body.model = config.model;
  }
  try {
    const res = await fetch("/api/clarify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return { needsClarification: false };
    return (await res.json()) as ClarifyResult;
  } catch {
    return { needsClarification: false };
  }
}

export async function modifyCode(
  currentCode: string,
  instruction: string,
  onStatus?: (msg: string) => void,
): Promise<GenerateResponse> {
  const config = getActiveConfig(loadSettings());

  const body: Record<string, string> = { currentCode, instruction };
  if (config) {
    body.provider = config.provider;
    body.apiKey   = config.apiKey;
    body.model    = config.model;
  }

  return new Promise((resolve, reject) => {
    fetch("/api/modify", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "text/event-stream" },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (!res.ok) {
          return res.json()
            .then((j: { error?: string }) => { throw new Error(j.error ?? `HTTP ${res.status}`); })
            .catch(() => { throw new Error(`HTTP ${res.status}`); });
        }
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        function pump(): void {
          reader.read().then(({ done, value }) => {
            if (done) { reject(new Error("Stream ended without a result.")); return; }
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split("\n\n");
            buffer = parts.pop() ?? "";
            for (const part of parts) {
              for (const line of part.split("\n")) {
                if (!line.startsWith("data: ")) continue;
                try {
                  const event = JSON.parse(line.slice(6)) as Record<string, unknown>;
                  if (event.type === "status" && onStatus) onStatus(event.message as string);
                  else if (event.type === "done") resolve(event as unknown as GenerateResponse);
                  else if (event.type === "error") reject(new Error(event.message as string));
                } catch { /* ignore malformed SSE */ }
              }
            }
            pump();
          }).catch(reject);
        }
        pump();
      })
      .catch(reject);
  });
}

export async function generateCode(
  prompt: string,
  onStatus?: (msg: string) => void,
  imageBase64?: string,
  imageMimeType?: string,
): Promise<GenerateResponse> {
  const config = getActiveConfig(loadSettings());

  const body: Record<string, string> = { prompt };
  if (config) {
    body.provider = config.provider;
    body.apiKey   = config.apiKey;
    body.model    = config.model;
  }
  if (imageBase64)  body.imageBase64  = imageBase64;
  if (imageMimeType) body.imageMimeType = imageMimeType;

  return new Promise((resolve, reject) => {
    fetch("/api/generate", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "accept": "text/event-stream",
      },
      body: JSON.stringify(body),
    })
      .then((res) => {
        if (!res.ok) {
          return res
            .json()
            .then((j: { error?: string }) => {
              throw new Error(j.error ?? `HTTP ${res.status}`);
            })
            .catch(() => {
              throw new Error(`HTTP ${res.status}`);
            });
        }

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        function pump(): void {
          reader
            .read()
            .then(({ done, value }) => {
              if (done) {
                reject(new Error("Stream ended without a result."));
                return;
              }

              buffer += decoder.decode(value, { stream: true });

              // SSE messages are separated by double newlines.
              const parts = buffer.split("\n\n");
              buffer = parts.pop() ?? "";

              for (const part of parts) {
                for (const line of part.split("\n")) {
                  if (!line.startsWith("data: ")) continue;
                  try {
                    const event = JSON.parse(line.slice(6)) as Record<string, unknown>;
                    if (event.type === "status" && onStatus) {
                      onStatus(event.message as string);
                    } else if (event.type === "done") {
                      resolve(event as unknown as GenerateResponse);
                    } else if (event.type === "error") {
                      reject(new Error(event.message as string));
                    }
                  } catch {
                    // ignore malformed SSE line
                  }
                }
              }

              pump();
            })
            .catch(reject);
        }

        pump();
      })
      .catch(reject);
  });
}
