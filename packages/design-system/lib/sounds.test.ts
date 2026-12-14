import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
});

/** Runs the real scheduler against a controllable device and origin storage. */
const setupPlayer = async (suspended = false) => {
    vi.useFakeTimers();

    const storage = new Map<string, string>();
    let resolveResume: () => void;
    const pending = new Promise<void>((resolve) => {
        resolveResume = resolve;
    });
    const resume = vi.fn(() => pending);
    const disconnect = vi.fn();
    const fade = vi.fn();
    const start = vi.fn();
    const close = vi.fn();

    // Record the scheduled notes and voice cleanup without opening an audio device
    let state = suspended ? "suspended" : "running";

    class TestAudioContext {
        currentTime = 0;
        resume = resume;
        close = close;

        get state() {
            return state;
        }

        createGain = () => ({
            connect: vi.fn(),
            disconnect,
            gain: {
                setValueAtTime: vi.fn(),
                setTargetAtTime: fade,
                exponentialRampToValueAtTime: vi.fn(),
            },
        });

        createBiquadFilter = () => ({ frequency: {}, connect: vi.fn() });

        createOscillator = () => ({
            frequency: {
                setValueAtTime: vi.fn(),
                exponentialRampToValueAtTime: vi.fn(),
            },
            connect: vi.fn(),
            start,
            stop: vi.fn(),
        });
    }

    vi.stubGlobal("window", {
        navigator: {},
        setTimeout,
        clearTimeout,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        AudioContext: TestAudioContext,
        localStorage: {
            getItem: (key: string) => storage.get(key),
            setItem: (key: string, value: string) => storage.set(key, value),
        },
    });

    // Resolve the pending browser request independently of the cue's timestamp
    const wake = async (): Promise<void> => {
        state = "running";
        resolveResume();
        await pending;
    };

    return {
        ...(await import("../sounds")),
        resume,
        close,
        disconnect,
        fade,
        start,
        storage,
        wake,
    };
};

it("plays a replacement cue that remains fresh after the first cue expires", async () => {
    const player = await setupPlayer(true);

    player.sound("hover");
    vi.advanceTimersByTime(290);
    player.sound("click");
    vi.advanceTimersByTime(20);
    await player.wake();

    expect(player.resume).toHaveBeenCalledOnce();
    expect(player.start).toHaveBeenCalledOnce();
    expect(player.close).not.toHaveBeenCalled();
});

it("drops a stale cue while still allowing the device to wake", async () => {
    const player = await setupPlayer(true);

    player.sound("click");
    vi.advanceTimersByTime(310);
    await player.wake();

    expect(player.start).not.toHaveBeenCalled();
    expect(player.close).not.toHaveBeenCalled();
});

it("releases a blocked device and ignores a late resume", async () => {
    const player = await setupPlayer(true);

    player.sound("click");
    vi.advanceTimersByTime(1000);
    await player.wake();

    expect(player.start).not.toHaveBeenCalled();
    expect(player.close).toHaveBeenCalledOnce();
});

it("preserves every active voice and the repeat allowance for a silent peak", async () => {
    const player = await setupPlayer();

    for (let index = 0; index < 8; index++) player.sound("hover", { gap: 0 });

    player.sound("click", { gain: 1e-50 });

    expect(player.start).toHaveBeenCalledTimes(8);
    expect(player.disconnect).toHaveBeenCalledOnce();
    expect(player.fade).not.toHaveBeenCalled();
    expect(player.close).not.toHaveBeenCalled();

    player.sound("click");

    expect(player.start).toHaveBeenCalledTimes(9);
    expect(player.fade).toHaveBeenCalledOnce();
});

it("merges edits against the persisted preferences before storage events arrive", async () => {
    const player = await setupPlayer();
    const key = "ui-sounds:v1";

    // Another tab muted after this tab last read the preferences
    expect(player.getSoundSettings().enabled).toBe(true);
    player.storage.set(key, JSON.stringify({ enabled: false, volume: 1 }));
    player.setSoundVolume(0.4);

    expect(player.getSoundSettings()).toEqual({ enabled: false, volume: 0.4 });

    player.storage.set(key, JSON.stringify({ enabled: false, volume: 0.7 }));
    player.setSoundEnabled(true);

    expect(player.getSoundSettings()).toEqual({ enabled: true, volume: 0.7 });
    expect(player.storage.get(key)).toBe(
        JSON.stringify(player.getSoundSettings()),
    );
});

it("preserves unsaved preferences when storage writes fail", async () => {
    const player = await setupPlayer();

    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
        throw new Error("Storage blocked");
    });

    player.setSoundEnabled(false);
    player.setSoundVolume(0.5);

    expect(player.getSoundSettings()).toEqual({ enabled: false, volume: 0.5 });
});
