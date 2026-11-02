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

    it("reverses the fallback order when the source is preferred", async () => {
        await renderLogo(false);

        expect(image().getAttribute("src")).toBe(
            "/_core/logos?domain=example.com.au",
        );
        await failCurrentImage();

        expect(image().getAttribute("src")).toBe(
            "https://assets.bank.example.com.au/logo.png",
        );
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://icon.horse/icon/example.com.au",
        );
        await failCurrentImage();
        expect(image().getAttribute("src")).toBe(
            "https://cdn.brandfetch.io/domain/example.com.au/w/56/h/56/fallback/404/type/icon?c=test-client-id",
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

    it("keeps the glyph visible until the selected image loads", async () => {
        await renderLogo(false);

        expect(image().className).toContain("opacity-0");
        expect(container.querySelector("svg")).not.toBeNull();

        await act(async () => image().dispatchEvent(new Event("load")));
        expect(image().className).toContain("opacity-100");
    });

    it("rejects insecure image sources", async () => {
        await act(async () =>
            root.render(<BankLogo src="http://example.com/logo.png" />),
        );

        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelector("svg")).not.toBeNull();
    });
});
