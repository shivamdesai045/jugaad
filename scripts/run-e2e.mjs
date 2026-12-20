import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const host = "127.0.0.1";
const port = 4173;
const url = `http://${host}:${port}/`;

const viteBin = join(cwd, "node_modules", "vite", "bin", "vite.js");
const pwBin = join(cwd, "node_modules", "@playwright", "test", "cli.js");

const chromeCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];

const extraEnv = { ...process.env, PLAYWRIGHT_NO_WEBSERVER: "1" };
if (!process.env.CI && !extraEnv.PLAYWRIGHT_EXECUTABLE_PATH) {
  const localChrome = chromeCandidates.find((p) => existsSync(p));
  if (localChrome) {
    extraEnv.PLAYWRIGHT_EXECUTABLE_PATH = localChrome;
  }
}

async function waitForServer(targetUrl, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(targetUrl);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not respond at ${targetUrl} within ${timeoutMs}ms`);
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // ignore
    }
  }
}

const server = spawn(
  process.execPath,
  [viteBin, "preview", "--host", host, "--port", String(port), "--strictPort"],
  {
    cwd: join(cwd, "packages", "demo"),
    stdio: ["ignore", "ignore", "inherit"],
  },
);

let exitCode = 1;
try {
  await waitForServer(url);
  const child = spawn(process.execPath, [pwBin, "test", ...process.argv.slice(2)], {
    cwd,
    env: extraEnv,
    stdio: "inherit",
  });
  exitCode = await new Promise((resolve) => {
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
} finally {
  killTree(server.pid);
}

process.exit(exitCode);
