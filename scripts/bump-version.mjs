import { execSync } from "node:child_process";
import fs from "node:fs";

const commitMsgFile = process.argv[2];
if (!commitMsgFile) process.exit(0);

const commitMsg = fs.readFileSync(commitMsgFile, "utf8").trim();

let bumpType = null;

if (/^.*!:|^BREAKING CHANGE:/m.test(commitMsg)) {
    bumpType = "major";
} else if (/^feat(\(.+\))?:/i.test(commitMsg)) {
    bumpType = "minor";
} else if (/^fix(\(.+\))?:/i.test(commitMsg)) {
    bumpType = "patch";
}

if (bumpType) {
    execSync(`pnpm version ${bumpType} --no-git-tag-version`, {
        stdio: "inherit",
    });
    execSync("git add package.json", { stdio: "inherit" });
}
