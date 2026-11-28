"use client";

import { DocumentScrollArea } from "@repo/design-system/components/extend/document-scroll-area";
import { PdfBlockResizableShell } from "@repo/design-system/components/extend/pdf-block-resizable-shell";
import { PDFViewer } from "@repo/design-system/components/extend/pdf-viewer";
import { Button } from "@repo/design-system/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import { ScrollArea as InlineScrollArea } from "@repo/design-system/components/ui/scroll-area";
import { cn } from "@repo/design-system/lib/utils";
import { IconDownload, IconFilePencil, IconPencil } from "@tabler/icons-react";
import Image from "next/image";
import * as React from "react";
import type SignaturePad from "signature_pad";

interface BoundingBox {
    x: number;
    y: number;
    width: number;
    height: number;
}
interface SignatureField {
    id: string;
    label: string;
    page: number;
    bbox: BoundingBox;
    imageDataUrl?: string;
}
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const DEFAULT_ZOOM = 1;
const SIGNATURE_PAD_PADDING = 8;
const SIGNATURE_PAD_BACKGROUND_COLOR = "#ffffff";
const SIGNATURE_PAD_PEN_COLOR = "#000000";
const DEFAULT_SIGNATURE_ASPECT_RATIO = 3;
const INITIAL_FIELD: SignatureField = {
    id: "signature-1",
    label: "Signature",
    page: 1,
    bbox: { x: 300, y: 504, width: 250, height: 58 },
};
function bboxToStyle(bbox: BoundingBox): React.CSSProperties {
    return {
        left: `${(bbox.x / PAGE_WIDTH) * 100}%`,
        top: `${(bbox.y / PAGE_HEIGHT) * 100}%`,
        width: `${(bbox.width / PAGE_WIDTH) * 100}%`,
        height: `${(bbox.height / PAGE_HEIGHT) * 100}%`,
    };
}
function getSignatureAspectRatio(bbox?: BoundingBox): number {
    if (!bbox || bbox.width <= 0 || bbox.height <= 0) {
        return DEFAULT_SIGNATURE_ASPECT_RATIO;
    }

    return bbox.width / bbox.height;
}
function getSignatureGuideSize({
    containerWidth,
    containerHeight,
    aspectRatio,
}: {
    containerWidth: number;
    containerHeight: number;
    aspectRatio: number;
}): {
    width: number;
    height: number;
} {
    const maxWidth = Math.max(containerWidth - SIGNATURE_PAD_PADDING * 2, 1);
    const maxHeight = Math.max(containerHeight - SIGNATURE_PAD_PADDING * 2, 1);
    if (maxWidth / maxHeight > aspectRatio) {
        const height = maxHeight;

        return {
            width: height * aspectRatio,
            height,
        };
    }
    const width = maxWidth;

    return {
        width,
        height: width / aspectRatio,
    };
}
function getSignatureDataUrl(canvas: HTMLCanvasElement): string {
    return canvas.toDataURL("image/png");
}

/**
 * Matches the backing bitmap to the guide and scales any existing strokes into it.
 * CSS controls the visible dimensions so resizing the bitmap cannot pin the layout.
 */
const resizeSignatureCanvas = (
    canvas: HTMLCanvasElement,
    preserveInk: boolean,
): void => {
    const width = canvas.offsetWidth;
    const height = canvas.offsetHeight;
    if (width < 1 || height < 1) return;

    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const bitmapWidth = Math.floor(width * ratio);
    const bitmapHeight = Math.floor(height * ratio);
    const context = canvas.getContext("2d");
    if (!context) return;

    if (canvas.width !== bitmapWidth || canvas.height !== bitmapHeight) {
        // Changing either bitmap dimension clears the canvas, including unconfirmed ink.
        const copy = preserveInk ? document.createElement("canvas") : null;
        if (copy) {
            copy.width = canvas.width;
            copy.height = canvas.height;
            copy.getContext("2d")?.drawImage(canvas, 0, 0);
        }

        canvas.width = bitmapWidth;
        canvas.height = bitmapHeight;
        if (copy) context.drawImage(copy, 0, 0, bitmapWidth, bitmapHeight);
    }

    // SignaturePad expresses its pointer coordinates in CSS pixels.
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
};

function SignatureDialog({
    open,
    fieldBbox,
    initialValue,
    onOpenChange,
    onConfirm,
}: {
    open: boolean;
    fieldBbox: BoundingBox;
    initialValue?: string;
    onOpenChange: (open: boolean) => void;
    onConfirm: (value: string) => void;
}) {
    const [canvasContainer, setCanvasContainer] =
        React.useState<HTMLDivElement | null>(null);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    const signaturePadRef = React.useRef<SignaturePad | null>(null);
    const [isReady, setIsReady] = React.useState(false);
    const [hasSignature, setHasSignature] = React.useState(false);
    const [padError, setPadError] = React.useState(false);
    const [guideSize, setGuideSize] = React.useState<{
        width: number;
        height: number;
    } | null>(null);
    const signatureAspectRatio = React.useMemo(
        () => getSignatureAspectRatio(fieldBbox),
        [fieldBbox],
    );
    const [previousOpen, setPreviousOpen] = React.useState(open);
    if (previousOpen !== open) {
        setPreviousOpen(open);
        if (!open) {
            setGuideSize(null);
            setIsReady(false);
            setHasSignature(false);
            setPadError(false);
        }
    }
    const canInitialize = Boolean(
        open && guideSize && guideSize.width > 1 && guideSize.height > 1,
    );
    if (!canInitialize && isReady) setIsReady(false);
    React.useEffect(() => {
        if (!open || !canvasContainer) return;

        const updateGuideSize = () => {
            const { clientWidth, clientHeight } = canvasContainer;
            if (clientWidth <= 0 || clientHeight <= 0) return;

            const nextSize = getSignatureGuideSize({
                containerWidth: clientWidth,
                containerHeight: clientHeight,
                aspectRatio: signatureAspectRatio,
            });
            setGuideSize((previousSize) => {
                if (
                    previousSize &&
                    Math.abs(previousSize.width - nextSize.width) < 0.5 &&
                    Math.abs(previousSize.height - nextSize.height) < 0.5
                ) {
                    return previousSize;
                }

                return nextSize;
            });
        };

        // The portal may mount after the dialog opens or initially have zero size.
        const observer = new ResizeObserver(updateGuideSize);
        observer.observe(canvasContainer);
        updateGuideSize();

        return () => observer.disconnect();
    }, [canvasContainer, open, signatureAspectRatio]);

    React.useLayoutEffect(() => {
        const canvas = canvasRef.current;
        if (guideSize && canvas)
            resizeSignatureCanvas(canvas, signaturePadRef.current !== null);
    }, [guideSize]);

    // Teardown cancels asynchronous setup and removes the stroke listener from the same pad.
    // react-doctor-disable-next-line effect-needs-cleanup
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canInitialize || !canvas) return;

        let cancelled = false;
        let pad: SignaturePad | null = null;
        const handleEndStroke = () => setHasSignature(true);

        /** Decode saved ink before touching the active canvas so a closed dialog cannot repaint it. */
        const initialize = async (): Promise<void> => {
            const { default: SignaturePadConstructor } = await import(
                "signature_pad"
            );
            if (cancelled) return;

            const savedInk = initialValue ? new window.Image() : null;
            if (savedInk && initialValue) {
                savedInk.src = initialValue;
                await savedInk.decode();
                if (cancelled) return;
            }

            pad = new SignaturePadConstructor(canvas, {
                minWidth: 1,
                maxWidth: 2,
                penColor: SIGNATURE_PAD_PEN_COLOR,
            });
            if (savedInk)
                canvas
                    .getContext("2d")
                    ?.drawImage(
                        savedInk,
                        0,
                        0,
                        canvas.offsetWidth,
                        canvas.offsetHeight,
                    );

            signaturePadRef.current = pad;
            pad.addEventListener("endStroke", handleEndStroke);
            setHasSignature(Boolean(savedInk));
            setIsReady(true);
        };
        void initialize().catch(() => {
            if (!cancelled) setPadError(true);
        });

        return () => {
            cancelled = true;
            pad?.removeEventListener("endStroke", handleEndStroke);
            pad?.off();
            signaturePadRef.current = null;
            setIsReady(false);
        };
    }, [canInitialize, initialValue]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>Add signature</DialogTitle>
                    <DialogDescription>
                        Draw a signature to place it into the selected PDF
                        field.
                    </DialogDescription>
                </DialogHeader>
                <InlineDialogPanel>
                    <div className="rounded-xl border bg-white p-3 text-slate-950 shadow-xs dark:bg-white dark:text-slate-950">
                        <div
                            ref={setCanvasContainer}
                            className="flex h-56 w-full items-center justify-center overflow-hidden rounded-lg bg-white p-2 dark:bg-white"
                        >
                            <div
                                className={cn(
                                    "relative overflow-hidden rounded-[3px] border border-dashed border-blue-500/70 bg-white",
                                    isReady
                                        ? "cursor-crosshair"
                                        : "cursor-wait",
                                )}
                                style={{
                                    width: guideSize
                                        ? `${guideSize.width}px`
                                        : undefined,
                                    height: guideSize
                                        ? `${guideSize.height}px`
                                        : undefined,
                                    opacity: guideSize ? 1 : 0,
                                    backgroundColor:
                                        SIGNATURE_PAD_BACKGROUND_COLOR,
                                }}
                            >
                                <canvas
                                    ref={canvasRef}
                                    className={cn(
                                        "absolute inset-0 size-full touch-none",
                                        !isReady && "pointer-events-none",
                                    )}
                                    style={{
                                        backgroundColor:
                                            SIGNATURE_PAD_BACKGROUND_COLOR,
                                        touchAction: "none",
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </InlineDialogPanel>
                {padError && (
                    <p role="alert">
                        The signature could not be loaded. Close this dialog and
                        try again.
                    </p>
                )}
                <DialogFooter className="sm:justify-between">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={!isReady}
                        onClick={() => {
                            signaturePadRef.current?.clear();
                            setHasSignature(false);
                        }}
                    >
                        Clear
                    </Button>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={!isReady || !hasSignature}
                            onClick={() => {
                                const canvas = canvasRef.current;
                                if (!canvas) return;
                                onConfirm(getSignatureDataUrl(canvas));
                                onOpenChange(false);
                            }}
                        >
                            Confirm
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
function SignatureFieldOverlay({
    field,
    onOpen,
}: {
    field: SignatureField;
    onOpen: () => void;
}) {
    return (
        <button
            type="button"
            className={cn(
                "absolute z-20 overflow-hidden rounded-[3px] border border-blue-500/70 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                field.imageDataUrl
                    ? "bg-transparent shadow-none hover:bg-blue-500/5"
                    : "bg-blue-500/10 hover:bg-blue-500/15",
            )}
            style={bboxToStyle(field.bbox)}
            onClick={onOpen}
        >
            {field.imageDataUrl ? (
                <Image
                    src={field.imageDataUrl}
                    alt=""
                    className="size-full object-fill"
                    draggable={false}
                />
            ) : (
                <span className="flex size-full items-center justify-center gap-1.5 px-2 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                    <IconPencil className="size-3.5" />
                    Signature
                </span>
            )}
        </button>
    );
}
async function downloadSignedPdf({
    file,
    field,
}: {
    file: string;
    field: SignatureField;
}) {
    const [{ PDFDocument }, existingPdfBytes] = await Promise.all([
        import("pdf-lib"),
        fetch(file).then((response) => {
            if (!response.ok)
                throw new Error(`Unable to load PDF (${response.status}).`);

            return response.arrayBuffer();
        }),
    ]);
    const pdfDocument = await PDFDocument.load(existingPdfBytes);
    const page = pdfDocument.getPage(field.page - 1);
    if (field.imageDataUrl) {
        const signatureImage = await pdfDocument.embedPng(field.imageDataUrl);
        const { width: pageWidth, height: pageHeight } = page.getSize();
        const scaleX = pageWidth / PAGE_WIDTH;
        const scaleY = pageHeight / PAGE_HEIGHT;
        const fieldWidth = field.bbox.width * scaleX;
        const fieldHeight = field.bbox.height * scaleY;
        const fieldX = field.bbox.x * scaleX;
        const fieldY = pageHeight - (field.bbox.y + field.bbox.height) * scaleY;
        page.drawImage(signatureImage, {
            x: fieldX,
            y: fieldY,
            width: fieldWidth,
            height: fieldHeight,
        });
    }
    const bytes = await pdfDocument.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "signed-document.pdf";
    anchor.click();
    URL.revokeObjectURL(url);
}
function SignatureFieldsPanel({
    field,
    className,
    canExport,
    isDownloading,
    onSign,
    onClear,
    onDownload,
}: {
    field: SignatureField;
    className?: string;
    canExport: boolean;
    isDownloading: boolean;
    onSign: () => void;
    onClear: () => void;
    onDownload: () => void;
}) {
    return (
        <aside className={cn("flex min-h-0 flex-col bg-background", className)}>
            <DocumentScrollArea className="min-h-0 flex-1" scrollFade>
                <div className="space-y-4 p-4">
                    <div className="space-y-1">
                        <h3 className="text-sm font-medium">
                            Signature fields
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            Review fields, collect signatures, and export a
                            signed PDF.
                        </p>
                    </div>
                    <div className="rounded-lg border bg-background p-3">
                        <div className="flex items-start gap-3">
                            <div className="grid size-9 shrink-0 place-items-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-300">
                                <IconFilePencil className="size-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="text-sm font-medium">
                                        {field.label}
                                    </div>
                                    <div
                                        className={cn(
                                            "rounded-full px-2 py-0.5 text-xs",
                                            field.imageDataUrl
                                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                                                : "bg-muted text-muted-foreground",
                                        )}
                                    >
                                        {field.imageDataUrl
                                            ? "Signed"
                                            : "Unsigned"}
                                    </div>
                                </div>
                                <div className="mt-2 text-xs text-muted-foreground">
                                    {Math.round(field.bbox.width)} x{" "}
                                    {Math.round(field.bbox.height)} on page{" "}
                                    {field.page}
                                </div>
                                <div className="mt-3 flex gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={
                                            field.imageDataUrl
                                                ? "outline"
                                                : "default"
                                        }
                                        className="flex-1"
                                        onClick={onSign}
                                    >
                                        <IconPencil className="size-4" />
                                        {field.imageDataUrl ? "Edit" : "Sign"}
                                    </Button>
                                    {field.imageDataUrl ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={onClear}
                                        >
                                            Clear
                                        </Button>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </div>
                    <Button
                        type="button"
                        className="w-full"
                        disabled={!canExport || isDownloading}
                        onClick={onDownload}
                    >
                        <IconDownload className="size-4" />
                        {isDownloading ? "Exporting..." : "Export signed PDF"}
                    </Button>
                </div>
            </DocumentScrollArea>
        </aside>
    );
}
export function ESignatureBlock({ file }: { file?: string }) {
    const [field, setField] = React.useState<SignatureField>(INITIAL_FIELD);
    const [dialogOpen, setDialogOpen] = React.useState(false);
    const [isDownloading, setIsDownloading] = React.useState(false);
    const handleDownload = React.useCallback(async () => {
        if (!file || !field.imageDataUrl) return;
        setIsDownloading(true);
        try {
            await downloadSignedPdf({ file, field });
        } finally {
            setIsDownloading(false);
        }
    }, [field, file]);

    return (
        <>
            <PdfBlockResizableShell
                autoSaveId="pdf-block-e-signature"
                left={
                    <PDFViewer
                        src={file}
                        defaultZoom={DEFAULT_ZOOM}
                        toolbarActions={
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={
                                    !file ||
                                    !field.imageDataUrl ||
                                    isDownloading
                                }
                                onClick={handleDownload}
                            >
                                <IconDownload className="size-4" />
                                Download
                            </Button>
                        }
                        renderPageOverlay={({ pageNumber }) =>
                            pageNumber === field.page ? (
                                <SignatureFieldOverlay
                                    field={field}
                                    onOpen={() => setDialogOpen(true)}
                                />
                            ) : null
                        }
                    />
                }
                right={
                    <SignatureFieldsPanel
                        field={field}
                        canExport={Boolean(file && field.imageDataUrl)}
                        isDownloading={isDownloading}
                        onSign={() => setDialogOpen(true)}
                        onClear={() =>
                            setField((previousField) => ({
                                ...previousField,
                                imageDataUrl: undefined,
                            }))
                        }
                        onDownload={handleDownload}
                    />
                }
            />
            <SignatureDialog
                open={dialogOpen}
                fieldBbox={field.bbox}
                initialValue={field.imageDataUrl}
                onOpenChange={setDialogOpen}
                onConfirm={(imageDataUrl) => {
                    setField((previousField) => ({
                        ...previousField,
                        imageDataUrl,
                    }));
                }}
            />
        </>
    );
}
function InlineDialogPanel({
    className,
    children,
    ...props
}: React.ComponentProps<"div">) {
    return (
        <InlineScrollArea className="min-h-0">
            <div
                data-slot="dialog-panel"
                className={cn("min-h-0", className)}
                {...props}
            >
                {children}
            </div>
        </InlineScrollArea>
    );
}
