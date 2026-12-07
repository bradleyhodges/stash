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
import { Checkbox } from "@repo/design-system/components/checkbox";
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
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/select";
import {
    Sheet,
    SheetContent,
    SheetTitle,
    SheetTrigger,
} from "@repo/design-system/components/sheet";
import { Slider } from "@repo/design-system/components/slider";
import { Switch } from "@repo/design-system/components/switch";
import {
    Table,
    TableBody,
    TableCell,
    TableRow,
} from "@repo/design-system/components/table";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import {
    AnchoredToastProvider,
    anchoredToastManager,
    ToastProvider,
    toastManager,
} from "@repo/design-system/components/toast";
import {
    ToggleGroup,
    ToggleGroupItem,
} from "@repo/design-system/components/toggle-group";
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
    it.each([
        ["primary", "medium"],
        ["destructive", "warning"],
        ["secondary-destructive", undefined],
        ["tertiary", undefined],
        ["outline", undefined],
        ["secondary", undefined],
        ["ghost", undefined],
    ] as const)(
        "uses %s button feedback and forwards refs and events",
        async (variant, haptic) => {
            const ref = createRef<HTMLButtonElement>();
            const onClick = vi.fn();
            await render(
                <Button ref={ref} variant={variant} onClick={onClick}>
                    Action
                </Button>,
            );
            expect(ref.current?.dataset.haptic).toBe(haptic);
            expect(ref.current?.className).toContain(
                "transition-[color,background-color,border-color,box-shadow,scale]",
            );
            await click("button");
            expect(onClick).toHaveBeenCalledTimes(1);
        },
    );

    it("allows press motion to be disabled without leaking the animate prop", async () => {
        await render(<Button animate={false}>Action</Button>);
        expect(element("button").hasAttribute("animate")).toBe(false);
        expect(element("button").className).not.toContain("active:scale");
    });

    it("allows haptic opt-out and blocks disabled activation", async () => {
        const onClick = vi.fn();
        await render(
            <Button disabled data-haptic="none" onClick={onClick}>
                Action
            </Button>,
        );
        expect(element("button").dataset.haptic).toBe("none");
        await click("button");
        expect(onClick).not.toHaveBeenCalled();
    });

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

    it.each([Checkbox, Switch])(
        "retains checked callbacks and light feedback",
        async (Control) => {
            const changed = vi.fn();
            await render(
                <Control aria-label="Enabled" onCheckedChange={changed} />,
            );
            await click('[data-haptic="light"]');
            expect(changed).toHaveBeenCalledWith(true, expect.any(Object));
            expect(
                element('[data-haptic="light"]').getAttribute("aria-checked"),
            ).toBe("true");
        },
    );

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

    it("retains sheet trigger feedback and full-distance animation", async () => {
        await render(
            <Sheet>
                <SheetTrigger>Open</SheetTrigger>
                <SheetContent>
                    <SheetTitle>Panel</SheetTitle>
                </SheetContent>
            </Sheet>,
        );
        expect(element('[data-slot="sheet-trigger"]').dataset.haptic).toBe(
            "medium",
        );
        await click('[data-slot="sheet-trigger"]');
        expect(element('[data-slot="sheet-content"]').className).toContain(
            "translate-x-full",
        );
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

    it("renders select labels and preserves selection feedback and custom trigger styles", async () => {
        const changed = vi.fn();
        await render(
            <Select
                defaultValue="a"
                items={[
                    { value: "a", label: "Alpha" },
                    { value: "b", label: "Beta" },
                ]}
                onValueChange={changed}
            >
                <SelectTrigger appearance="compact">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                    <SelectGroup>
                        <SelectItem value="a">Alpha</SelectItem>
                        <SelectItem value="b">Beta</SelectItem>
                    </SelectGroup>
                </SelectContent>
            </Select>,
        );
        expect(element('[data-slot="select-trigger"]').textContent).toContain(
            "Alpha",
        );
        await click('[data-slot="select-trigger"]');
        expect(element('[data-slot="select-item"]').dataset.haptic).toBe(
            "selection",
        );
        const options = document.querySelectorAll<HTMLElement>(
            '[data-slot="select-item"]',
        );
        await act(async () => options[1].click());
        expect(changed).toHaveBeenCalledWith("b", expect.any(Object));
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

    it("keeps tabs and toggle groups interactive with selection feedback", async () => {
        const tabsChanged = vi.fn();
        const togglesChanged = vi.fn();
        await render(
            <>
                <Tabs defaultValue="first" onValueChange={tabsChanged}>
                    <TabsList>
                        <TabsTrigger value="first">First</TabsTrigger>
                        <TabsTrigger value="second">Second</TabsTrigger>
                    </TabsList>
                    <TabsContent value="first">One</TabsContent>
                    <TabsContent value="second">Two</TabsContent>
                </Tabs>
                <ToggleGroup
                    defaultValue={["a"]}
                    onValueChange={togglesChanged}
                >
                    <ToggleGroupItem value="a">A</ToggleGroupItem>
                    <ToggleGroupItem value="b">B</ToggleGroupItem>
                </ToggleGroup>
            </>,
        );
        await act(async () =>
            document
                .querySelectorAll<HTMLElement>('[data-slot="tabs-trigger"]')[1]
                .click(),
        );
        expect(tabsChanged).toHaveBeenCalledWith("second", expect.any(Object));
        await act(async () =>
            document
                .querySelectorAll<HTMLElement>(
                    '[data-slot="toggle-group-item"]',
                )[1]
                .click(),
        );
        expect(togglesChanged).toHaveBeenCalledWith(["b"], expect.any(Object));
        expect(element('[data-slot="tabs-trigger"]').dataset.haptic).toBe(
            "selection",
        );
    });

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
