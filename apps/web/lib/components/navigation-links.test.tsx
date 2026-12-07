import {
    Sidebar,
    SidebarProvider,
    SidebarTrigger,
} from "@repo/design-system/components/kumo/components/sidebar";
import {
    type LinkComponentProps,
    useLinkComponent,
} from "@repo/design-system/components/kumo/utils/link-provider";
import { act, type ComponentProps, createRef, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HeaderUser } from "@/app/components/layout/header/user";
import { SidebarNavigation } from "@/app/components/layout/sidebar/navigation";
import { CsrfProvider } from "@/app/context/csrf-provider";
import { NavigationLinkProvider } from "@/app/providers/navigation-links";
import { useUnsavedChanges } from "@/lib/wealth/use-unsaved-changes";

const nextLinks = vi.hoisted(
    () => new Map<string, { prefetch?: boolean; to?: string }>(),
);
const navigation = vi.hoisted(() => ({
    pathname: "/accounts",
    navigate: null as ((href: string) => void) | null,
}));

vi.mock("next/link", () => ({
    default: function NextLink({
        prefetch,
        ...props
    }: ComponentProps<"a"> & { prefetch?: boolean; to?: string }) {
        if (props.href) nextLinks.set(props.href, { prefetch, to: props.to });

        return (
            <a
                {...props}
                href={props.href}
                onClick={(event) => {
                    props.onClick?.(event);
                    if (event.defaultPrevented || !navigation.navigate) return;
                    event.preventDefault();
                    if (
                        props.href?.startsWith("/") &&
                        !event.ctrlKey &&
                        !event.metaKey &&
                        !event.shiftKey &&
                        !event.altKey &&
                        (!props.target || props.target === "_self")
                    )
                        navigation.navigate(props.href);
                }}
            />
        );
    },
}));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@/app/context/user/use-user", () => ({
    useUser: () => ({
        user: {
            name: "Test admin",
            email: "admin@example.invalid",
            role: "admin",
        },
    }),
}));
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
    navigation.pathname = "/accounts";
    navigation.navigate = null;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

/** Register a page draft alongside the native sign-out form's portal submitter. */
const AccountMenu = ({
    dirty = false,
    token,
}: {
    dirty?: boolean;
    token: string | null;
}) => {
    useUnsavedChanges(() => dirty);
    return (
        <CsrfProvider csrfToken={token}>
            <HeaderUser />
        </CsrfProvider>
    );
};

/** Open the account menu and find the actionable logout item inside its portal. */
const openLogoutItem = async () => {
    const trigger = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Open account menu"]',
    );
    if (!trigger) throw new Error("Missing account-menu trigger");
    await act(async () => trigger.click());
    const signout = Array.from(
        document.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'),
    ).find((item) => item.textContent?.trim() === "Logout");
    if (!signout?.form)
        throw new Error("Missing logout submitter or its associated form");
    return { signout, form: signout.form };
};

it("submits the token once through the named logout item without prefetch", async () => {
    const token = "a".repeat(128);
    await act(async () => root.render(<AccountMenu token={token} />));
    const { signout, form } = await openLogoutItem();
    expect(signout.type).toBe("submit");
    expect(form.contains(signout)).toBe(false);
    expect(form.method).toBe("post");
    expect(form.getAttribute("action")).toBe("/signout");
    expect(new FormData(form).get("csrfToken")).toBe(token);
    const submitted = vi.fn((event: SubmitEvent) => event.preventDefault());
    form.addEventListener("submit", submitted);
    await act(async () => signout.click());
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(nextLinks.has("/settings/application")).toBe(true);
    expect(nextLinks.has("/signout")).toBe(false);
});

it.each(["logout", "current document"])(
    "protects an unsaved draft before a native submission to %s",
    async (destination) => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        try {
            await act(async () =>
                root.render(<AccountMenu dirty token={"a".repeat(128)} />),
            );
            const { signout, form } = await openLogoutItem();
            // A POST to the current document can replace it just as a cross-page submission can.
            if (destination === "current document")
                form.action = window.location.href;
            const submitted = vi.fn((event: SubmitEvent) =>
                event.preventDefault(),
            );
            form.addEventListener("submit", submitted);
            await act(async () => signout.click());
            expect(confirm).toHaveBeenCalledOnce();
            expect(submitted).not.toHaveBeenCalled();
        } finally {
            confirm.mockRestore();
        }
    },
);

it("opens the read-only confirmation when the portal token is unavailable", async () => {
    await act(async () => root.render(<AccountMenu token={null} />));
    const { form } = await openLogoutItem();
    expect(form.method).toBe("get");
    expect(form.getAttribute("action")).toBe("/signout");
    expect(new FormData(form).has("csrfToken")).toBe(false);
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

it("closes mobile navigation after a page change and restores keyboard focus", async () => {
    vi.stubGlobal("matchMedia", (media: string) => ({
        matches: media === "(max-width: 767px)",
        media,
        addEventListener() {},
        removeEventListener() {},
    }));
    const renderNavigation = () =>
        root.render(
            <SidebarProvider>
                <Sidebar>
                    <SidebarNavigation />
                </Sidebar>
                <SidebarTrigger />
                <main>
                    <h1>{navigation.pathname}</h1>
                </main>
            </SidebarProvider>,
        );
    navigation.navigate = (href) => {
        navigation.pathname = href;
        renderNavigation();
    };
    await act(async () => renderNavigation());
    const trigger = container.querySelector<HTMLButtonElement>("button");
    if (!trigger) throw new Error("Missing navigation trigger");
    await act(async () => {
        trigger.focus();
        trigger.click();
    });
    const link = document.querySelector<HTMLAnchorElement>(
        'a[href="/liabilities"]',
    );
    if (!link) throw new Error("Missing liabilities link");
    await act(async () =>
        link.dispatchEvent(
            new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                ctrlKey: true,
            }),
        ),
    );
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("/accounts");

    await act(async () => link.click());

    expect(container.querySelector("h1")?.textContent).toBe("/liabilities");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
});
