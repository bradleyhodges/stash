import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const routes = JSON.parse(
    readFileSync(".next/diagnostics/route-bundle-stats.json", "utf8"),
);
const buildManifest = JSON.parse(
    readFileSync(".next/build-manifest.json", "utf8"),
);

if (!routes.length) throw new Error("Next.js reported no client routes");

const chunkSizes = new Map();

/** Sum the raw and independently gzipped sizes of each unique JavaScript chunk. */
const measureChunks = (chunks) => {
    let raw = 0;
    let gzip = 0;

    for (const chunk of chunks) {
        let size = chunkSizes.get(chunk);
        if (!size) {
            const bytes = readFileSync(chunk);
            size = {
                raw: bytes.length,
                gzip: gzipSync(bytes, { level: 9 }).length,
            };
            chunkSizes.set(chunk, size);
        }

        raw += size.raw;
        gzip += size.gzip;
    }

    return { raw, gzip };
};

// Next's route totals include the root runtime. Compare expects it separately.
const sharedChunks = new Set(
    buildManifest.rootMainFiles
        .filter((chunk) => chunk.endsWith(".js"))
        .map((chunk) => resolve(".next", chunk)),
);
const report = { __global: measureChunks(sharedChunks) };

for (const { route, firstLoadChunkPaths } of routes) {
    const routeChunks = new Set(
        firstLoadChunkPaths.map((chunk) => resolve(chunk)),
    );
    for (const chunk of sharedChunks) routeChunks.delete(chunk);
    report[route] = measureChunks(routeChunks);
}

mkdirSync(".next/analyze", { recursive: true });
writeFileSync(".next/analyze/__bundle_analysis.json", JSON.stringify(report));
console.log(`Measured first-load JavaScript for ${routes.length} routes.`);
