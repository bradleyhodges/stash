"use client";

import {
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useLayoutEffect,
    useMemo,
    useRef,
} from "react";

const PdfDocumentOwnershipContext = createContext<() => boolean>(() => false);

/** Keeps confirmed operations alive after their dialog or panel closes, until the editor replaces their source. */
export const PdfDocumentOwnershipProvider = ({
    sourceKey,
    children,
}: {
    sourceKey: string | undefined;
    children: ReactNode;
}) => {
    const owner = useMemo(() => ({ sourceKey }), [sourceKey]);
    const current = useRef<typeof owner | null>(null);

    // Invalidate before a pending engine reply can publish into a newly committed or unmounted editor.
    useLayoutEffect(() => {
        current.current = owner;
        return () => {
            current.current = null;
        };
    }, [owner]);

    const isCurrent = useCallback(
        () => owner.sourceKey !== undefined && current.current === owner,
        [owner],
    );
    return (
        <PdfDocumentOwnershipContext.Provider value={isCurrent}>
            {children}
        </PdfDocumentOwnershipContext.Provider>
    );
};

/** Captures the current source's lifetime when creating a page operation or confirmation. */
export const usePdfDocumentOwnership = (): (() => boolean) =>
    useContext(PdfDocumentOwnershipContext);
