import {
    InputGroupAddonContext,
    InputGroupContext,
} from "@repo/design-system/components/kumo/components/input-group/context";
import { Button as InputButton } from "@repo/design-system/components/kumo/components/input-group/input-group-button";
import { Select } from "@repo/design-system/components/kumo/components/select/select";
import { Tabs } from "@repo/design-system/components/kumo/components/tabs/tabs";
import { useSliderWithInput } from "@repo/design-system/hooks/use-slider-with-input";
import { act, forwardRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let container: HTMLDivElement;
let root: Root;

/** Give each mounted option an identity so reordering can be distinguished from remounting. */
const OptionLabel = ({
    name,
    nextIdentity,
}: {
    name: string;
    nextIdentity: () => number;
}) => {
    const [identity] = useState(nextIdentity);

    return <span data-identity={identity}>{name}</span>;
};

const Icon = forwardRef<SVGSVGElement, { size?: string | number }>(
    ({ size }, ref) => <svg ref={ref} data-icon-size={size} />,
);

/** Expose the slider hook’s edited text across successive parent renders. */
const Slider = ({ initial }: { initial: number[] }) => {
    const state = useSliderWithInput({
        initialValue: initial,
        defaultValue: [5],
    });

    return (
        <button type="button" onClick={() => state.handleSliderChange([8])}>
            {state.inputValues.join(",")}
        </button>
    );
};

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it("retains object and numeric option label state when generic items reorder", async () => {
    let created = 0;
    const nextIdentity = () => ++created;
    const first = { id: "first" },
        second = { id: "second" };
    const items = [
        {
            value: first,
            label: <OptionLabel name="First" nextIdentity={nextIdentity} />,
        },
        {
            value: second,
            label: <OptionLabel name="Second" nextIdentity={nextIdentity} />,
        },
        {
            value: 7,
            label: <OptionLabel name="Number" nextIdentity={nextIdentity} />,
        },
    ];
    await act(async () =>
        root.render(
            <Select<unknown> aria-label="Choice" items={items} defaultOpen />,
        ),
    );
    const identities = () =>
        Object.fromEntries(
            [
                ...document.querySelectorAll('[role="option"] [data-identity]'),
            ].map((node) => [
                node.textContent,
                node.getAttribute("data-identity"),
            ]),
        );
    const before = identities();
    expect(Object.keys(before)).toHaveLength(3);
    await act(async () =>
        root.render(
            <Select<unknown>
                aria-label="Choice"
                items={[items[2], items[0], items[1]]}
                defaultOpen
            />,
        ),
    );
    expect(identities()).toEqual(before);
});

it("keeps select field labels, hidden naming, errors and loading behavior", async () => {
    await act(async () =>
        root.render(
            <Select
                label="Country"
                items={{ au: "Australia" }}
                placeholder="Choose"
                error="Pick a country"
            />,
        ),
    );
    expect(container.textContent).toContain("Country");
    expect(container.textContent).toContain("Pick a country");
    await act(async () =>
        root.render(
            <Select
                aria-label="Pick a country"
                items={{ au: "Australia" }}
                loading
            />,
        ),
    );
    expect(
        container
            .querySelector('[role="combobox"]')
            ?.getAttribute("aria-label"),
    ).toBe("Pick a country");
    expect(container.querySelector("button")?.disabled).toBe(true);
});

it("keeps tabs controlled and uncontrolled selection behavior after trigger extraction", async () => {
    const changed = vi.fn();
    const tabs = [
        { value: "one", label: "One" },
        { value: "two", label: "Two" },
    ];
    await act(async () =>
        root.render(
            <Tabs tabs={tabs} selectedValue="one" onValueChange={changed} />,
        ),
    );
    const buttons =
        container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(buttons[0].getAttribute("aria-selected")).toBe("true");
    await act(async () => buttons[1].click());
    expect(changed).toHaveBeenLastCalledWith("two");
    expect(buttons[1].getAttribute("aria-selected")).toBe("true");
    await act(async () =>
        root.render(
            <Tabs
                key="controlled"
                tabs={tabs}
                value="one"
                variant="underline"
                size="sm"
            />,
        ),
    );
    expect(
        container.querySelector('[role="tab"]')?.getAttribute("aria-selected"),
    ).toBe("true");
});

it("preserves contextual button icon sizing, inherited disabled and explicit overrides", async () => {
    const render = (disabled?: boolean) => (
        <InputGroupContext
            value={{
                size: "base",
                focusMode: "container",
                disabled: true,
                inputId: "input",
            }}
        >
            <InputGroupAddonContext value={true}>
                <InputButton icon={Icon} tooltip="Copy" disabled={disabled} />
            </InputGroupAddonContext>
        </InputGroupContext>
    );
    await act(async () => root.render(render()));
    expect(container.querySelector("button")?.disabled).toBe(true);
    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe(
        "Copy",
    );
    expect(container.querySelector("svg")?.getAttribute("data-icon-size")).toBe(
        "18",
    );
    await act(async () => root.render(render(false)));
    expect(container.querySelector("button")?.disabled).toBe(false);
});

it("initializes slider text once and retains edited values across parent renders", async () => {
    await act(async () => root.render(<Slider initial={[5]} />));
    expect(container.textContent).toBe("5");
    await act(async () => container.querySelector("button")?.click());
    await act(async () => root.render(<Slider initial={[20]} />));
    expect(container.textContent).toBe("8");
});
