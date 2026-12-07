import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const ROUTES = [
    { route: "/auth", viewport: "desktop" },
    { route: "/auth", viewport: "mobile" },
    { route: "/dashboard", samples: 3 },
    {
        route: "/planning",
        samples: 3,
        tab: "Salary & tax",
        visit: {
            label: "Financial independence",
            role: "heading",
            ready: "Financial independence",
            apis: ["/api/wealth", "/api/budget/plan"],
        },
    },
    {
        route: "/settings/application",
        tab: "General",
        visit: {
            label: "Jobs",
            role: "heading",
            ready: "Configured jobs",
            apis: ["/_core/admin/jobs"],
        },
    },
    {
        route: "/budget",
        tab: "Overview",
        visit: {
            label: "Budget items",
            role: "region",
            ready: "Budget items",
            apis: ["/api/budget/plan"],
        },
    },
    { route: "/bills" },
    { route: "/liabilities", samples: 3 },
    { route: "/transactions" },
    { route: "/planning#loan", tab: "Loan payoff" },
];

/** Collect paint and main-thread activity from the start of each document. */
const observePage = () => {
    performance.setResourceTimingBufferSize(2048);
    globalThis.bundleLab = { lcp: null, longestTask: 0, tasks: 0 };

    if (
        PerformanceObserver.supportedEntryTypes.includes(
            "largest-contentful-paint",
        )
    )
        new PerformanceObserver((list) => {
            const paint = list.getEntries().at(-1);
            globalThis.bundleLab.lcp = {
                at: Math.round(paint.startTime),
                tag: paint.element?.tagName ?? null,
            };
        }).observe({ type: "largest-contentful-paint", buffered: true });

    if (PerformanceObserver.supportedEntryTypes.includes("longtask"))
        new PerformanceObserver((list) => {
            for (const task of list.getEntries()) {
                globalThis.bundleLab.tasks += 1;
                globalThis.bundleLab.longestTask = Math.max(
                    globalThis.bundleLab.longestTask,
                    Math.round(task.duration),
                );
            }
        }).observe({ type: "longtask", buffered: true });
};

/** Read actual response bytes and timing from Chromium's Performance APIs. */
const readPage = async (page) =>
    page.evaluate(() => {
        const [navigation] = performance.getEntriesByType("navigation");
        const resources = performance
            .getEntriesByType("resource")
            .map((entry) => ({ entry, url: new URL(entry.name) }))
            .filter(({ url }) => url.origin === location.origin)
            .map(({ entry, url }) => ({
                path: url.pathname,
                search: url.search,
                initiator: entry.initiatorType,
                start: entry.startTime,
                end: entry.responseEnd,
                bytes: entry.encodedBodySize,
                transferred: entry.transferSize,
                decoded: entry.decodedBodySize,
                status: entry.responseStatus,
            }));

        return {
            page: location.pathname + location.hash,
            title: document.title,
            tab:
                document
                    .querySelector('[role="tab"][aria-selected="true"]')
                    ?.textContent.trim() ?? null,
            nav: {
                ttfb: Math.round(navigation.responseStart),
                dom: Math.round(navigation.domContentLoadedEventEnd),
                bytes: navigation.encodedBodySize,
                decoded: navigation.decodedBodySize,
            },
            lab: globalThis.bundleLab,
            fontPreloads: Array.from(
                document.querySelectorAll('link[rel="preload"][as="font"]'),
                (link) => new URL(link.href).pathname,
            ),
            resources,
        };
    });

const isApi = ({ path }) =>
    path.startsWith("/api/") || path.startsWith("/_core/");

/** Sum each requested Next asset once, using its encoded and decoded body sizes. */
const assetTotals = (resources, extension) => {
    const files = new Map(
        resources
            .filter(
                ({ path }) =>
                    path.startsWith("/_next/static/") && extension.test(path),
            )
            .map((resource) => [resource.path, resource]),
    );
    const totals = { files: files.size, bytes: 0, decoded: 0 };
    for (const resource of files.values()) {
        totals.bytes += resource.bytes;
        totals.decoded += resource.decoded;
    }

    return totals;
};

/** Use a fresh browser cache with the same locale, time zone, and viewport for each case. */
const openContext = async (browser, { viewport, storageState } = {}) => {
    const mobile = viewport === "mobile";
    const context = await browser.newContext({
        viewport: mobile ? MOBILE : DESKTOP,
        isMobile: mobile,
        hasTouch: mobile,
        locale: "en-AU",
        timezoneId: "Australia/Perth",
        serviceWorkers: "block",
        storageState,
    });
    await context.addInitScript(observePage);

    return context;
};

/** Sign in through the portal and carry only the authenticated browser state into cold cases. */
const authenticate = async (browser, origin, username, password) => {
    const context = await openContext(browser);
    try {
        const page = await context.newPage();
        await page.goto(new URL("/auth", origin).href);
        await page.getByLabel("Username", { exact: true }).fill(username);
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page.getByRole("button", { name: "Sign in to Stash" }).click();
        await page.waitForURL(new URL("/dashboard", origin).href);

        return await context.storageState();
    } finally {
        await context.close();
    }
};

const resourceKey = ({ path, search, start, initiator }) =>
    JSON.stringify([path, search, start, initiator]);

/** Capture the additional work triggered by the first visit to an optional tab. */
const visitTab = async (page, { label, role, ready, apis }, before) => {
    // Wait only for data that the first navigation has yet to obtain.
    const received = new Set(
        before.resources
            .filter(({ status }) => status === 200)
            .map(({ path }) => path),
    );
    const pending = apis
        .filter((path) => !received.has(path))
        .map((path) =>
            page.waitForResponse(
                (response) =>
                    response.ok() && new URL(response.url()).pathname === path,
            ),
        );
    await Promise.all([
        page.getByRole("tab", { name: label, exact: true }).click(),
        ...pending,
    ]);

    await page
        .getByRole("tab", { name: label, exact: true, selected: true })
        .waitFor();
    await page.getByRole(role, { name: ready, exact: true }).waitFor();
    await page.waitForLoadState("networkidle");

    const after = await readPage(page);
    assert.equal(after.tab, label, "The selected tab did not open");

    const known = new Set(before.resources.map(resourceKey));
    const resources = after.resources.filter(
        (resource) => !known.has(resourceKey(resource)),
    );

    return {
        tab: after.tab,
        resources,
        apis: resources.filter(isApi),
        js: assetTotals(resources, /\.js$/u),
    };
};

/** Check the first-visit calculator draft through a real hash history traversal. */
const verifyLoanDraft = async (page) => {
    const field = page
        .getByRole("tabpanel", { name: "Loan payoff" })
        .getByLabel("Annual interest rate");
    await field.fill("6.5");
    const draft = await field.inputValue();
    assert.equal(
        draft,
        "6.5",
        "The loan scenario did not accept an interest rate",
    );

    await page.getByRole("tab", { name: "Salary & tax", exact: true }).click();
    await page
        .getByRole("tab", { name: "Salary & tax", exact: true, selected: true })
        .waitFor();
    await page.evaluate(() => history.back());
    await field.waitFor();
    assert.equal(
        await field.inputValue(),
        draft,
        "The loan scenario lost its unsaved rate",
    );

    return true;
};

/** Measure a cold route before interacting with any of its optional tabs. */
const measure = async (browser, origin, settings, sample, storageState) => {
    const { route, viewport = "desktop", tab, visit } = settings;
    const context = await openContext(browser, {
        viewport,
        storageState: route === "/auth" ? undefined : storageState,
    });
    try {
        const page = await context.newPage();
        let playwrightErrors = 0;
        page.on("pageerror", () => {
            playwrightErrors += 1;
        });

        const response = await page.goto(new URL(route, origin).href, {
            waitUntil: "networkidle",
        });
        assert(
            response?.ok(),
            `Unable to open ${route}: HTTP ${response?.status()}`,
        );

        if (tab)
            await page
                .getByRole("tab", { name: tab, exact: true, selected: true })
                .waitFor();
        if (route === "/planning#loan")
            await page
                .getByRole("heading", { name: "Loan payoff", exact: true })
                .waitFor();

        const initial = await readPage(page);
        assert.equal(
            initial.page,
            route,
            "The browser landed on a different route",
        );

        const result = {
            ...initial,
            route,
            viewport,
            sample,
            apis: initial.resources.filter(isApi),
            js: assetTotals(initial.resources, /\.js$/u),
            css: assetTotals(initial.resources, /\.css$/u),
            font: assetTotals(initial.resources, /\.woff2?$/u),
        };

        if (sample === 1 && visit)
            result.afterTab = await visitTab(page, visit, initial);
        if (route === "/planning#loan")
            result.loanDraftRetained = await verifyLoanDraft(page);

        return { ...result, playwrightErrors };
    } finally {
        await context.close();
    }
};

/** Measure the representative route set and write results without cookies or credentials. */
const run = async () => {
    const { values } = parseArgs({
        options: {
            origin: { type: "string", default: "http://127.0.0.1:6350" },
            output: { type: "string" },
            help: { type: "boolean", short: "h" },
        },
    });
    if (values.help) {
        console.log(
            "Usage: node scripts/bundle-analysis/browser.mjs --origin <loopback URL> --output <json>",
        );
        return;
    }

    assert(values.output, "Pass --output for the browser measurement JSON");
    const url = new URL(values.origin);
    assert(
        ["http:", "https:"].includes(url.protocol) &&
            ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
            !url.username &&
            !url.password,
        "Browser bundle measurements require a disposable loopback app",
    );
    const { origin } = url;
    const {
        STASH_ADMIN_USERNAME: username,
        STASH_ADMIN_PASSWORD: password,
        STASH_PLAYWRIGHT_MODULE: playwrightModule,
        STASH_BUNDLE_CHROMIUM_EXECUTABLE: executablePath,
    } = process.env;
    assert(
        username && password,
        "Set the disposable administrator credentials",
    );

    const { chromium } = await import(
        playwrightModule
            ? pathToFileURL(resolve(playwrightModule)).href
            : "playwright"
    );
    const browser = await chromium.launch({ executablePath });
    try {
        // Isolate sign-in from measurements so its network activity has its own cold samples.
        const storageState = await authenticate(
            browser,
            origin,
            username,
            password,
        );
        const results = [];
        for (const settings of ROUTES) {
            for (let sample = 1; sample <= (settings.samples ?? 1); sample += 1)
                results.push(
                    await measure(
                        browser,
                        origin,
                        settings,
                        sample,
                        storageState,
                    ),
                );
        }

        await mkdir(dirname(values.output), { recursive: true });
        await writeFile(
            values.output,
            `${JSON.stringify({ chrome: browser.version(), results }, null, 2)}\n`,
        );
        console.log(`Measured ${results.length} cold browser page loads.`);
    } finally {
        await browser.close();
    }
};

await run();
