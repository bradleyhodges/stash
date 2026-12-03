import { FileUpload } from "@repo/design-system/components/extend/file-upload";
import {
    type FileUploadActions,
    type FileUploadOptions,
    useFileUpload,
} from "@repo/design-system/hooks/use-file-upload";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/design-system/components/extend/file-thumbnail", () => ({
    FileThumbnail: () => null,
}));
vi.mock("border-beam", () => ({
    BorderBeam: ({ children }: { children: React.ReactNode }) => children,
}));

let container: HTMLDivElement;
let root: Root;
let actions: FileUploadActions;
let names: string[];
const created: string[] = [];
const revoke = vi.fn();
function Harness(options: FileUploadOptions) {
    const [state, nextActions] = useFileUpload(options);
    actions = nextActions;
    names = state.files.map((entry) => entry.file.name);

    return <input {...nextActions.getInputProps()} />;
}
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    created.length = 0;
    revoke.mockReset();
    vi.stubGlobal(
        "URL",
        Object.assign(class extends URL {}, {
            createObjectURL: vi.fn(() => {
                const url = `blob:test-${created.length}`;
                created.push(url);

                return url;
            }),
            revokeObjectURL: revoke,
        }),
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});
const pdf = (name: string) =>
    new File([name], name, { type: "application/pdf" });

describe("file upload ownership", () => {
    it("notifies once per action in StrictMode and handles batched adds with current limits", async () => {
        const onFilesChange = vi.fn();
        await act(async () =>
            root.render(
                <StrictMode>
                    <Harness
                        multiple
                        maxFiles={2}
                        onFilesChange={onFilesChange}
                    />
                </StrictMode>,
            ),
        );
        await act(async () => {
            actions.addFiles([pdf("one.pdf")]);
            actions.addFiles([pdf("one.pdf"), pdf("two.pdf")]);
            actions.addFiles([pdf("three.pdf")]);
        });
        expect(names).toEqual(["one.pdf", "two.pdf"]);
        expect(onFilesChange).toHaveBeenCalledTimes(2);
        await act(async () => actions.clearFiles());
        expect(onFilesChange).toHaveBeenCalledTimes(3);
        expect(revoke.mock.calls.flat()).toEqual(created);
    });
    it("releases non-image previews on remove and unmount while preserving externally owned metadata URLs", async () => {
        const initialFiles = [
            {
                id: "remote",
                name: "saved.pdf",
                type: "application/pdf",
                size: 1,
                url: "blob:external",
            },
        ];
        await act(async () =>
            root.render(<Harness multiple initialFiles={initialFiles} />),
        );
        await act(async () => actions.addFiles([pdf("new.pdf")]));
        await act(async () => actions.removeFile("remote"));
        expect(revoke).not.toHaveBeenCalled();
        await act(async () => actions.clearFiles());
        expect(revoke).toHaveBeenCalledExactlyOnceWith(created[0]);
        await act(async () => actions.addFiles([pdf("last.pdf")]));
        await act(async () => root.unmount());
        expect(revoke.mock.calls.flat()).toEqual(created);
        root = createRoot(container);
    });
    it("cleans up previews when a single-file selection is replaced", async () => {
        const onFilesChange = vi.fn();
        await act(async () =>
            root.render(
                <Harness
                    accept="application/pdf"
                    onFilesChange={onFilesChange}
                />,
            ),
        );
        await act(async () => actions.addFiles([pdf("first.pdf")]));

        await act(async () =>
            actions.addFiles([
                new File(["notes"], "notes.txt", { type: "text/plain" }),
            ]),
        );
        expect(names).toEqual(["first.pdf"]);
        expect(revoke).not.toHaveBeenCalled();
        expect(onFilesChange).toHaveBeenCalledTimes(1);

        await act(async () => actions.addFiles([pdf("second.pdf")]));
        expect(names).toEqual(["second.pdf"]);
        expect(revoke).toHaveBeenCalledExactlyOnceWith(created[0]);
        expect(onFilesChange).toHaveBeenCalledTimes(2);
    });
    it("releases each component preview once on replacement and unmount", async () => {
        const onFilesChange = vi.fn();
        await act(async () =>
            root.render(
                <StrictMode>
                    <FileUpload
                        showBorderBeam={false}
                        onFilesChange={onFilesChange}
                    />
                </StrictMode>,
            ),
        );
        const input = container.querySelector("input");
        if (!input) throw new Error("Missing upload input");
        for (const name of ["first.pdf", "second.pdf"]) {
            Object.defineProperty(input, "files", {
                configurable: true,
                value: [pdf(name)],
            });
            await act(async () =>
                input.dispatchEvent(new Event("change", { bubbles: true })),
            );
        }
        expect(onFilesChange).toHaveBeenCalledTimes(2);
        expect(revoke).toHaveBeenCalledExactlyOnceWith(created[0]);
        await act(async () => root.unmount());
        expect(revoke.mock.calls.flat()).toEqual(created);
        root = createRoot(container);
    });

    it("releases the allocated previews when the rest of the selection fails", async () => {
        const onFilesChange = vi.fn();
        await act(async () =>
            root.render(
                <FileUpload
                    showBorderBeam={false}
                    onFilesChange={onFilesChange}
                />,
            ),
        );
        const input = container.querySelector("input");
        if (!input) throw new Error("Missing upload input");

        vi.mocked(URL.createObjectURL)
            .mockReturnValueOnce("blob:partial")
            .mockImplementationOnce(() => {
                throw new Error("preview allocation failed");
            });
        Object.defineProperty(input, "files", {
            configurable: true,
            value: [pdf("first.pdf"), pdf("second.pdf")],
        });
        await act(async () =>
            input.dispatchEvent(new Event("change", { bubbles: true })),
        );

        expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:partial");
        expect(onFilesChange).not.toHaveBeenCalled();
        expect(container.textContent).toContain(
            "File previews are unavailable",
        );
    });
});
