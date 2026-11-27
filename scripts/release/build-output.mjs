import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { open, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { finished } from "node:stream/promises";
import { stripVTControlCharacters } from "node:util";
import { chalkStderr as color } from "chalk";
import ora from "ora";
import stringWidth from "string-width";
import { formatDuration } from "../format-tailwind/lib/utils.mjs";

const segmenter = new Intl.Segmenter();
const retainedLines = 24;

/** Fit a log row to terminal cells, including emoji and double-width characters. */
const fit = (text, width) => {
    const size = stringWidth(text);
    if (size <= width) return text + " ".repeat(width - size);

    let clipped = "";
    let cells = 0;
    for (const { segment } of segmenter.segment(text)) {
        const next = cells + stringWidth(segment);
        if (next >= width) break;
        clipped += segment;
        cells = next;
    }
    return `${clipped}…${" ".repeat(width - cells - 1)}`;
};

/** Keep a bounded log tail and count each BuildKit vertex once, even when stages run in parallel. */
export const createBuildDisplay = () => {
    const lines = [];
    const seen = new Set();
    const done = new Set();
    let legacy;

    const append = (raw) => {
        const line = stripVTControlCharacters(raw)
            .replaceAll("\t", "    ")
            .replace(/\p{Cc}/gu, "");
        const vertex = /^#([1-9]\d*)\s+(.*)$/.exec(line);
        if (vertex) {
            seen.add(vertex[1]);
            if (/^(?:CACHED|DONE)(?:\s|$)/.test(vertex[2])) done.add(vertex[1]);
        } else {
            const step = /^Step (\d+)\/(\d+)\s*:/i.exec(line);
            if (step)
                legacy = {
                    completed: Number(step[1]) - 1,
                    total: Number(step[2]),
                };
        }
        lines.push(line.length > 4096 ? `${line.slice(0, 4095)}…` : line);
        if (lines.length > retainedLines) lines.shift();
    };

    /** Recalculate the visible window on each spinner frame so terminal resizes take effect immediately. */
    const panel = ({ columns, rows }, elapsed) => {
        if (columns < 28 || rows < 6) return "";
        const width = Math.min(120, columns - 1);
        const height = Math.min(10, rows - 5);
        const barWidth = Math.min(24, Math.floor(width / 3));
        const completed = legacy?.completed ?? done.size;
        const total = legacy?.total ?? seen.size;
        let bar;
        let caption;
        if (total && completed < total) {
            const filled = Math.floor((barWidth * completed) / total);
            bar =
                color.cyanBright("━".repeat(filled)) +
                color.dim("─".repeat(barWidth - filled));
            caption = `${completed}/${total} ${legacy ? "steps" : "observed steps"} done`;
        } else {
            // BuildKit discovers work as it goes. Keep moving until Docker confirms the image exists.
            const offset = Math.floor(elapsed / 120) % (barWidth - 2);
            bar =
                color.dim("─".repeat(offset)) +
                color.cyanBright("━━━") +
                color.dim("─".repeat(barWidth - offset - 3));
            caption = completed
                ? `${completed} steps done`
                : "Waiting for Docker";
        }
        const inner = width - 4;
        const tail = lines.slice(-height);
        if (!tail.length) tail.push("Waiting for build output…");
        return [
            "",
            `${bar}  ${color.dim(fit(`${caption} · ${formatDuration(elapsed)}`, width - barWidth - 2).trimEnd())}`,
            color.dim(`╭─ Docker output ${"─".repeat(width - 18)}╮`),
            ...tail.map(
                (line) =>
                    `${color.dim("│")} ${fit(line, inner)} ${color.dim("│")}`,
            ),
            color.dim(`╰${"─".repeat(width - 2)}╯`),
        ].join("\n");
    };

    return { append, panel, tail: () => lines.join("\n") };
};

/** Run the build with a single animated surface in a terminal and ordinary Docker output in pipes or CI. */
export const runBuild = async (command, args, { cwd } = {}) => {
    const stream = process.stderr;
    const display = createBuildDisplay();
    const started = performance.now();
    const spinner = ora({
        stream,
        text: color.bold.yellow("Building docker image"),
        color: "cyan",
        discardStdin: false,
    });
    const interactive =
        spinner.isEnabled &&
        process.stdout.isTTY &&
        stream.columns >= 28 &&
        stream.rows >= 6;
    // The terminal only has room for a tail. Spool both streams so a later Docker summary
    // or a cancelled parallel stage cannot displace the compiler's original diagnostic.
    let log;
    let logClosed;
    const logPath = join(tmpdir(), `stash-docker-build-${randomUUID()}.log`);
    if (interactive) {
        try {
            const file = await open(logPath, "wx", 0o600);
            log = file.createWriteStream();
            logClosed = finished(log).catch((error) => error);
        } catch (error) {
            stream.write(
                `Could not open build log (${error.message}). Streaming Docker output below.\n`,
            );
        }
    }

    if (log) {
        spinner.suffixText = () =>
            display.panel(stream, performance.now() - started);
        spinner.start();
    } else {
        stream.write("Building docker image\n");
    }

    let child;
    let interrupted;
    const interrupt = (signal) => {
        interrupted = signal;
        child?.kill(signal);
    };
    const readers = [];
    let failed = true;
    try {
        child = spawn(command, args, {
            cwd,
            env: { ...process.env, BUILDKIT_PROGRESS: "plain" },
            stdio: log ? ["inherit", "pipe", "pipe"] : "inherit",
            windowsHide: true,
        });
        process.once("SIGINT", interrupt);
        process.once("SIGTERM", interrupt);
        if (log) {
            for (const input of [child.stdout, child.stderr]) {
                input.pipe(log, { end: false });
                const reader = createInterface({
                    input,
                    crlfDelay: Infinity,
                    terminal: false,
                });
                reader.on("line", display.append);
                readers.push(reader);
            }
        }
        const [code, signal] = await once(child, "close");
        if (interrupted || signal) {
            const error = new Error(
                `Docker build interrupted (${interrupted ?? signal}).`,
            );
            error.exitCode = (interrupted ?? signal) === "SIGINT" ? 130 : 143;
            throw error;
        }
        if (code !== 0) {
            const error = new Error(`Docker build failed (exit code ${code}).`);
            error.exitCode = code ?? 1;
            throw error;
        }
        failed = false;
    } finally {
        process.off("SIGINT", interrupt);
        process.off("SIGTERM", interrupt);
        for (const reader of readers) reader.close();
        spinner.stop();
        if (log) {
            log.end();
            const writeError = await logClosed;
            if (writeError)
                stream.write(`Build log incomplete: ${writeError.message}\n`);
            if (failed && log.bytesWritten > 0) {
                stream.write(
                    `${color.bold.yellow("Last Docker output")}\n${display.tail()}\n`,
                );
                stream.write(`Docker build log: ${logPath}\n`);
            } else {
                await unlink(logPath).catch((error) =>
                    stream.write(
                        `Could not remove build log: ${error.message}\n`,
                    ),
                );
            }
        }
    }
    return formatDuration(performance.now() - started);
};
