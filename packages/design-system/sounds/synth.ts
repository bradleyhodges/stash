// Exponential ramps require a positive gain even at the quietest point
const FLOOR = 0.0001;
const NOISE_DURATION_SECONDS = 2;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** One layer of a cue, with times in milliseconds and frequencies in Hz. */
export type Note = Readonly<
    {
        hz: number;
        /** Target frequency, reached after `glide` or at the end of the note. */
        to?: number;
        glide?: number;
        /** Start offset within the cue. */
        at?: number;
        ms: number;
        /** Peak amplitude, reached after the attack. */
        gain: number;
        atk?: number;
        /** Use a linear attack instead of an exponential one. */
        lin?: boolean;
        /** Optional low-pass cutoff after synthesis. */
        cut?: number;
    } & (
        | { wave?: Exclude<OscillatorType, "custom">; noise?: never; q?: never }
        | { noise: "bandpass" | "lowpass"; q?: number; wave?: never }
    )
>;

/**
 * Schedules all layers of a cue against a single audio clock.
 *
 * @param context - Live or offline context that owns the audio graph.
 * @param output - Destination for the mixed layers in that context.
 * @param notes - Layer definitions with offsets relative to the cue.
 * @param startTime - Audio clock time in seconds. Defaults to the current time.
 * @param pitch - Multiplier for oscillator and noise filter frequencies.
 * @param gain - Multiplier for each layer's peak amplitude.
 *
 * @returns Sources to stop and disconnect, or an empty array for a muted cue.
 *
 * @example
 * const sources = schedule(context, context.destination, presets.paid);
 */
export const schedule = (
    context: BaseAudioContext,
    output: AudioNode,
    notes: readonly Note[],
    startTime?: number,
    pitch: number = 1,
    gain: number = 1,
): AudioScheduledSourceNode[] => {
    const sources: AudioScheduledSourceNode[] = [];
    if (gain <= 0) return sources;

    // Prepare noise before reading the clock to avoid delaying short attacks
    if (!noiseBuffers.has(context) && notes.some((note: Note) => note.noise))
        whiteNoise(context);

    const baseTime = startTime ?? context.currentTime;

    for (const note of notes) {
        // Web Audio converts peaks to float32 and rejects zero in exponential ramps
        const peak = Math.fround(note.gain * gain);
        if (peak <= 0) continue;

        // Convert the preset's millisecond offsets to absolute audio clock times
        const start = baseTime + (note.at ?? 0) / 1000;
        const duration = note.ms / 1000;
        const end = start + duration;

        // Leave at least 40% of the note for the decay back to silence
        const envelope = context.createGain();
        const attack = Math.min((note.atk ?? 4) / 1000, duration * 0.6);

        envelope.gain.setValueAtTime(FLOOR, start);

        if (note.lin)
            envelope.gain.linearRampToValueAtTime(peak, start + attack);
        else envelope.gain.exponentialRampToValueAtTime(peak, start + attack);

        envelope.gain.exponentialRampToValueAtTime(FLOOR, end);
        envelope.connect(output);

        // Apply the optional cutoff before the envelope for either kind of source
        let input: AudioNode = envelope;

        if (note.cut !== undefined) {
            const lowpass = context.createBiquadFilter();
            lowpass.type = "lowpass";
            lowpass.frequency.value = note.cut;
            lowpass.connect(envelope);
            input = lowpass;
        }

        let source: AudioScheduledSourceNode;

        if (note.noise) {
            // Shape the shared noise with a filter tuned to this note
            const noise = context.createBufferSource();
            noise.buffer = whiteNoise(context);
            noise.loop = true;

            const filter = context.createBiquadFilter();
            filter.type = note.noise;
            tune(filter.frequency, note, pitch, start, end);

            if (note.q !== undefined) filter.Q.value = note.q;

            // Vary the offset so repeated cues use different samples
            noise.connect(filter).connect(input);
            noise.start(start, Math.random() * 1.5);
            source = noise;
        } else {
            // Tonal layers follow the same pitch curve directly on the oscillator
            const oscillator = context.createOscillator();
            oscillator.type = note.wave ?? "sine";
            tune(oscillator.frequency, note, pitch, start, end);
            oscillator.connect(input);
            oscillator.start(start);
            source = oscillator;
        }

        // Allow the envelope to settle before stopping the source
        source.stop(end + 0.02);
        sources.push(source);
    }

    return sources;
};

/**
 * Generates white noise once per context without retaining discarded contexts.
 *
 * @param context - The context whose sample rate determines the buffer length.
 *
 * @returns The shared mono noise buffer for this context.
 */
const whiteNoise = (context: BaseAudioContext): AudioBuffer => {
    const cached = noiseBuffers.get(context);
    if (cached) return cached;

    // Fill the loop with independent samples spanning the full amplitude range
    const buffer = context.createBuffer(
        1,
        Math.floor(context.sampleRate * NOISE_DURATION_SECONDS),
        context.sampleRate,
    );
    const samples = buffer.getChannelData(0);

    for (let index = 0; index < samples.length; index++)
        samples[index] = Math.random() * 2 - 1;

    noiseBuffers.set(context, buffer);

    return buffer;
};

/**
 * Applies the cue's pitch multiplier to both ends of a note's frequency curve.
 *
 * @param frequency - Oscillator frequency or noise filter cutoff.
 * @param note - Starting frequency and optional glide.
 * @param pitch - Frequency multiplier for the cue.
 * @param start - Start of the note in audio clock seconds.
 * @param end - End of the note in audio clock seconds.
 */
const tune = (
    frequency: AudioParam,
    note: Note,
    pitch: number,
    start: number,
    end: number,
): void => {
    frequency.setValueAtTime(note.hz * pitch, start);
    if (note.to === undefined) return;

    // Spread the glide over the full note unless the preset specifies a duration
    const targetTime =
        note.glide === undefined ? end : start + note.glide / 1000;

    frequency.exponentialRampToValueAtTime(note.to * pitch, targetTime);
};
