import {
    getSoundSettings,
    type SoundName,
    setSoundEnabled,
    setSoundVolume,
    sound,
    soundNames,
} from "./index";
import { presets } from "./presets";
import { subscribeSoundSettings } from "./settings";
import type { Note } from "./synth";

const ESSENTIALS: SoundName[] = [
    "landed",
    "click",
    "copied",
    "paid",
    "hover",
    "open",
    "close",
    "warning",
    "bubbleTap",
    "mechToggle",
    "pressSuccess",
    "ready",
];
const NAMES = [...new Set([...ESSENTIALS, ...[...soundNames].sort()])];
const GROUPS: Record<string, (name: SoundName) => boolean> = {
    All: () => true,
    Essentials: (name) => ESSENTIALS.includes(name),
    Mechanical: (name) => /^mech[A-Z]/.test(name),
    Bubble: (name) => /^bubble[A-Z]/.test(name),
    Press: (name) => /^press[A-Z]/.test(name),
    Cards: (name) => /^card[A-Z]/.test(name),
};

/** Binds a required control in the standalone HTML template. */
const element = <T extends Element = HTMLElement>(
    selector: string,
    root: ParentNode = document,
): T => {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing sound picker control ${selector}.`);

    return node;
};

const FILTERS = element("#filters");
const SEARCH = element<HTMLInputElement>("#search");
const VOLUME = element<HTMLInputElement>("#volume");
const MUTE = element<HTMLButtonElement>("#mute");
const TILES = new Map<SoundName, HTMLButtonElement>();

let group = "All";
let selected: SoundName = "landed";
let statusTimer: number | undefined;

/** Includes the final layer's start offset in the displayed duration. */
const duration = (notes: readonly Note[]): number =>
    Math.max(...notes.map((note) => (note.at ?? 0) + note.ms));

/** Samples the attack and decay of every layer for the stylised waveform. */
const envelope = (notes: readonly Note[], length: number): string => {
    // Combine layers that overlap each of the 56 columns in the SVG
    const peaks = Array.from({ length: 56 }, (_, index) => {
        const start = (index * length) / 56;
        const end = ((index + 1) * length) / 56;

        return notes.reduce((total, note) => {
            const offset = note.at ?? 0;
            if (offset >= end || offset + note.ms <= start) return total;

            // Match the synth's linear or exponential attack before the decay
            const attack = Math.min(note.atk ?? 4, note.ms * 0.6);
            const peak = note.gain;
            if (end <= offset + attack) {
                const progress = (end - offset) / attack;

                return (
                    total +
                    (note.lin
                        ? 0.0001 + (peak - 0.0001) * progress
                        : 0.0001 * (peak / 0.0001) ** progress)
                );
            }

            const decay =
                Math.max(0, start - offset - attack) / (note.ms - attack);

            return total + peak * (0.0001 / peak) ** decay;
        }, 0);
    });

    // Scale each cue independently for the fixed view box
    const maximum = Math.max(...peaks, 0.0001);

    return peaks
        .map((peak, index) => {
            const height = 0.8 + 39 * Math.sqrt(peak / maximum);

            return `M${index * 5 + 2.5} ${43 - height}v${2 * height}`;
        })
        .join("");
};

/** Updates the player, waveform and copyable examples for the chosen cue. */
const select = (name: SoundName): void => {
    TILES.get(selected)?.setAttribute("aria-pressed", "false");
    selected = name;
    TILES.get(name)?.setAttribute("aria-pressed", "true");

    const notes = presets[name];
    const length = duration(notes);

    element("#selected").textContent = name;
    element("#timing").textContent =
        `${Math.round(length)} ms · ${notes.length} ${notes.length === 1 ? "layer" : "layers"}`;
    element("#call").textContent = JSON.stringify(name);
    element("#handler").textContent = name;
    element("#replay").setAttribute("aria-label", `Play ${name}`);
    element("#bars").setAttribute("d", envelope(notes, length));
};

/** Plays the selected preset with optional motion feedback. */
const play = (name: SoundName): void => {
    sound(name);
    if (name !== selected) select(name);

    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        element("#bars").animate?.([{ opacity: 0.32 }, { opacity: 1 }], {
            duration: 250,
        });
};

/** Applies the group filter while keeping the All count tied to the search alone. */
const filter = (): void => {
    const term = SEARCH.value.toLowerCase().replace(/[\s_-]+/g, "");
    let matches = 0;
    let shown = 0;

    for (const [name, tile] of TILES) {
        const found = name.toLowerCase().includes(term);
        tile.hidden = !found || !GROUPS[group](name);

        if (found) matches++;
        if (!tile.hidden) shown++;
    }

    element("#empty").hidden = shown > 0;
    element("#count").textContent = String(matches);

    for (const button of FILTERS.querySelectorAll("button"))
        button.setAttribute(
            "aria-pressed",
            String(button.dataset.group === group),
        );

    if (window.scrollY) window.scrollTo(0, 0);
};

/** Reflects the shared player settings, including changes from other tabs. */
const showVolume = (): void => {
    const { enabled, volume } = getSoundSettings();
    const muted = !enabled || volume === 0;

    VOLUME.value = muted ? "0" : String(Math.round(volume * 100));
    element("#percent").textContent = `${VOLUME.value}%`;
    MUTE.title = muted ? "Unmute sounds" : "Mute sounds";
    MUTE.setAttribute("aria-label", MUTE.title);
    element("#waves").setAttribute(
        "d",
        muted ? "m16 9 6 6m0-6-6 6" : "M16 8q3 4 0 8M19 5q6 7 0 14",
    );
};

/** Copies a snippet or selects the text when the browser blocks clipboard access. */
const copy = async (button: Element, code: Element): Promise<void> => {
    window.clearTimeout(statusTimer);
    const status = element("#status");

    try {
        await navigator.clipboard.writeText(code.textContent ?? "");
        button.classList.add("done");
        element("use", button).setAttribute("href", "#check");

        window.setTimeout(() => {
            button.classList.remove("done");
            element("use", button).setAttribute("href", "#duplicate");
        }, 1200);

        status.textContent = "Copied to clipboard";
    } catch {
        // Leave the original example selected for the device's Copy command
        const range = document.createRange();
        range.selectNodeContents(code);

        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        status.textContent = "Code selected. Use your device’s Copy command.";
    }

    statusTimer = window.setTimeout(() => {
        status.textContent = "";
    }, 2400);
};

// Populate the grid from the same preset bank as the player
const template = element<HTMLTemplateElement>("#item");
const grid = element("#grid");

for (const name of NAMES) {
    const tile = element<HTMLButtonElement>(
        "button",
        template.content,
    ).cloneNode(true) as HTMLButtonElement;

    element(".name", tile).textContent = name;
    element(".length", tile).textContent =
        `${Math.round(duration(presets[name]))} ms`;
    tile.setAttribute("aria-pressed", "false");
    tile.addEventListener("click", () => play(name));
    TILES.set(name, tile);
    grid.append(tile);
}

select(selected);
element("#replay").addEventListener("click", () => play(selected));

// Keep the active category and search independent
for (const label of Object.keys(GROUPS)) {
    const button = document.createElement("button");
    button.dataset.group = label;
    button.textContent = label;

    if (label === "All") {
        const count = document.createElement("span");
        count.id = "count";
        button.append(count);
    }

    button.addEventListener("click", () => {
        group = label;
        filter();
    });
    FILTERS.append(button);
}

SEARCH.addEventListener("input", filter);
element("#reset").addEventListener("click", () => {
    group = "All";
    SEARCH.value = "";
    filter();
    SEARCH.focus();
});
document.addEventListener("keydown", (event) => {
    if (
        event.key !== "/" ||
        event.target === SEARCH ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
    )
        return;

    event.preventDefault();
    SEARCH.focus();
    SEARCH.select();
});
filter();

// Only unmute if the control already showed a muted state before the edit
VOLUME.addEventListener("input", () => {
    const { enabled } = getSoundSettings();
    setSoundVolume(VOLUME.valueAsNumber / 100);

    if (!enabled) setSoundEnabled(true);
});
MUTE.addEventListener("click", () => {
    const { enabled, volume } = getSoundSettings();
    if (volume === 0) setSoundVolume(0.5);

    setSoundEnabled(!enabled || volume === 0);
});
subscribeSoundSettings(showVolume);
showVolume();

for (const button of document.querySelectorAll(".copy")) {
    const code = button.parentElement?.querySelector("code");
    if (code) button.addEventListener("click", () => copy(button, code));
}
