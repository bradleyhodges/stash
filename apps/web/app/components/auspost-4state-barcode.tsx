import {
    Rect as PdfRect,
    Svg as PdfSvg,
    Text as PdfText,
    View as PdfView,
} from "@react-pdf/renderer";
import { captureSentryMessage } from "@repo/observability/error";
import type React from "react";
import type {
    AuspostBarcodeResponse,
    BarcodeFormat,
} from "@/app/api/mail-barcode/route";

export interface Auspost4StateBarcodeProps {
    /**
     * Either pass the whole API response...
     */
    data?: AuspostBarcodeResponse;
    /**
     * ...or pass the barStates/hadtString directly.
     */
    barStates?: string;
    hadtString?: string;
    /**
     * Optional known format; if omitted we infer from length (37/52/67).
     */
    formatHint?: BarcodeFormat;
    /**
     * Target printed length (bars only, excluding quiet zone), in mm.
     * If omitted, a sensible default mid-range for 37/52/67 barcodes is used.
     */
    barcodeLengthMm?: number;
    /**
     * Whether to include the AusPost quiet zone (2mm top/bottom, 6mm left/right)
     * inside the SVG canvas.
     */
    includeQuietZone?: boolean;
    /**
     * Optionally print the HADT string below the barcode for verification.
     */
    showHadtText?: boolean;
    /**
     * Extra className for the outer <svg> wrapper.
     */
    className?: string;
    /**
     * When set to "pdf", render using @react-pdf/renderer primitives
     * instead of DOM/SVG so it can be embedded in react-pdf documents.
     */
    renderMode?: "html" | "pdf";
}

const captureBarcodeRenderMessage = (
    message: string,
    operation: string,
    extra: Record<string, unknown> = {},
) =>
    captureSentryMessage(message, {
        level: "warning",
        tags: {
            feature: "portal.mail_barcode",
            operation,
        },
        extra,
    });

const mmToPt = (mm: number) => (mm * 72) / 25.4;

/**
 * Render a 4-state AusPost barcode as an SVG in millimetres,
 * respecting bar widths/gaps, heights and quiet zones.
 */
export const Auspost4StateBarcode: React.FC<Auspost4StateBarcodeProps> = ({
    data,
    barStates: barStatesProp,
    hadtString: hadtProp,
    formatHint,
    barcodeLengthMm,
    includeQuietZone = true,
    showHadtText = false,
    className,
    renderMode = "html",
}) => {
    const barStates = (barStatesProp ?? data?.barStates ?? "").trim();

    if (!barStates || !/^[0-3]+$/.test(barStates)) {
        captureBarcodeRenderMessage(
            "AusPost barcode render received invalid or missing bar states",
            "validate_bar_states",
            {
                barStateLength: barStates.length,
                formatHint: formatHint ?? data?.format ?? null,
                hasData: Boolean(data),
                hasHadtString: Boolean(hadtProp ?? data?.hadtString),
                renderMode,
            },
        );
        return null;
    }

    const numBars = barStates.length;

    // Infer format if not provided.
    const format: BarcodeFormat | undefined =
        formatHint ??
        data?.format ??
        (numBars === 37
            ? "STANDARD"
            : numBars === 52
              ? "CUSTOMER_2"
              : numBars === 67
                ? "CUSTOMER_3"
                : undefined);

    if (!format) {
        captureBarcodeRenderMessage(
            "AusPost barcode render received an unrecognised bar count",
            "infer_format",
            {
                barCount: numBars,
                formatHint: formatHint ?? null,
                renderMode,
            },
        );
    }

    // ---- Length & horizontal geometry ---------------------------------------
    //
    // AusPost allowed total barcode lengths (bars only, not quiet zone): :contentReference[oaicite:4]{index=4}
    // 37 bars: 37.0–42.2 mm
    // 52 bars: 52.2–59.5 mm
    // 67 bars: 67.5–76.8 mm
    //
    // We'll choose a mid-point default length for each.
    const defaultLengthMm =
        barcodeLengthMm ??
        (numBars === 37
            ? 39.6
            : numBars === 52
              ? 55.85
              : numBars === 67
                ? 72.15
                : numBars * 1.0); // simple fallback

    // Bar width and gap ranges: :contentReference[oaicite:5]{index=5}
    const BAR_WIDTH_MM = 0.5; // nominal, within [0.4, 0.6]
    const MIN_GAP_MM = 0.4;
    const MAX_GAP_MM = 0.7;

    // Calculate gap so that the bars span `defaultLengthMm`.
    let gapMm = (defaultLengthMm - BAR_WIDTH_MM * numBars) / (numBars - 1);

    // Clamp gap to allowed range; if out-of-range, we prioritise staying
    // inside the gap spec and accept a slightly different overall length.
    if (gapMm < MIN_GAP_MM) gapMm = MIN_GAP_MM;
    if (gapMm > MAX_GAP_MM) gapMm = MAX_GAP_MM;

    const barcodeLengthActualMm =
        BAR_WIDTH_MM * numBars + gapMm * (numBars - 1);

    // Quiet zones: 2mm top/bottom, 6mm left/right. :contentReference[oaicite:6]{index=6}
    const quietTopMm = includeQuietZone ? 2 : 0;
    const quietBottomMm = includeQuietZone ? 2 : 0;
    const quietLeftMm = includeQuietZone ? 6 : 0;
    const quietRightMm = includeQuietZone ? 6 : 0;

    // ---- Vertical geometry (centreline + 4-state heights) -------------------
    //
    // From specs, distances from the barcode centreline to bar tips:
    //  - short side: 0.5–0.8 mm (T both sides; the short side of A/D) :contentReference[oaicite:7]{index=7}
    //  - long side:  2.1–2.9 mm (H both sides; the long side of A/D)
    //
    // Pick mid-points:
    const SHORT_HALF_MM = 0.7; // ~ (0.5 + 0.8)/2
    const LONG_HALF_MM = 2.5; // ~ (2.1 + 2.9)/2

    // This yields overall bar heights within the required ranges: :contentReference[oaicite:8]{index=8}
    //  - T: 2 * short  = 1.4 mm  (1.0–1.6)
    //  - A/D: short+long = 3.2 mm (2.6–3.7)
    //  - H: 2 * long = 5.0 mm     (4.2–5.8)
    //
    // We make the drawing area tall enough for the tallest bar (H),
    // then centre all bars around the same centreline.
    const fullBarHeightMm = 2 * LONG_HALF_MM; // 5.0mm
    const drawingHeightMm = fullBarHeightMm;
    const centrelineY = quietTopMm + fullBarHeightMm / 2;

    const svgHeightMm = quietTopMm + drawingHeightMm + quietBottomMm;
    const svgWidthMm = quietLeftMm + barcodeLengthActualMm + quietRightMm;

    const hadtString =
        hadtProp ?? data?.hadtString ?? barStatesToHadt(barStates);

    // React-PDF path: render with @react-pdf/renderer primitives
    if (renderMode === "pdf") {
        const pdfWidth = mmToPt(svgWidthMm);
        const pdfHeight = mmToPt(svgHeightMm);

        return (
            <PdfView
                style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                }}
            >
                <PdfSvg
                    width={pdfWidth}
                    height={pdfHeight}
                    viewBox={`0 0 ${svgWidthMm} ${svgHeightMm}`}
                >
                    {Array.from(barStates).map((ch, index) => {
                        const state = ch.charCodeAt(0) - 48; // '0'..'3' -> 0..3
                        if (state < 0 || state > 3) return null;

                        const x = quietLeftMm + index * (BAR_WIDTH_MM + gapMm);

                        let topY: number;
                        let bottomY: number;

                        switch (state) {
                            case 0: // H
                                topY = centrelineY - LONG_HALF_MM;
                                bottomY = centrelineY + LONG_HALF_MM;
                                break;
                            case 1: // A
                                topY = centrelineY - LONG_HALF_MM;
                                bottomY = centrelineY + SHORT_HALF_MM;
                                break;
                            case 2: // D
                                topY = centrelineY - SHORT_HALF_MM;
                                bottomY = centrelineY + LONG_HALF_MM;
                                break;
                            default:
                                topY = centrelineY - SHORT_HALF_MM;
                                bottomY = centrelineY + SHORT_HALF_MM;
                                break;
                        }

                        const height = bottomY - topY;
                        const barKey = `${x.toFixed(3)}-${state}`;

                        return (
                            <PdfRect
                                key={`bar-${barKey}`}
                                x={x}
                                y={topY}
                                width={BAR_WIDTH_MM}
                                height={height}
                                fill="black"
                            />
                        );
                    })}
                </PdfSvg>

                {showHadtText && (
                    <PdfText
                        style={{
                            fontFamily: "Courier",
                            fontSize: 12,
                            textAlign: "center",
                            marginTop: 4,
                            width: pdfWidth,
                        }}
                    >
                        {hadtString}
                    </PdfText>
                )}
            </PdfView>
        );
    }

    return (
        <div
            className={className}
            style={{
                // helpful for print layouts
                display: "inline-block",
            }}
        >
            <svg
                xmlns="http://www.w3.org/2000/svg"
                width={`${svgWidthMm}mm`}
                height={`${svgHeightMm}mm`}
                viewBox={`0 0 ${svgWidthMm} ${svgHeightMm}`}
                aria-hidden={true}
            >
                {/* Background left transparent; printing will use ink for bars only. */}
                {/* Draw each bar */}
                {Array.from(barStates).map((ch, index) => {
                    const state = ch.charCodeAt(0) - 48; // '0'..'3' -> 0..3
                    if (state < 0 || state > 3) return null;

                    const x = quietLeftMm + index * (BAR_WIDTH_MM + gapMm);

                    // Determine vertical extents based on state:
                    //  0 -> H (long both sides)
                    //  1 -> A (long above, short below)
                    //  2 -> D (short above, long below)
                    //  3 -> T (short both sides) :contentReference[oaicite:9]{index=9}
                    let topY: number;
                    let bottomY: number;

                    switch (state) {
                        case 0: // H
                            topY = centrelineY - LONG_HALF_MM;
                            bottomY = centrelineY + LONG_HALF_MM;
                            break;
                        case 1: // A
                            topY = centrelineY - LONG_HALF_MM;
                            bottomY = centrelineY + SHORT_HALF_MM;
                            break;
                        case 2: // D
                            topY = centrelineY - SHORT_HALF_MM;
                            bottomY = centrelineY + LONG_HALF_MM;
                            break;
                        default:
                            topY = centrelineY - SHORT_HALF_MM;
                            bottomY = centrelineY + SHORT_HALF_MM;
                            break;
                    }

                    const height = bottomY - topY;
                    const barKey = `${x.toFixed(3)}-${state}`;

                    return (
                        <rect
                            key={`bar-${barKey}`}
                            x={x}
                            y={topY}
                            width={BAR_WIDTH_MM}
                            height={height}
                            fill="black"
                        />
                    );
                })}
            </svg>

            {showHadtText && (
                <div
                    style={{
                        fontFamily: "monospace",
                        fontSize: "12px",
                        textAlign: "center",
                        marginTop: "4px",
                        wordBreak: "break-all",
                    }}
                >
                    {hadtString}
                </div>
            )}
        </div>
    );
};

/**
 * Simple fallback HADT mapping if API didn't provide hadtString.
 * 0 -> H, 1 -> A, 2 -> D, 3 -> T
 */
function barStatesToHadt(barStates: string): string {
    const MAP = ["H", "A", "D", "T"] as const;
    let out = "";
    for (const ch of barStates) {
        const idx = ch.charCodeAt(0) - 48;
        if (idx < 0 || idx > 3) {
            throw new Error(`Invalid bar state '${ch}' in barStatesToHadt`);
        }
        out += MAP[idx];
    }
    return out;
}
