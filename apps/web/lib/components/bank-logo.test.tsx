import { act, type ComponentProps, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { BankLogo } from "../../app/components/wealth/shared/bank-logo";

const parseHost = vi.hoisted(() => vi.fn());

vi.mock("parse-domain", async (load) => {
    const original = await load<typeof import("parse-domain")>();

    return {
        ...original,
        parseDomain: parseHost.mockImplementation(original.parseDomain),
    };
});

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));

vi.mock("next/image", () => ({
    default: ({
        unoptimized,
        quality: _quality,
        ...props
    }: ComponentProps<"img"> & {
        quality?: number;
        unoptimized?: boolean;
    }) =>
        createElement("img", {
            ...props,
            "data-unoptimized": String(unoptimized),
        }),
}));

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function renderLogo(useDomainIcon: boolean) {
    await act(async () =>
        root.render(
            <BankLogo
                src="https://assets.bank.example.com.au/logo.png"
                useDomainIcon={useDomainIcon}
            />,
        ),
    );
}

function image() {
    const element = container.querySelector<HTMLImageElement>("img");
    expect(element).not.toBeNull();
    if (!element) {
        throw new Error("Missing bank logo image");
    }

    return element;
}

async function failCurrentImage() {
    await act(async () => image().dispatchEvent(new Event("error")));
}

describe("BankLogo", () => {
    it("reuses suffix lookups for the same host and keeps private-only images on the instance", async () => {
        parseHost.mockClear();

        await act(async () =>
            root.render(
                <>
                    <BankLogo
                        src="https://assets.logo-cache.example.co.nz/logo.png?size=28"
                        privateLookupOnly
                    />

                    <BankLogo
                        src="https://assets.logo-cache.example.co.nz/brand.webp?size=56"
                        privateLookupOnly
                    />
                </>,
            ),
        );

        expect(
            [...container.querySelectorAll("img")].map((img) =>
                img.getAttribute("src"),
            ),
        ).toEqual(Array(2).fill("/_core/logos?domain=example.co.nz"));
        expect(parseHost).toHaveBeenCalledExactlyOnceWith(
            "assets.logo-cache.example.co.nz",
        );

        // A missing shared image must never fall through to an external provider
        await act(async () => {
            for (const img of container.querySelectorAll("img"))
                img.dispatchEvent(new Event("error"));
        });

        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelectorAll("svg")).toHaveLength(2);
    });

    it.each([
        [
            "https://www.食狮.公司.cn/logo.png",
            "/_core/logos?domain=xn--85x722f.xn--55qx5d.cn",
        ],
        ["https://host.unlisted/logo.png", "https://host.unlisted/logo.png"],
        ["/images/bank.svg", "/images/bank.svg"],
    ])(
        "preserves registered, unlisted, and local sources (%s)",
        async (source, expected) => {
            await act(async () => root.render(<BankLogo src={source} />));

            expect(image().getAttribute("src")).toBe(expected);
        },
    );

    it("defaults to the instance logo cache before website providers", async () => {
        await act(async () =>
            root.render(
                <BankLogo src="https://assets.bank.example.com.au/logo.png" />,
            ),
        );
        expect(image().getAttribute("src")).toBe(
            "/_core/logos?domain=example.com.au",
        );
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://cdn.brandfetch.io/domain/example.com.au/w/56/h/56/fallback/404/type/icon?c=test-client-id",
        );
    });
    it("uses domain providers before the source when requested", async () => {
        await renderLogo(true);
        expect(image().getAttribute("src")).toBe(
            "/_core/logos?domain=example.com.au",
        );
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://cdn.brandfetch.io/domain/example.com.au/w/56/h/56/fallback/404/type/icon?c=test-client-id",
        );
        expect(image().dataset.unoptimized).toBe("true");
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://icon.horse/icon/example.com.au",
        );
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://assets.bank.example.com.au/logo.png",
        );
    });

    it("tries Brandfetch before Icon Horse when the preferred source fails", async () => {
        await renderLogo(false);

        expect(image().getAttribute("src")).toBe(
            "/_core/logos?domain=example.com.au",
        );

        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://assets.bank.example.com.au/logo.png",
        );

        // Preferring the original image leaves the external providers in priority order
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://cdn.brandfetch.io/domain/example.com.au/w/56/h/56/fallback/404/type/icon?c=test-client-id",
        );

        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://icon.horse/icon/example.com.au",
        );
    });

    it("keeps the glyph fallback when every image fails", async () => {
        await renderLogo(true);

        await failCurrentImage();
        await failCurrentImage();
        await failCurrentImage();
        await failCurrentImage();

        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelector("svg")).not.toBeNull();
    });

    it("rejects insecure image sources", async () => {
        await act(async () =>
            root.render(<BankLogo src="http://example.com/logo.png" />),
        );

        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelector("svg")).not.toBeNull();
    });
});
