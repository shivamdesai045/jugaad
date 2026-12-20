import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const distDir = join(process.cwd(), "packages", "core", "dist");
const entries = readdirSync(distDir).filter((f) => f.endsWith(".js") || f.endsWith(".mjs"));

let totalRaw = 0;
let totalGzip = 0;

for (const file of entries.sort()) {
  const fullPath = join(distDir, file);
  const st = statSync(fullPath);
  if (!st.isFile()) continue;
  const buf = readFileSync(fullPath);
  const gz = gzipSync(buf, { level: 9 });
  totalRaw += buf.length;
  totalGzip += gz.length;
  console.log(`${file}: ${buf.length} B raw / ${gz.length} B gzip`);
}

console.log(`TOTAL @jugaad/core: ${totalRaw} B raw / ${totalGzip} B gzip`);
