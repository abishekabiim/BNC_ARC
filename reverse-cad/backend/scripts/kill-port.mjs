/**
 * Cross-platform port killer — always runs before `npm run dev`.
 * Unconditionally kills any process holding the port, then waits for release.
 */
import { execSync, spawnSync } from "child_process";

const port = Number(process.argv[2] || 4000);

if (process.platform === "win32") {
  // Get all PIDs owning connections on this port (Listen + TimeWait + etc.)
  const ps = spawnSync("PowerShell", [
    "-NoProfile", "-NonInteractive", "-Command",
    `Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue ` +
    `| Select-Object -ExpandProperty OwningProcess ` +
    `| Sort-Object -Unique ` +
    `| Where-Object { $_ -gt 4 }`,   // skip PID 0 (kernel) and system PIDs
  ], { encoding: "utf8" });

  const pids = (ps.stdout || "").trim().split(/\r?\n/).map(Number).filter(Boolean);

  if (pids.length > 0) {
    console.log(`[predev] killing PIDs ${pids.join(", ")} holding port ${port}…`);
    for (const pid of pids) {
      try {
        execSync(`taskkill /F /PID ${pid}`, { stdio: "ignore" });
      } catch { /* already gone */ }
    }
    // Give the OS time to fully release the socket
    await new Promise((r) => setTimeout(r, 1200));
  }
} else {
  try {
    const out = execSync(`lsof -ti:${port}`, { encoding: "utf8" }).trim();
    if (out) {
      console.log(`[predev] killing PIDs ${out.replace(/\n/g, " ")} holding port ${port}…`);
      execSync(`echo "${out}" | xargs kill -9`, { stdio: "ignore" });
      await new Promise((r) => setTimeout(r, 600));
    }
  } catch { /* port already free */ }
}
