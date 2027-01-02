import { readSync } from "node:fs";
import { snapshot } from "../studio/storage";
process.umask(0o077);
const [command, target] = process.argv.slice(2);
if (!["backup", "restore"].includes(command) || !target)
  throw Error("Expected backup|restore /new/private/path");
if (process.stdin.isTTY)
  throw Error("Supply the binary key on stdin from a private file");
const key = Buffer.alloc(33);
let n = 0;
try {
  while (n < key.length) {
    const count = readSync(0, key, n, key.length - n, null);
    if (!count) break;
    n += count;
  }
  snapshot(
    process.env.STUDIO_DIR || "",
    target,
    key.subarray(0, n),
    command === "restore",
  );
} finally {
  key.fill(0);
}
console.log("Studio " + command + " OK");
