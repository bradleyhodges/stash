import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { config as loadEnvironment } from "dotenv";

import {
    runtimeCommands,
    superviseCore,
} from "../../../docker/core-supervisor.mjs";
import { buildStartup } from "./build-startup.mjs";

const serverDirectory = fileURLToPath(new URL("../", import.meta.url));
const webDirectory = fileURLToPath(new URL("../../web/", import.meta.url));
const require = createRequire(import.meta.url);
const webRequire = createRequire(
    new URL("../../web/package.json", import.meta.url),
);

/** Reserve an available loopback port; Next fails visibly if another process claims it before launch. */
const availablePort = async () => {
    const reservation = createServer();
    await new Promise((resolveListen, reject) => {
        reservation.once("error", reject);
        reservation.listen(0, "127.0.0.1", resolveListen);
    });
    const address = reservation.address();
    await new Promise((resolveClose, reject) =>
        reservation.close((error) => (error ? reject(error) : resolveClose())),
    );
    if (!address || typeof address === "string")
        throw new Error("Private web port unavailable");
    return String(address.port);
};

/** Build the same two-process unit as production, with Next's supported development CLI. */
export const developmentCommands = (env, nextPort) => {
    const origin =
        env.PORTLESS_URL ??
        env.STASH_INSTANCE_URL ??
        env.STASH_PUBLIC_ORIGIN ??
        `http://localhost:${env.PORT ?? 6350}`;
    const common = {
        ...env,
        NODE_ENV: "development",
        PORT: env.PORT ?? "6350",
        HOST: "127.0.0.1",
        STASH_NEXT_PORT: nextPort,
        TRUST_PROXY: "127.0.0.1,::1",
        STASH_INSTANCE_URL: origin,
        STASH_PUBLIC_ORIGIN: origin,
        NEXTAUTH_URL: origin,
        STASH_LOG_DIR: resolve(
            webDirectory,
            env.STASH_LOG_DIR || ".cache/logs",
        ),
        STASH_DATA_DIR: resolve(serverDirectory, env.STASH_DATA_DIR ?? ".data"),
        STASH_STORAGE_DIR: resolve(
            webDirectory,
            env.STASH_STORAGE_DIR ?? ".data/storage",
        ),
    };
    const commands = runtimeCommands(common);
    commands[0].args = [
        "--import",
        pathToFileURL(require.resolve("tsx")).href,
        "--conditions=react-server",
        resolve(serverDirectory, "src/index.ts"),
    ];
    commands[0].cwd = serverDirectory;
    commands[1].args = [
        webRequire.resolve("next/dist/bin/next"),
        "dev",
        "--turbo",
        "--hostname",
        "127.0.0.1",
        "--port",
        nextPort,
    ];
    commands[1].cwd = webDirectory;
    return commands;
};

/** Preserve shell/Portless settings, then prefer server configuration over legacy web/database fallbacks. */
export const loadDevelopmentEnvironment = () => {
    loadEnvironment({
        quiet: true,
        path: [
            resolve(serverDirectory, ".env.local"),
            resolve(serverDirectory, ".env"),
            resolve(webDirectory, ".env.local"),
            resolve(webDirectory, ".env"),
            fileURLToPath(
                new URL("../../../packages/database/.env", import.meta.url),
            ),
        ],
    });
};

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    try {
        await buildStartup();
        loadDevelopmentEnvironment();
        const commands = developmentCommands(
            process.env,
            process.env.STASH_NEXT_PORT ?? (await availablePort()),
        );
        console.log(`Stash development: ${commands[0].env.STASH_INSTANCE_URL}`);
        process.exitCode = await superviseCore(commands);
    } catch {
        console.error(
            "Stash development could not start. Check local configuration and available ports.",
        );
        process.exitCode = 1;
    }
}
