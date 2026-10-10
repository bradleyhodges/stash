import { vi } from "vitest";

// jsdom has no layout observer; dnd-kit creates its shared observer at import time.
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        unobserve() {}
        disconnect() {}
    },
);
