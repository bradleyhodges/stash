"use client";

import { presets, type SoundName } from "./presets";
import { getSoundSettings, subscribeSoundSettings } from "./settings";
import { schedule } from "./synth";

export type { SoundName } from "./presets";
export {
    getSoundSettings,
    type SoundSettings,
    setSoundEnabled,
    setSoundVolume,
} from "./settings";
export { SOUND_NAMES as soundNames, SOUNDS as sounds };

const MAX_VOICES = 8;
const MAX_DELAY_MS = 300;
const MAX_WAKE_MS = 1000;
const DEFAULT_GAP_MS = 24;
const MAX_GAIN = 3;

/** All available cue names in preset order. */
const SOUND_NAMES: readonly SoundName[] = Object.freeze(
    Object.keys(presets) as SoundName[],
);

/** Plays a cue without requiring the caller to supply an event. */
export type SoundHandler = () => void;

/** Stable handlers such as onClick={sounds.landed} ignore React's event argument. */
const SOUNDS = Object.freeze(
    Object.fromEntries<SoundHandler>(
        SOUND_NAMES.map((name: SoundName) => [name, () => sound(name)]),
    ) as Record<SoundName, SoundHandler>,
);

/**
 * Checks a name from external data against the preset bank.
 *
 * @param value - The candidate cue name.
 *
 * @returns Whether the name belongs to a preset, excluding inherited properties.
 */
export const isSoundName = (value: unknown): value is SoundName =>
    typeof value === "string" && Object.hasOwn(presets, value);

export interface SoundOptions {
    /** Relative amplitude, from 0 to 3. Defaults to 1. */
    readonly gain?: number;
    /** Minimum gap in milliseconds. Defaults to 24. Use 0 for unrestricted repeats. */
    readonly gap?: number;
    /** Maps a position from 0 to 1 to 0.75× to 1.5× pitch. Omit for normal pitch. */
    readonly at?: number;
}

/**
 * Requests a UI cue without requiring a React provider or subscription.
 * Unavailable audio and muted preferences leave the triggering action unaffected.
 *
 * @param name - The preset to play.
 * @param options - Gain, repeat interval and pitch position for this play.
 *
 * @example
 * sound("paid");
 * sound("step", { at: 0.5, gap: 0 });
 */
export const sound = (name: SoundName, options?: SoundOptions): void => {
    if (typeof window === "undefined" || !isSoundName(name)) return;

    const { gain = 1, gap = DEFAULT_GAP_MS, at } = options ?? {};
    if (!Number.isFinite(gain) || gain <= 0) return;

    // Keep the original pitch when the control has no usable position
    const pitch =
        at !== undefined && Number.isFinite(at)
            ? 0.75 + 0.75 * Math.min(1, Math.max(0, at))
            : 1;

    // Timestamp the request so delayed playback can discard stale feedback
    request({
        name,
        time: performance.now(),
        pitch,
        gain: Math.min(MAX_GAIN, gain),
        gap: Number.isFinite(gap) ? Math.max(0, gap) : DEFAULT_GAP_MS,
    });
};

/**
 * Prepares audio during a gesture when the first cue follows asynchronous work.
 *
 * @example
 * unlockSound();
 * await saveChanges();
 * sound("landed");
 */
export const unlockSound = (): void => request();

interface Cue {
    name: SoundName;
    time: number;
    pitch: number;
    gain: number;
    gap: number;
}

interface Voice {
    bus: GainNode;
    sources: AudioScheduledSourceNode[];
}

interface Player {
    context: AudioContext;
    master: GainNode;
    voices: Set<Voice>;
    lastPlayed: Map<SoundName, number>;
    pending: Cue | undefined;
    wakeTimer: number | undefined;
    wakingFromGesture: boolean;
}

let player: Player | undefined;

let unsubscribe: (() => void) | undefined;

/**
 * Cancels pending playback and releases the shared audio device and settings
 * subscription. The next request can create a fresh player.
 */
export const disposeSounds = (): void => {
    // A muted player can have a subscription without an audio context
    unsubscribe?.();
    unsubscribe = undefined;

    const active = player;
    if (!active) return;

    // Detach the player before a pending resume can complete
    player = undefined;
    window.clearTimeout(active.wakeTimer);
    active.pending = undefined;
    active.voices.clear();

    void closeContext(active.context);
};

/**
 * Releases an audio context without letting a shutdown failure interrupt the UI.
 *
 * @param context - The discarded player's audio context.
 */
const closeContext = async (context: AudioContext): Promise<void> => {
    if (context.state === "closed") return;

    try {
        await context.close();
    } catch (error) {
        console.debug("Could not close the sound context.", error);
    }
};

/**
 * Prepares the shared player and delivers a cue when the audio device is ready.
 *
 * @param cue - The requested cue, omitted when only unlocking audio.
 */
const request = (cue?: Cue): void => {
    // Avoid opening the device before the browser has seen a user gesture
    if (
        typeof window === "undefined" ||
        window.navigator.userActivation?.hasBeenActive === false
    )
        return;

    try {
        if (player?.context.state === "closed") disposeSounds();

        // Stay subscribed while muted so another tab can re-enable playback
        unsubscribe ??= subscribeSoundSettings(applySettings);

        const { enabled, volume } = getSoundSettings();
        if (!enabled || volume === 0) return;

        // Defer allocating the device until the user allows audible feedback
        player ??= createPlayer(volume);
        if (!player) return;

        // Only the latest cue remains relevant while the device wakes
        if (player.context.state !== "running") {
            if (cue) player.pending = cue;

            void wake(player);
            return;
        }

        if (!cue) return;

        player.pending = undefined;
        play(player, cue);
    } catch (error) {
        // Let the next gesture retry with a fresh device
        disposeSounds();
        console.debug("Could not prepare or play a sound.", error);
    }
};

/** Applies preference changes immediately to the active and pending cues. */
const applySettings = (): void => {
    const active = player;
    if (!active || active.context.state === "closed") return;

    const { enabled, volume } = getSoundSettings();

    // Cancel scheduled layers and allow immediate replay after unmuting
    if (!enabled || volume === 0) {
        active.pending = undefined;
        active.lastPlayed.clear();

        for (const voice of active.voices) stopVoice(active, voice);
    }

    // Smooth volume changes to prevent clicks in active cues
    active.master.gain.setTargetAtTime(
        volume,
        active.context.currentTime,
        0.02,
    );
};

/**
 * Connects a shared gain control to the browser's audio output.
 *
 * @param volume - Initial master gain from the current preferences.
 *
 * @returns A new player, or undefined when Web Audio is unavailable.
 *
 * @throws If the browser cannot open the device or initialise the audio graph.
 */
const createPlayer = (volume: number): Player | undefined => {
    // Older WebKit versions expose only the prefixed constructor
    const Audio =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;

    if (!Audio) return;

    const context = new Audio();

    try {
        // Route all voices through one gain node for volume changes
        const master = context.createGain();
        master.gain.value = volume;
        master.connect(context.destination);

        return {
            context,
            master,
            voices: new Set(),
            lastPlayed: new Map(),
            pending: undefined,
            wakeTimer: undefined,
            wakingFromGesture: false,
        };
    } catch (error) {
        // Release the context here because the caller never received it
        void closeContext(context);
        throw error;
    }
};

/**
 * Starts resuming audio within the current gesture and drops stale cues if the
 * browser delays playback.
 *
 * @param active - The player that owns this resume attempt.
 *
 * @returns A promise that settles when the browser responds.
 */
const wake = async (active: Player): Promise<void> => {
    const gesture = window.navigator.userActivation?.isActive === true;

    // Only a real gesture can supersede a blocked hover
    if (active.wakeTimer !== undefined) {
        if (!gesture || active.wakingFromGesture) return;

        window.clearTimeout(active.wakeTimer);
    }

    active.wakingFromGesture = gesture;

    // Bound the device wait separately so replacement cues retain their own freshness check
    const timer = window.setTimeout(() => {
        if (player !== active || active.wakeTimer !== timer) return;

        active.pending = undefined;
        active.wakeTimer = undefined;

        if (active.context.state !== "running") disposeSounds();
    }, MAX_WAKE_MS);

    active.wakeTimer = timer;

    try {
        // Call resume before yielding control to preserve user activation
        await active.context.resume();
        if (player !== active || active.wakeTimer !== timer) return;

        // Claim the latest cue once and discard it if its interaction has passed
        const cue = active.pending;
        active.pending = undefined;

        if (
            cue &&
            active.context.state === "running" &&
            performance.now() - cue.time <= MAX_DELAY_MS
        )
            play(active, cue);
    } catch (error) {
        // A superseded attempt must never close the working player
        if (player === active && active.wakeTimer === timer) disposeSounds();

        console.debug("Could not resume sound playback.", error);
    } finally {
        // Leave any newer attempt's timeout intact
        if (active.wakeTimer === timer) {
            window.clearTimeout(timer);
            active.wakeTimer = undefined;
        }
    }
};

/**
 * Schedules a cue within the repeat interval and simultaneous voice limits.
 *
 * @param active - The running player that owns the scheduled sources.
 * @param cue - The validated playback request.
 */
const play = (active: Player, cue: Cue): void => {
    // Suppress rapid repeats of the same cue before allocating audio nodes
    const now = performance.now();
    const last = active.lastPlayed.get(cue.name);
    if (last !== undefined && now - last < cue.gap) return;

    // Route every layer through one bus so the whole cue can fade together
    const { context } = active;
    const bus = context.createGain();
    bus.connect(active.master);

    const sources = schedule(
        context,
        bus,
        presets[cue.name],
        undefined,
        cue.pitch,
        cue.gain,
    );

    // Silent layers must neither displace another voice nor suppress a subsequent cue
    if (sources.length === 0) {
        bus.disconnect();
        return;
    }

    // Set iteration follows insertion order, so the oldest voice fades first
    if (active.voices.size >= MAX_VOICES) {
        const oldest = active.voices.values().next().value;
        if (oldest) stopVoice(active, oldest);
    }

    // Count a play only after the sources have been scheduled successfully
    const voice: Voice = { bus, sources };
    active.voices.add(voice);
    active.lastPlayed.set(cue.name, now);

    // Keep the bus connected until the final layer finishes
    let remaining = sources.length;

    for (const source of sources) {
        source.onended = () => {
            source.onended = null;
            source.disconnect();

            remaining -= 1;
            if (remaining > 0) return;

            bus.disconnect();
            active.voices.delete(voice);
        };
    }
};

/**
 * Fades a muted or displaced voice and cancels layers that have yet to start.
 *
 * @param active - The player whose voice slot should be released.
 * @param voice - The cue's shared gain node and scheduled layers.
 */
const stopVoice = (active: Player, voice: Voice): void => {
    active.voices.delete(voice);

    // Let the gain approach silence before stopping the sources to avoid clicks
    const now = active.context.currentTime;
    voice.bus.gain.setTargetAtTime(0, now, 0.003);

    for (const source of voice.sources) source.stop(now + 0.015);
};
