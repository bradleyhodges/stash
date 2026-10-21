import { vi } from "vitest";

// Use reserved test values even when the shell has production credentials.
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://component-tests.invalid");
vi.stubEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_component_test",
);
vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_component_test");
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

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
