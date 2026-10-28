import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const [mode, port, writes, marker] = process.argv.slice(2);
const first = !existsSync(marker);
if (!first && mode === "restart-fails") process.exit(9);
writeFileSync(marker, "started");
// This descendant deliberately ignores TERM; the supervisor must stop its process group.
spawn(
    process.execPath,
    [
        "-e",
        "const fs=require('node:fs');process.on('SIGTERM',()=>{});setInterval(()=>fs.appendFileSync(process.argv[1],'x'),5)",
        writes,
    ],
    { stdio: "inherit" },
);
const server = createServer((_req, res) => res.end("ready"));
server.listen(Number(port), "127.0.0.1");
process.on("SIGTERM", () => {
    if (first && mode === "pause-deadline") return;
    server.close(() => process.exit(0));
    server.closeAllConnections();
});
