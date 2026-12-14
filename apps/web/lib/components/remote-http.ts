/// <reference types="vitest/jsdom" />

import { onTestFinished } from "vitest";

/** Simulate a remote HTTP visit for one test and restore the original URL after teardown. */
export const setRemoteHttpOrigin = (): void => {
    // jsdom owns the non-configurable location property in a VM worker
    const url = window.location.href;
    jsdom.reconfigure({ url: "http://stash.example.test/" });

    onTestFinished(() => jsdom.reconfigure({ url }));
};
