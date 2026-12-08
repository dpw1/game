/**
 * Thin wrapper — real work is in build_dictionary.py (fserb/pt-br + ICF).
 */
import { spawnSync } from "node:child_process";

const py = process.platform === "win32" ? "python" : "python3";
const r = spawnSync(py, ["scripts/build_dictionary.py"], {
  stdio: "inherit",
  cwd: process.cwd(),
});
process.exit(r.status ?? 1);