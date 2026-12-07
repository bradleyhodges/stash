import { vi } from "vitest";

// Use reserved test values even when the shell has production credentials.
vi.stubEnv(
    "DATABASE_URL",
    "postgresql://test:test@localhost:1/component_tests",
);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

if (typeof document !== "undefined") {
    // jsdom has no hit testing for the OTP input's password-manager badge check
    Object.defineProperty(document, "elementFromPoint", {
        configurable: true,
        value: (): null => null,
    });

    // Searchable menus scroll options into view in a layout-capable browser
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        writable: true,
        value: (): void => {},
    });
}

// Next's font loaders run at build time and cannot execute in jsdom.
vi.mock("@repo/design-system/fonts", () => ({
    fonts: "test-fonts",
    font: Object.fromEntries(
        [
            "GalanoGrotesque",
            "GeistMono",
            "inter",
            "AdelphiPEVariable",
            "FSMe",
            "Alliance",
            "EuclidCircularB",
            "WALP",
            "kalam",
            "caveat",
            "poppins",
            "figtree",
        ].map((name) => [
            name,
            { className: `font-${name}`, variable: `--font-${name}` },
        ]),
    ),
}));

// jsdom has no layout observer; dnd-kit creates its shared observer at import time.
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        unobserve() {}
        disconnect() {}
    },
);
