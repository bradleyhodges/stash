"use client";

import dayjs from "@repo/dayjs";
import {
    createContext,
    type ReactNode,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { TIME_ZONE_COOKIE } from "../../lib/time/cookie";
import {
    CANONICAL_ZONE,
    DEFAULT_LOCALE,
    isValidTimeZone,
    resolveViewerZone,
} from "../../lib/time/zone";

const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export type TimeZoneContextValue = {
    /** Zone the reader's device reports. */
    viewerZone: string;
    /** Zone the reader has chosen on their account, when they have chosen one. */
    accountZone: string | null;
    /** Zone that timestamps arriving without an offset are assumed to be recorded in. */
    canonicalZone: string;
    locale: string;
    /** Whether `viewerZone` has been confirmed against the device yet. */
    resolved: boolean;
};

/**
 * Timestamps render correctly with no provider mounted. Falling back to the
 * canonical zone matches what the server assumes, which is what keeps the two in
 * step through hydration.
 */
const FALLBACK: TimeZoneContextValue = {
    viewerZone: CANONICAL_ZONE,
    accountZone: null,
    canonicalZone: CANONICAL_ZONE,
    locale: DEFAULT_LOCALE,
    resolved: false,
};

export const getTimeZoneOffset = (timeZone: string) => {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "longOffset",
    });

    const offsetPart = formatter
        .formatToParts(new Date())
        .find((part) => part.type === "timeZoneName");

    if (!offsetPart) return "Z";

    const offset = offsetPart.value.replace("GMT", "");
    return offset || "Z";
};

const TimeZoneContext = createContext<TimeZoneContextValue>(FALLBACK);

export const useTimeZone = () => useContext(TimeZoneContext);

const persistZone = (zone: string) => {
    if (typeof window === "undefined") {
        return;
    }

    const secure = window.location.protocol === "https:";
    const cookieStore = (
        window as Window & {
            cookieStore?: {
                set: (options: {
                    name: string;
                    value: string;
                    path: string;
                    maxAge: number;
                    sameSite: "lax";
                    secure?: boolean;
                }) => Promise<void> | void;
            };
        }
    ).cookieStore;

    if (!cookieStore) {
        return;
    }

    void cookieStore.set({
        name: TIME_ZONE_COOKIE,
        value: encodeURIComponent(zone),
        path: "/",
        maxAge: COOKIE_MAX_AGE_SECONDS,
        sameSite: "lax",
        secure,
    });
};

export type TimeZoneProviderProps = {
    children: ReactNode;
    /** Zone hint read from the cookie on the server. */
    initialZone?: string | null;
    accountZone?: string | null;
    canonicalZone?: string;
    locale?: string;
};

/**
 * Resolves the zone every timestamp on the page renders in.
 *
 * The server cannot know the reader's zone, so the first render of a new session
 * falls back to the canonical zone and the device is asked once the page is live.
 * That answer is kept in a cookie, so every later render — including server
 * renders — starts from the right zone and nothing visibly shifts.
 *
 * The first client render deliberately reuses whatever the server used, so the
 * correction lands after hydration rather than during it.
 */
export const TimeZoneProvider = ({
    children,
    initialZone,
    accountZone = null,
    canonicalZone = CANONICAL_ZONE,
    locale = DEFAULT_LOCALE,
}: TimeZoneProviderProps) => {
    const hint = isValidTimeZone(initialZone) ? initialZone : null;

    const [viewerZone, setViewerZone] = useState(hint ?? canonicalZone);
    const [resolved, setResolved] = useState(false);

    useEffect(() => {
        const actual = resolveViewerZone();

        setViewerZone(actual);
        setResolved(true);

        if (actual !== hint) {
            persistZone(actual);
        }
    }, [hint]);

    const value = useMemo<TimeZoneContextValue>(
        () => ({
            viewerZone,
            accountZone,
            canonicalZone,
            locale,
            resolved,
        }),
        [viewerZone, accountZone, canonicalZone, locale, resolved],
    );

    return (
        <TimeZoneContext.Provider value={value}>
            {children}
        </TimeZoneContext.Provider>
    );
};
