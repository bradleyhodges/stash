import type { Variants } from "framer-motion";

/**
 * Choreography for a tab change on the employee page.
 *
 * A change reads as one directional gesture. The outgoing panel slides away
 * from the tab the user picked while its cards drop, blur and fade in reading
 * order - down each column, then across. The incoming panel glides in from the
 * opposite edge and its cards land in that same order, which walks the eye back
 * to the top left of the new content.
 *
 * Only transform, opacity and filter are animated, so the work stays off the
 * layout path, and the blur is dropped once a card lands rather than left at
 * `blur(0px)`, which would keep a containing block and a compositing layer on
 * every card for nothing.
 */

/** Horizontal distance a panel travels, in pixels. */
const PANEL_TRAVEL = 32;

/** Vertical distance a card travels, in pixels. */
const CARD_TRAVEL = 0;

const CARD_BLUR = 6;

/**
 * The incoming panel is held back for a beat so the outgoing cards have begun
 * to clear. Without it the two sets of cards overlap at full strength and read
 * as one muddy stack.
 */
const ENTER_DELAY = 0.08;

/** Seconds between consecutive cards; `candidate` supplies the reading order. */
const ENTER_STAGGER = 0.022;
const EXIT_STAGGER = 0.018;

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_IN: [number, number, number, number] = [0.42, 0, 1, 1];

const ENTER_CARD = { duration: 0.28, ease: EASE_OUT };
const EXIT_CARD = { duration: 0.22, ease: EASE_IN };

const DIRECTIONAL_PANEL: Variants = {
    initial: (direction: number) => ({
        x: direction * PANEL_TRAVEL,
        opacity: 1,
    }),
    animate: {
        x: 0,
        opacity: 1,
        transition: {
            x: { duration: 0.4, ease: EASE_OUT, delay: ENTER_DELAY },
            // Only ever has anything to do when a panel is re-selected while it
            // is still exiting, where it undoes the fade below.
            opacity: { duration: 0.15 },
        },
    },
    exit: (direction: number) => ({
        x: direction * -PANEL_TRAVEL,
        opacity: 0,
        // The panel is on its way out and is briefly stacked over the incoming
        // one, so it must not swallow clicks meant for the new tab.
        pointerEvents: "none",
        transition: {
            x: { duration: 0.34, ease: EASE_IN },
            // The cards carry the exit; this late, quick fade only guarantees
            // that anything not wrapped in a `SlideTarget` has gone too.
            opacity: { duration: 0.12, delay: 0.24 },
        },
    }),
};

/** A plain cross-fade for readers who have asked for less movement. */
const REDUCED_PANEL: Variants = {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: 0.16 } },
    exit: { opacity: 0, transition: { duration: 0.12 } },
};

/**
 * Cards sit still under reduced motion: the panel cross-fade above already
 * covers the change, and staggering ten blurred cards is exactly the kind of
 * movement the preference is asking us to drop.
 */
const REDUCED_CARD: Variants = {};

export const panelVariants = (reduceMotion: boolean): Variants =>
    reduceMotion ? REDUCED_PANEL : DIRECTIONAL_PANEL;

export const cardVariants = (
    candidate: number,
    reduceMotion: boolean,
): Variants =>
    reduceMotion
        ? REDUCED_CARD
        : {
              initial: {
                  opacity: 0,
                  y: -CARD_TRAVEL,
                  filter: `blur(${CARD_BLUR}px)`,
              },
              animate: {
                  opacity: 1,
                  y: 0,
                  filter: "blur(0px)",
                  transition: {
                      ...ENTER_CARD,
                      delay: ENTER_DELAY + candidate * ENTER_STAGGER,
                  },
                  transitionEnd: { filter: "none" },
              },
              exit: {
                  opacity: 0,
                  y: CARD_TRAVEL,
                  filter: `blur(${CARD_BLUR}px)`,
                  transition: {
                      ...EXIT_CARD,
                      delay: candidate * EXIT_STAGGER,
                  },
              },
          };
