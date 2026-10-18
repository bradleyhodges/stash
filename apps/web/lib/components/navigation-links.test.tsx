import { SidebarProvider } from "@repo/design-system/components/kumo/components/sidebar";
import {
    type LinkComponentProps,
    useLinkComponent,
} from "@repo/design-system/components/kumo/utils/link-provider";
import { act, type ComponentProps, createRef, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SidebarNavigation } from "@/app/components/layout/sidebar/navigation";
import { NavigationLinkProvider } from "@/app/providers/navigation-links";

const nextLinks = vi.hoisted(
    () => new Map<string, { prefetch?: boolean; to?: string }>(),
);

vi.mock("next/link", () => ({
    default: function NextLink({
        prefetch,
        ...props
    }: ComponentProps<"a"> & { prefetch?: boolean; to?: string }) {
        if (props.href) nextLinks.set(props.href, { prefetch, to: props.to });
        return <a {...props} />;
    },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/accounts" }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { figtree: { className: "font-figtree" } },
}));

let root: Root;
let container: HTMLDivElement;

function Consumer(
    props: LinkComponentProps & { ref?: Ref<HTMLAnchorElement> },
) {
    const Link = useLinkComponent();
    return <Link {...props} />;
}

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal("matchMedia", (media: string) => ({
        matches: false,
        media,
        addEventListener() {},
        removeEventListener() {},
    }));
    nextLinks.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

it("routes sidebar navigation through Next without prefetching every finance page", async () => {
    await act(async () => {
        root.render(
            <SidebarProvider>
                <SidebarNavigation />
            </SidebarProvider>,
        );
    });

    expect(nextLinks.get("/accounts")).toEqual({
        prefetch: false,
        to: undefined,
    });
    expect(nextLinks.get("/liabilities")).toEqual({
        prefetch: false,
        to: undefined,
    });
    const links = container.querySelectorAll<HTMLAnchorElement>("a[href]");
    expect(links.length).toBeGreaterThan(2);
    for (const link of links) {
        expect(nextLinks.get(link.getAttribute("href") ?? "")?.prefetch).toBe(
            false,
        );
        expect(link.hasAttribute("to")).toBe(false);
    }
    expect(
        container
            .querySelector('a[href="/accounts"]')
            ?.getAttribute("data-active"),
    ).toBe("true");
});

it("forwards refs, accessibility attributes and external-link click behavior", async () => {
    const ref = createRef<HTMLAnchorElement>();
    let modifierReceived = false;
    let defaultWasPrevented = true;
    await act(async () => {
        root.render(
            <NavigationLinkProvider>
                <Consumer
                    ref={ref}
                    href="https://example.com/help"
                    to="/ignored"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Help in a new tab"
                    className="existing-link-style"
                    onClick={(event) => {
                        modifierReceived = event.ctrlKey;
                        defaultWasPrevented = event.defaultPrevented;
                        event.preventDefault();
                    }}
                >
                    Help
                </Consumer>
            </NavigationLinkProvider>,
        );
    });
    const anchor = container.querySelector("a");
    expect(anchor).toBe(ref.current);
    expect(anchor?.getAttribute("href")).toBe("https://example.com/help");
    expect(anchor?.getAttribute("target")).toBe("_blank");
    expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(anchor?.getAttribute("aria-label")).toBe("Help in a new tab");
    expect(anchor?.className).toBe("existing-link-style");
    expect(anchor?.hasAttribute("to")).toBe(false);
    await act(async () => {
        anchor?.dispatchEvent(
            new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                ctrlKey: true,
            }),
        );
    });
    expect(modifierReceived).toBe(true);
    expect(defaultWasPrevented).toBe(false);
});

it("supports legacy destinations without leaking router props to the anchor", async () => {
    await act(async () => {
        root.render(
            <NavigationLinkProvider>
                <Consumer to="/transactions">Transactions</Consumer>
            </NavigationLinkProvider>,
        );
    });
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
        "/transactions",
    );
    expect(container.querySelector("a")?.hasAttribute("to")).toBe(false);
    expect(nextLinks.get("/transactions")?.prefetch).toBe(false);
});

it("preserves anchors without a destination instead of inventing a route", async () => {
    const ref = createRef<HTMLAnchorElement>();
    await act(async () => {
        root.render(
            <NavigationLinkProvider>
                <Consumer ref={ref} aria-disabled="true">
                    Unavailable
                </Consumer>
                <Consumer href="">Current page</Consumer>
            </NavigationLinkProvider>,
        );
    });
    const anchors = container.querySelectorAll("a");
    expect(anchors[0]).toBe(ref.current);
    expect(anchors[0]?.hasAttribute("href")).toBe(false);
    expect(anchors[0]?.getAttribute("aria-disabled")).toBe("true");
    expect(anchors[1]?.getAttribute("href")).toBe("");
    expect(nextLinks.size).toBe(0);
});
