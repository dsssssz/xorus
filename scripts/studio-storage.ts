import { snapshot } from "../studio/storage";
process.umask(0o077);
const [command, target] = process.argv.slice(2);
if (!["backup", "restore"].includes(command) || !target)
  throw Error("Expected backup|restore /new/private/path");
snapshot(process.env.STUDIO_DIR || "", target, command === "restore");
console.log("Studio " + command + " OK");
