import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@repo/design-system/components/accordion";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@repo/design-system/components/alert-dialog";
import { Button } from "@repo/design-system/components/button";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogTitle,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Input } from "@repo/design-system/components/input";
import { PaginationLink } from "@repo/design-system/components/pagination";
import {
    Popover,
    PopoverAnchor,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { Slider } from "@repo/design-system/components/slider";
import {
    Table,
    TableBody,
    TableCell,
    TableRow,
} from "@repo/design-system/components/table";
import {
    AnchoredToastProvider,
    anchoredToastManager,
    ToastProvider,
    toastManager,
} from "@repo/design-system/components/toast";
import { IconCheck } from "@tabler/icons-react";
import { act, createRef, type ReactNode } from "react";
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

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});

beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.clearAllMocks();
});

async function render(node: ReactNode) {
    await act(async () => root.render(node));
}

function element<T extends HTMLElement = HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    expect(node, selector).not.toBeNull();
    if (!node) throw new Error(`Missing ${selector}`);

    return node;
}

async function click(selector: string) {
    await act(async () => element(selector).click());
}

describe("shadcn extension interactions", () => {
    it("renders supplied icon content and Tabler icon components", async () => {
        await render(
            <>
                <Button icon="★">Pinned</Button>

                <Button icon={IconCheck}>Done</Button>
            </>,
        );
        expect(element("button:first-child").textContent).toBe("★Pinned");
        expect(
            element("button:last-child").querySelector("svg"),
        ).not.toBeNull();
    });

    it("renders an active pagination link as an anchor", async () => {
        await render(
            <PaginationLink href="/accounts?page=2" isActive>
                2
            </PaginationLink>,
        );
        expect(element("a").getAttribute("href")).toBe("/accounts?page=2");
        expect(element("a").getAttribute("aria-current")).toBe("page");
        expect(container.querySelector("button")).toBeNull();
    });

    it("composes dialog triggers without nested buttons and preserves close callbacks", async () => {
        const changed = vi.fn();
        const triggered = vi.fn();
        await render(
            <Dialog onOpenChange={changed}>
                <DialogTrigger render={<Button onClick={triggered} />}>
                    Open
                </DialogTrigger>
                <DialogContent>
                    <DialogTitle>Details</DialogTitle>
                    <DialogClose>Done</DialogClose>
                </DialogContent>
            </Dialog>,
        );
        expect(document.querySelector("button button")).toBeNull();
        await click('[data-slot="dialog-trigger"]');
        expect(triggered).toHaveBeenCalledTimes(1);
        expect(element('[role="dialog"]').textContent).toContain("Details");
        await click('[data-slot="dialog-close"]');
        expect(changed).toHaveBeenLastCalledWith(false, expect.any(Object));
    });

    it.each(["action", "cancel"])(
        "closes alert dialogs on %s",
        async (action) => {
            const changed = vi.fn();
            await render(
                <AlertDialog onOpenChange={changed}>
                    <AlertDialogTrigger>Delete</AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogTitle>Confirm</AlertDialogTitle>
                        <AlertDialogAction>Confirm</AlertDialogAction>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                    </AlertDialogContent>
                </AlertDialog>,
            );
            expect(
                element('[data-slot="alert-dialog-trigger"]').dataset.haptic,
            ).toBe("warning");
            await click('[data-slot="alert-dialog-trigger"]');
            await click(`[data-slot="alert-dialog-${action}"]`);
            expect(changed).toHaveBeenLastCalledWith(false, expect.any(Object));
        },
    );

    it("lets callers prevent an alert action from closing", async () => {
        const changed = vi.fn();
        await render(
            <AlertDialog defaultOpen onOpenChange={changed}>
                <AlertDialogContent>
                    <AlertDialogTitle>Confirm</AlertDialogTitle>
                    <AlertDialogAction
                        onClick={(event) => event.preventDefault()}
                    >
                        Save
                    </AlertDialogAction>
                </AlertDialogContent>
            </AlertDialog>,
        );
        await click('[data-slot="alert-dialog-action"]');
        expect(changed).not.toHaveBeenCalled();
    });

    it("keeps custom inputs accessible and forwards refs without leaking wrapper props", async () => {
        const ref = createRef<HTMLInputElement>();
        await render(
            <Input
                appearance="compact"
                containerClassName="test-container"
                aria-label="Amount"
                aria-invalid
                ref={ref}
                defaultValue="42"
            />,
        );
        expect(ref.current?.value).toBe("42");
        expect(ref.current?.getAttribute("appearance")).toBeNull();
        expect(element('[data-slot="input-container"]').className).toContain(
            "h-9",
        );
        expect(
            element('[data-slot="input-border"]').getAttribute("aria-hidden"),
        ).toBe("true");
    });

    it.each([{ value: 25 }, { value: [25] }, { value: [25, 75] }])(
        "renders the correct slider thumb count for %j",
        async ({ value }) => {
            await render(<Slider defaultValue={value} />);
            expect(
                document.querySelectorAll('[data-slot="slider-thumb"]'),
            ).toHaveLength(Array.isArray(value) ? value.length : 1);
            expect(element('[data-slot="slider"]').dataset.haptic).toBe(
                "selection",
            );
        },
    );

    it.each([{ value: 25 }, { value: [25] }])(
        "preserves the slider callback value shape for %j",
        async ({ value }) => {
            const changed = vi.fn();
            await render(
                <Slider defaultValue={value} onValueChange={changed} />,
            );
            await act(async () => {
                element('[data-slot="slider-thumb"] input').dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "ArrowRight",
                        bubbles: true,
                    }),
                );
            });
            expect(changed).toHaveBeenLastCalledWith(
                Array.isArray(value) ? [26] : 26,
                expect.any(Object),
            );
        },
    );

    it("connects accordion animations to Base UI's measured height", async () => {
        await render(
            <Accordion defaultValue={["one"]}>
                <AccordionItem value="one">
                    <AccordionTrigger>First</AccordionTrigger>
                    <AccordionContent>Details</AccordionContent>
                </AccordionItem>
            </Accordion>,
        );
        expect(
            element('[data-slot="accordion-content"]').style.getPropertyValue(
                "--radix-accordion-content-height",
            ),
        ).toBe("var(--accordion-panel-height)");
        await click('[data-slot="accordion-trigger"]');
        expect(
            element('[data-slot="accordion-trigger"]').getAttribute(
                "aria-expanded",
            ),
        ).toBe("false");
    });

    it("keeps linked table cells as real links and forwards their click events", async () => {
        const clicked = vi.fn((event) => event.preventDefault());
        await render(
            <Table>
                <TableBody>
                    <TableRow>
                        <TableCell href="/accounts" onClick={clicked}>
                            Account
                        </TableCell>
                    </TableRow>
                </TableBody>
            </Table>,
        );
        expect(element<HTMLAnchorElement>("td a").getAttribute("href")).toBe(
            "/accounts",
        );
        await click("td a");
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    it("supports popovers with a separate non-interactive anchor", async () => {
        await render(
            <Popover>
                <PopoverAnchor>Anchor</PopoverAnchor>
                <PopoverTrigger>Open</PopoverTrigger>
                <PopoverContent>
                    <PopoverTitle>Details</PopoverTitle>
                </PopoverContent>
            </Popover>,
        );
        expect(element('[data-slot="popover-anchor"]').tagName).toBe("DIV");
        await click('[data-slot="popover-trigger"]');
        expect(element('[data-slot="popover-content"]').textContent).toContain(
            "Details",
        );
    });

    it("retains toast managers and provider rendering", async () => {
        await render(<ToastProvider position="top-center" />);
        await act(async () => {
            toastManager.add({ title: "Saved", type: "success", timeout: 0 });
        });
        expect(element('[data-slot="toast-title"]').textContent).toBe("Saved");
        expect(element('[data-slot="toast-viewport"]').dataset.position).toBe(
            "top-center",
        );
        expect(document.querySelector('[data-slot="toast-action"]')).toBeNull();
        await click('[data-slot="toast-close"]');
    });

    it("renders anchored toasts through the separate manager", async () => {
        const ref = createRef<HTMLButtonElement>();
        await render(
            <AnchoredToastProvider>
                <button ref={ref} type="button">
                    Anchor
                </button>
            </AnchoredToastProvider>,
        );
        if (!ref.current) throw new Error("Missing toast anchor");
        const anchor = ref.current;
        await act(async () => {
            anchoredToastManager.add({
                title: "Copied",
                timeout: 0,
                positionerProps: { anchor },
                data: { tooltipStyle: true },
            });
        });
        expect(element('[data-slot="toast-popup"]').textContent).toContain(
            "Copied",
        );
    });
});
