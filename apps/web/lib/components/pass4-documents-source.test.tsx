import { createDocumentSource } from "@repo/design-system/components/extend/document-source";
import { reconcileChoiceRows } from "@repo/design-system/components/extend/pdf-choice-options";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());
function pendingRequest() {
    let complete!: (response: Response) => void;
    const promise = new Promise<Response>((resolve) => {
        complete = resolve;
    });

    return { promise, complete };
}
const response = (value: number) =>
    ({
        ok: true,
        arrayBuffer: async () => new Uint8Array([value]).buffer,
        headers: new Headers({ "content-type": "application/pdf" }),
    }) as Response;

it("starts no server-render request and shares one fetch across subscribers", async () => {
    const request = pendingRequest();
    const fetch = vi.fn<typeof globalThis.fetch>(() => request.promise);
    vi.stubGlobal("fetch", fetch);
    const source = createDocumentSource("/report.pdf");
    expect(source.getServerSnapshot().status).toBe("loading");
    expect(fetch).not.toHaveBeenCalled();
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = source.subscribe(first);
    const unsubscribeSecond = source.subscribe(second);
    expect(fetch).toHaveBeenCalledOnce();
    const signal = fetch.mock.calls[0]?.[1]?.signal;
    if (!signal) throw new Error("Missing request AbortSignal");
    unsubscribeFirst();
    expect(signal.aborted).toBe(false);
    request.complete(response(7));
    await vi.waitFor(() => expect(source.getSnapshot().status).toBe("ready"));
    expect(second).toHaveBeenCalledOnce();
    expect(source.getSnapshot()).toBe(source.getSnapshot());
    unsubscribeSecond();
    expect(signal.aborted).toBe(true);
});
it("aborts on final unsubscribe and rejects late bytes from the superseded request", async () => {
    const oldRequest = pendingRequest();
    const newRequest = pendingRequest();
    const fetch = vi
        .fn()
        .mockReturnValueOnce(oldRequest.promise)
        .mockReturnValueOnce(newRequest.promise);
    vi.stubGlobal("fetch", fetch);
    const source = createDocumentSource("blob:document");
    const release = source.subscribe(vi.fn());
    release();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    const releaseNext = source.subscribe(vi.fn());
    oldRequest.complete(response(1));
    await Promise.resolve();
    await Promise.resolve();
    expect(source.getSnapshot().status).toBe("loading");
    newRequest.complete(response(2));
    await vi.waitFor(() => expect(source.getSnapshot().status).toBe("ready"));
    expect(
        new Uint8Array(
            source.getSnapshot().data?.bytes ?? new ArrayBuffer(0),
        )[0],
    ).toBe(2);
    releaseNext();
});
it("publishes HTTP failures without consuming the body or leaking an unhandled rejection", async () => {
    const arrayBuffer = vi.fn();
    vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 403, arrayBuffer }),
    );
    const source = createDocumentSource("/blocked.docx");
    const release = source.subscribe(vi.fn());
    await vi.waitFor(() => expect(source.getSnapshot().status).toBe("error"));
    expect(source.getSnapshot().error?.message).toContain("403");
    expect(arrayBuffer).not.toHaveBeenCalled();
    release();
});
it("preserves PDF choice identities when a preceding option is deleted or immutable SDK rows reorder", () => {
    const options = [
        { label: "First", isSelected: false },
        { label: "Second", isSelected: false },
        { label: "Third", isSelected: false },
    ];
    const original = reconcileChoiceRows(
        { sourceKey: "", rows: [], nextId: 0 },
        options,
        "original",
        "option",
    );
    const remaining = reconcileChoiceRows(
        original,
        [{ ...options[2] }, { ...options[1] }],
        "deleted",
        "option",
    );
    expect(remaining.rows.map((row) => row.id)).toEqual([
        original.rows[2].id,
        original.rows[1].id,
    ]);
    const renamed = reconcileChoiceRows(
        remaining,
        [{ label: "Renamed", isSelected: false }, { ...options[1] }],
        "renamed",
        "option",
    );
    expect(renamed.rows[0].id).toBe(remaining.rows[0].id);
    expect(renamed.rows[0].option.label).toBe("Renamed");
});
it("gives duplicate choice labels distinct local identities and preserves existing IDs when adding", () => {
    const initial = reconcileChoiceRows(
        { sourceKey: "", rows: [], nextId: 0 },
        [
            { label: "Same", isSelected: false },
            { label: "Same", isSelected: false },
        ],
        "initial",
        "row",
    );
    expect(new Set(initial.rows.map((row) => row.id)).size).toBe(2);
    const added = reconcileChoiceRows(
        initial,
        [
            ...initial.rows.map((row) => row.option),
            { label: "New", isSelected: false },
        ],
        "added",
        "row",
    );
    expect(added.rows.slice(0, 2).map((row) => row.id)).toEqual(
        initial.rows.map((row) => row.id),
    );
    expect(new Set(added.rows.map((row) => row.id)).size).toBe(3);
});
