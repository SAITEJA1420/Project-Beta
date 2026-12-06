import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
const run = spawnSync(
  process.execPath,
  ["node_modules/next/dist/bin/next", "build", "--webpack"],
  { env: { ...process.env, SITE_EXPORT: "1" }, stdio: "inherit" },
);
if (run.status !== 0) process.exit(run.status || 1);
// Static hosts vary in clean-URL resolution. Keep the original .html bookmarks too.
for (const name of [
  "admin",
  "login",
  "signup",
  "forgot",
  "reset",
  "dashboard",
  "courses",
  "course",
  "tests",
  "cohort",
  "profile",
  "checkout",
  "free",
  "waitlist",
  "contact",
  "policies",
]) {
  const dir = "out/" + name;
  if (existsSync(dir + ".html")) {
    mkdirSync(dir, { recursive: true });
    copyFileSync(dir + ".html", dir + "/index.html");
  }
}
