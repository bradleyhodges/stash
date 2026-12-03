import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import Link from "../link";

it("marks only exact Stash origins and local routes as internal", () => {
    const html = renderToStaticMarkup(
        <>
            <Link href="https://usestash.net/docs">Docs</Link>
            <Link href={{ pathname: "/settings" }}>Settings</Link>
            <Link href="https://usestash.net.example/docs?lang=en#start">
                External
            </Link>
        </>,
    );
    const [docs, settings, external] = new DOMParser()
        .parseFromString(html, "text/html")
        .querySelectorAll("a");

    expect(docs.getAttribute("target")).toBeNull();
    expect(settings.getAttribute("href")).toBe("/settings");
    expect(external.getAttribute("target")).toBe("_blank");
    expect(external.querySelector("svg")).not.toBeNull();
    const url = new URL(external.href);
    expect(url.searchParams.get("lang")).toBe("en");
    expect(url.searchParams.get("utm_medium")).toBe("referral");
    expect(url.hash).toBe("#start");
});
