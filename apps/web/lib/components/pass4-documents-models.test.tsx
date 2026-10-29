import { createInitialSplits } from "@repo/design-system/components/extend/document-splits-model";
import {
    deserializeAnnotationItems,
    serializeAnnotationItems,
} from "@repo/design-system/components/extend/pdf-editor-annotations";
import { serializeSchema } from "@repo/design-system/components/extend/schema-builder-model";
import { renderPdfThumbnailUrl } from "@repo/design-system/lib/pdf-thumbnail-utils";
import { afterEach, expect, it, vi } from "vitest";

const engine = vi.hoisted(() => ({ renders: vi.fn(), opens: vi.fn() }));
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/engines/dist/lib/pdfium/web/worker-engine.js",
    () => ({
        createPdfiumEngine: async () => ({
            openDocumentUrl: () => ({
                toPromise: async () => {
                    engine.opens();

                    return {
                        pageCount: 1,
                        pages: [
                            { size: { width: 600, height: 800 }, index: 0 },
                        ],
                    };
                },
            }),
            renderThumbnail: () => ({
                toPromise: async () => {
                    engine.renders();

                    return new Blob(["pixel"], { type: "image/png" });
                },
            }),
        }),
    }),
);
afterEach(() => vi.restoreAllMocks());
it("returns durable thumbnail data URLs and reuses matching renders without pinning Blob URLs", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const first = await renderPdfThumbnailUrl({
        url: "blob:thumbnail-source",
        pageIndex: 0,
        width: 100,
        dpr: 1,
    });
    const repeated = await renderPdfThumbnailUrl({
        url: "blob:thumbnail-source",
        pageIndex: 0,
        width: 100,
        dpr: 1,
    });
    expect(first).toBe("data:image/png;base64,cGl4ZWw=");
    expect(repeated).toBe(first);
    expect(engine.renders).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
    for (let width = 101; width < 230; width++)
        await renderPdfThumbnailUrl({
            url: "blob:thumbnail-source",
            pageIndex: 0,
            width,
            dpr: 1,
        });
    expect(first).toBe("data:image/png;base64,cGl4ZWw=");
    await renderPdfThumbnailUrl({
        url: "blob:thumbnail-source",
        pageIndex: 0,
        width: 100,
        dpr: 1,
    });
    expect(engine.renders).toHaveBeenCalledTimes(131);
});
it("round-trips annotation binary context and keeps the export wire contract", () => {
    const original = deserializeAnnotationItems({
        annotations: [
            {
                annotation: { id: "annotation", pageIndex: 0, type: 1 },
                ctx: { data: "AAH/", mimeType: "image/png" },
            },
        ],
    });
    const exported = serializeAnnotationItems(original);
    expect(exported.format).toBe("extend-ui/pdf-editor-annotations");
    expect(exported.version).toBe(1);
    expect(exported.annotations[0].ctx).toEqual({
        data: "AAH/",
        mimeType: "image/png",
    });
    expect(
        new Uint8Array(
            deserializeAnnotationItems(exported)[0].ctx?.data ??
                new ArrayBuffer(0),
        ),
    ).toEqual(new Uint8Array([0, 1, 255]));
    expect(() => deserializeAnnotationItems({ annotations: [null] })).toThrow(
        "Unrecognized annotation export",
    );
});
it("keeps every real document page in exactly one initial split", () => {
    const splits = createInitialSplits(11);
    expect(splits.flatMap((split) => split.pages)).toEqual(
        Array.from({ length: 11 }, (_, index) => `page-${index + 1}`),
    );
    expect(new Set(splits.map((split) => split.id)).size).toBe(splits.length);
});
it("serializes nested schema and enum descriptions through the extracted domain model", () => {
    expect(
        serializeSchema({
            properties: [
                {
                    id: "items",
                    key: " entries ",
                    type: "array",
                    description: "Items",
                    items: {
                        type: "object",
                        properties: [
                            {
                                id: "status",
                                key: "status",
                                type: "enum",
                                description: "State",
                                enumValues: [
                                    {
                                        id: "open",
                                        value: "open",
                                        description: "Still open",
                                    },
                                ],
                            },
                        ],
                    },
                },
            ],
        }),
    ).toEqual({
        type: "object",
        properties: {
            entries: {
                type: "array",
                description: "Items",
                items: {
                    type: "object",
                    properties: {
                        status: {
                            type: "string",
                            description: "State",
                            enum: ["open"],
                            enumDescriptions: { open: "Still open" },
                        },
                    },
                },
            },
        },
    });
});
