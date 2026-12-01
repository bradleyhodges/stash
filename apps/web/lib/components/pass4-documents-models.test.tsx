import {
    createInitialSplits,
    moveDocumentSplitPage,
    removeDocumentSplit,
} from "@repo/design-system/components/extend/document-splits-model";
import {
    deserializeAnnotationItems,
    serializeAnnotationItems,
} from "@repo/design-system/components/extend/pdf-editor-annotations";
import { savePdfEditorDocumentCopy } from "@repo/design-system/components/extend/pdf-editor-document-session";
import { serializeSchema } from "@repo/design-system/components/extend/schema-builder-model";
import {
    getPdfPageCount,
    renderPdfThumbnailUrl,
} from "@repo/design-system/lib/pdf-thumbnail-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const engine = vi.hoisted(() => ({
    closes: vi.fn(),
    opens: vi.fn(),
    renders: vi.fn(),
}));
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/engines/dist/lib/pdfium/web/worker-engine.js",
    () => ({
        createPdfiumEngine: async () => ({
            openDocumentUrl: ({ id, url }: { id: string; url: string }) => ({
                toPromise: async () => {
                    await engine.opens(url);

                    return {
                        id,
                        pageCount: 1,
                        pages: [
                            { size: { width: 600, height: 800 }, index: 0 },
                        ],
                    };
                },
            }),
            renderThumbnail: () => ({
                toPromise: async () => {
                    await engine.renders();

                    return new Blob(["pixel"], { type: "image/png" });
                },
            }),
            closeDocument: ({ id }: { id: string }) => ({
                toPromise: async () => engine.closes(id),
            }),
        }),
    }),
);
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

it("saves a PDF only when pending annotations have committed", async () => {
    const bytes = new ArrayBuffer(4);
    const exporter = {
        saveAsCopy: vi.fn(() => ({ toPromise: async () => bytes })),
    };
    let hasPendingChanges = true;
    const commit = vi.fn<() => Promise<boolean>>();
    const annotations = {
        getState: () => ({ hasPendingChanges }),
        commit: () => ({ toPromise: commit }),
    };
    const failure = new Error("Annotations could not be committed");
    commit.mockRejectedValueOnce(failure);
    await expect(savePdfEditorDocumentCopy(exporter, annotations)).rejects.toBe(
        failure,
    );
    commit.mockResolvedValueOnce(true);
    await expect(
        savePdfEditorDocumentCopy(exporter, annotations),
    ).rejects.toThrow("Pending annotations could not be saved");
    expect(exporter.saveAsCopy).not.toHaveBeenCalled();

    commit.mockImplementationOnce(async () => {
        hasPendingChanges = false;

        return true;
    });
    await expect(
        savePdfEditorDocumentCopy(exporter, annotations),
    ).resolves.toBe(bytes);
    expect(exporter.saveAsCopy).toHaveBeenCalledOnce();
});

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
    expect(engine.closes).toHaveBeenCalledOnce();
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
    expect(engine.closes).toHaveBeenCalledTimes(131);
});
it("retries failed previews and releases each successfully opened native document", async () => {
    const url = "blob:retry-preview";
    const preview = { url, pageIndex: 0, width: 100, dpr: 1 };
    engine.opens.mockRejectedValueOnce(new Error("Unable to open"));
    engine.renders.mockRejectedValueOnce(new Error("Unable to render"));

    await expect(renderPdfThumbnailUrl(preview)).rejects.toThrow(
        "Unable to open",
    );
    expect(engine.closes).not.toHaveBeenCalled();
    await expect(renderPdfThumbnailUrl(preview)).rejects.toThrow(
        "Unable to render",
    );
    expect(engine.closes).toHaveBeenCalledOnce();
    await expect(renderPdfThumbnailUrl(preview)).resolves.toContain(
        "data:image/png",
    );
    await expect(getPdfPageCount(url)).resolves.toBe(1);
    expect(engine.closes).toHaveBeenCalledTimes(3);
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
it("validates annotation collection, schema version, depth and target page before import", () => {
    const annotation = { id: "annotation", pageIndex: 0, type: 1 };
    expect(deserializeAnnotationItems([{ annotation }], 1)).toHaveLength(1);
    const nested = Array.from({ length: 20 }).reduce<unknown>(
        (value) => ({ child: value }),
        "leaf",
    );

    for (const payload of [
        { version: 2, annotations: [{ annotation }] },
        [{ annotation: { ...annotation, pageIndex: 1 } }],
        [{ annotation: { ...annotation, type: "text" } }],
        [{ annotation: { ...annotation, custom: nested } }],
        [{ annotation, ctx: { data: 123 } }],
        Array.from({ length: 5_001 }, () => ({ annotation })),
    ])
        expect(() => deserializeAnnotationItems(payload, 1)).toThrow(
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

it("keeps pages in document order after removing any split", () => {
    const splits = createInitialSplits(11);
    const pages = splits.flatMap((split) => split.pages);
    for (const split of splits) {
        const remaining = removeDocumentSplit(splits, split.id);
        expect(remaining).toHaveLength(splits.length - 1);
        expect(remaining.flatMap((group) => group.pages)).toEqual(pages);
    }
});

it("uses the final hovered page when dropping into a different split", () => {
    const splits = createInitialSplits(9);
    const hovered = moveDocumentSplitPage(splits, "page-2", "page-4", false);
    expect(hovered[1].pages).toEqual(["page-2", "page-4", "page-5", "page-6"]);
    expect(moveDocumentSplitPage(hovered, "page-2", "page-6", false)).toBe(
        hovered,
    );

    const dropped = moveDocumentSplitPage(
        hovered,
        "page-2",
        "page-6",
        true,
        splits,
    );
    expect(dropped[0].pages).toEqual(["page-1", "page-3"]);
    expect(dropped[1].pages).toEqual(["page-4", "page-5", "page-2", "page-6"]);
    expect(dropped).toEqual(
        moveDocumentSplitPage(splits, "page-2", "page-6", true),
    );
    expect(dropped.flatMap((split) => split.pages).sort()).toEqual(
        splits.flatMap((split) => split.pages).sort(),
    );
});

it("rejects duplicate normalized property names inside a nested object", () => {
    expect(() =>
        serializeSchema({
            properties: [
                {
                    id: "outer",
                    key: "outer",
                    type: "object",
                    description: "",
                    properties: [
                        {
                            id: "first",
                            key: "account",
                            type: "string",
                            description: "",
                        },
                        {
                            id: "second",
                            key: " account ",
                            type: "number",
                            description: "",
                        },
                    ],
                },
            ],
        }),
    ).toThrow("Duplicates: account");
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
