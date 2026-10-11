import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../../app/components/wealth/shared/section";
import { Status } from "../../app/components/wealth/shared/status";
import { Workspace } from "../../app/components/wealth/shared/workspace";
import { Section as LegacySection } from "../../app/components/wealth/workspace";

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

describe("wealth section composition", () => {
    it("forwards native props and refs and merges each part's styles independently", async () => {
        const section = createRef<HTMLElement>();
        const title = createRef<HTMLHeadingElement>();
        const content = createRef<HTMLDivElement>();
        await act(async () =>
            root.render(
                <Section
                    ref={section}
                    id="accounts"
                    aria-labelledby="accounts-title"
                    className="w-full"
                    data-purpose="accounts"
                >
                    <SectionHeader className="gap-8" data-header="accounts">
                        <div>
                            <SectionTitle
                                ref={title}
                                id="accounts-title"
                                className="text-xl"
                            >
                                Accounts <span>3</span>
                            </SectionTitle>
                            <SectionDescription id="description">
                                Saved balances
                            </SectionDescription>
                        </div>
                        <button type="button">Refresh</button>
                    </SectionHeader>
                    <SectionContent
                        ref={content}
                        aria-describedby="description"
                        className="p-0 sm:p-0"
                        tabIndex={-1}
                    >
                        <p>Account list</p>
                    </SectionContent>
                </Section>,
            ),
        );
        expect(section.current?.tagName).toBe("SECTION");
        expect(section.current?.getAttribute("aria-labelledby")).toBe(
            "accounts-title",
        );
        expect(section.current?.classList.contains("w-full")).toBe(true);
        expect(title.current?.tagName).toBe("H2");
        expect(title.current?.textContent).toBe("Accounts 3");
        expect(title.current?.classList.contains("text-xl")).toBe(true);
        expect(title.current?.classList.contains("text-base")).toBe(false);
        expect(content.current?.tabIndex).toBe(-1);
        expect(content.current?.classList.contains("p-0")).toBe(true);
        expect(content.current?.classList.contains("p-4")).toBe(false);
        expect(
            container.querySelector("header")?.classList.contains("gap-8"),
        ).toBe(true);
    });
    it("keeps the compatibility wrapper's title, description and body class placement", async () => {
        await act(async () =>
            root.render(
                <LegacySection
                    title="Accounts"
                    description="Saved balances"
                    className="p-0"
                    actions={<button type="button">Refresh</button>}
                >
                    <p>Account list</p>
                </LegacySection>,
            ),
        );
        expect(container.querySelector("h2")?.textContent).toBe("Accounts");
        expect(container.querySelector("header")?.textContent).toContain(
            "Saved balancesRefresh",
        );
        expect(
            container
                .querySelector('[data-slot="frame-panel"]')
                ?.classList.contains("p-0"),
        ).toBe(true);
        expect(
            container.querySelector("section")?.classList.contains("p-0"),
        ).toBe(false);
    });
    it("renders static chrome, section content and status without a browser", () => {
        const markup = renderToStaticMarkup(
            <Workspace title="Accounts" description="Saved balances">
                <Section>
                    <SectionHeader>
                        <SectionTitle>Connected accounts</SectionTitle>
                    </SectionHeader>
                    <SectionContent>
                        <Status tone="good">Available</Status>
                    </SectionContent>
                </Section>
            </Workspace>,
        );
        expect(markup).toContain("Connected accounts");
        expect(markup).toContain("Available");
        expect(markup).toContain('data-slot="badge"');
    });
});
