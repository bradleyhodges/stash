"use client";

import {
    type ChangeEvent,
    type DragEvent,
    type InputHTMLAttributes,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

export interface FileMetadata {
    name: string;
    size: number;
    type: string;
    url: string;
    id: string;
}

export interface FileWithPreview {
    file: File | FileMetadata;
    id: string;
    preview?: string;
}

export interface FileUploadOptions {
    maxFiles?: number; // Only used when multiple is true, defaults to Infinity
    maxSize?: number; // in bytes
    accept?: string;
    multiple?: boolean; // Defaults to false
    initialFiles?: FileMetadata[];
    onFilesChange?: (files: FileWithPreview[]) => void; // Callback when files change
    onFilesAdded?: (addedFiles: FileWithPreview[]) => void; // Callback when new files are added
}

export interface FileUploadState {
    files: FileWithPreview[];
    isDragging: boolean;
    errors: string[];
}

export interface FileUploadActions {
    addFiles: (files: FileList | File[]) => void;
    removeFile: (id: string) => void;
    clearFiles: () => void;
    clearErrors: () => void;
    handleDragEnter: (e: DragEvent<HTMLElement>) => void;
    handleDragLeave: (e: DragEvent<HTMLElement>) => void;
    handleDragOver: (e: DragEvent<HTMLElement>) => void;
    handleDrop: (e: DragEvent<HTMLElement>) => void;
    handleFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
    openFileDialog: () => void;
    getInputProps: (
        props?: InputHTMLAttributes<HTMLInputElement>,
    ) => InputHTMLAttributes<HTMLInputElement> & {
        // Use `any` here to avoid cross-React ref type conflicts across packages
        // biome-ignore lint/suspicious/noExplicitAny: intentional
        ref: any;
    };
}

export const useFileUpload = (
    options: FileUploadOptions = {},
): [FileUploadState, FileUploadActions] => {
    const {
        maxFiles = Number.POSITIVE_INFINITY,
        maxSize = Number.POSITIVE_INFINITY,
        accept = "*",
        multiple = false,
        initialFiles = [],
        onFilesChange,
        onFilesAdded,
    } = options;

    const [state, setState] = useState<FileUploadState>({
        errors: [],
        files: initialFiles.map((file) => ({
            file,
            id: file.id,
            preview: file.url,
        })),
        isDragging: false,
    });

    const inputRef = useRef<HTMLInputElement>(null);
    const filesRef = useRef(state.files);
    const previewUrlsRef = useRef(new Set<string>());

    useEffect(() => {
        const urls = previewUrlsRef.current;

        return () => {
            for (const url of urls) URL.revokeObjectURL(url);
            urls.clear();
        };
    }, []);

    const releasePreview = useCallback((file: FileWithPreview) => {
        if (file.preview && previewUrlsRef.current.delete(file.preview)) {
            URL.revokeObjectURL(file.preview);
        }
    }, []);

    const validateFile = useCallback(
        (file: File | FileMetadata): string | null => {
            if (file instanceof File) {
                if (file.size > maxSize) {
                    return `File "${file.name}" exceeds the maximum size of ${formatBytes(maxSize)}.`;
                }
            } else {
                if (file.size > maxSize) {
                    return `File "${file.name}" exceeds the maximum size of ${formatBytes(maxSize)}.`;
                }
            }

            if (accept !== "*") {
                const acceptedTypes = accept
                    .split(",")
                    .map((type) => type.trim());
                const fileType =
                    file instanceof File ? file.type || "" : file.type;
                const fileExtension = `.${file instanceof File ? file.name.split(".").pop() : file.name.split(".").pop()}`;

                const isAccepted = acceptedTypes.some((type) => {
                    if (type.startsWith(".")) {
                        return (
                            fileExtension.toLowerCase() === type.toLowerCase()
                        );
                    }
                    if (type.endsWith("/*")) {
                        const baseType = type.split("/")[0];

                        return fileType.startsWith(`${baseType}/`);
                    }

                    return fileType === type;
                });

                if (!isAccepted) {
                    return `File "${file instanceof File ? file.name : file.name}" is not an accepted file type.`;
                }
            }

            return null;
        },
        [accept, maxSize],
    );

    const createPreview = useCallback(
        (file: File | FileMetadata): string | undefined => {
            if (file instanceof File) {
                // The preview registry revokes owned URLs when files leave the list or the hook unmounts.
                // react-doctor-disable-next-line no-create-object-url-without-revoke
                const preview = URL.createObjectURL(file);
                previewUrlsRef.current.add(preview);

                return preview;
            }

            return file.url;
        },
        [],
    );

    const generateUniqueId = useCallback(
        (file: File | FileMetadata): string => {
            if (file instanceof File) {
                return `${file.name}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
            }

            return file.id;
        },
        [],
    );

    const clearFiles = useCallback(() => {
        for (const file of filesRef.current) releasePreview(file);
        filesRef.current = [];
        if (inputRef.current) inputRef.current.value = "";
        setState((prev) => ({ ...prev, errors: [], files: [] }));
        onFilesChange?.([]);
    }, [onFilesChange, releasePreview]);

    const addFiles = useCallback(
        (newFiles: FileList | File[]) => {
            if (!newFiles || newFiles.length === 0) return;

            const newFilesArray = Array.from(newFiles);
            const errors: string[] = [];

            // Clear existing errors when new files are uploaded
            setState((prev) => ({ ...prev, errors: [] }));

            // In single file mode, clear existing files first
            if (!multiple) {
                clearFiles();
            }

            // Check if adding these files would exceed maxFiles (only in multiple mode)
            if (
                multiple &&
                maxFiles !== Number.POSITIVE_INFINITY &&
                filesRef.current.length + newFilesArray.length > maxFiles
            ) {
                errors.push(
                    `You can only upload a maximum of ${maxFiles} files.`,
                );
                setState((prev) => ({ ...prev, errors }));

                return;
            }

            const validFiles: FileWithPreview[] = [];

            for (const file of newFilesArray) {
                if (multiple) {
                    const isDuplicate = [
                        ...filesRef.current,
                        ...validFiles,
                    ].some(
                        (existingFile) =>
                            existingFile.file.name === file.name &&
                            existingFile.file.size === file.size,
                    );

                    if (isDuplicate) {
                        continue;
                    }
                }

                if (file.size > maxSize) {
                    errors.push(
                        multiple
                            ? `Some files exceed the maximum size of ${formatBytes(maxSize)}.`
                            : `File exceeds the maximum size of ${formatBytes(maxSize)}.`,
                    );
                    continue;
                }

                const error = validateFile(file);

                if (error) {
                    errors.push(error);
                    continue;
                }

                validFiles.push({
                    file,
                    id: generateUniqueId(file),
                    preview: createPreview(file),
                });
            }

            // Only update state if we have valid files to add
            if (validFiles.length > 0) {
                // Call the onFilesAdded callback with the newly added valid files
                onFilesAdded?.(validFiles);

                const nextFiles = !multiple
                    ? validFiles
                    : [...filesRef.current, ...validFiles];
                filesRef.current = nextFiles;
                setState((prev) => ({ ...prev, errors, files: nextFiles }));
                onFilesChange?.(nextFiles);
            } else if (errors.length > 0) {
                setState((prev) => ({
                    ...prev,
                    errors,
                }));
            }

            // Reset input value after handling files
            if (inputRef.current) {
                inputRef.current.value = "";
            }
        },
        [
            maxFiles,
            multiple,
            maxSize,
            validateFile,
            createPreview,
            generateUniqueId,
            clearFiles,
            onFilesChange,
            onFilesAdded,
        ],
    );

    const removeFile = useCallback(
        (id: string) => {
            const file = filesRef.current.find((entry) => entry.id === id);
            if (file) releasePreview(file);
            const files = filesRef.current.filter((entry) => entry.id !== id);
            filesRef.current = files;
            setState((prev) => ({ ...prev, errors: [], files }));
            onFilesChange?.(files);
        },
        [onFilesChange, releasePreview],
    );

    const clearErrors = useCallback(() => {
        setState((prev) => ({
            ...prev,
            errors: [],
        }));
    }, []);

    const handleDragEnter = useCallback((e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setState((prev) => ({ ...prev, isDragging: true }));
    }, []);

    const handleDragLeave = useCallback((e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();

        if (e.currentTarget.contains(e.relatedTarget as Node)) {
            return;
        }

        setState((prev) => ({ ...prev, isDragging: false }));
    }, []);

    const handleDragOver = useCallback((e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
    }, []);

    const handleDrop = useCallback(
        (e: DragEvent<HTMLElement>) => {
            e.preventDefault();
            e.stopPropagation();
            setState((prev) => ({ ...prev, isDragging: false }));

            // Don't process files if the input is disabled
            if (inputRef.current?.disabled) {
                return;
            }

            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                // In single file mode, only use the first file
                if (!multiple) {
                    const file = e.dataTransfer.files[0];
                    addFiles([file]);
                } else {
                    addFiles(e.dataTransfer.files);
                }
            }
        },
        [addFiles, multiple],
    );

    const handleFileChange = useCallback(
        (e: ChangeEvent<HTMLInputElement>) => {
            if (e.target.files && e.target.files.length > 0) {
                addFiles(e.target.files);
            }
        },
        [addFiles],
    );

    const openFileDialog = useCallback(() => {
        if (inputRef.current) {
            inputRef.current.click();
        }
    }, []);

    const getInputProps = useCallback(
        (props: InputHTMLAttributes<HTMLInputElement> = {}) => {
            return {
                ...props,
                accept: props.accept || accept,
                multiple:
                    props.multiple !== undefined ? props.multiple : multiple,
                onChange: handleFileChange,
                // Cast to `any` to prevent mismatched React ref type errors across workspaces
                // biome-ignore lint/suspicious/noExplicitAny: Intentional
                ref: inputRef as any,
                type: "file" as const,
            };
        },
        [accept, multiple, handleFileChange],
    );

    return [
        state,
        {
            addFiles,
            clearErrors,
            clearFiles,
            getInputProps,
            handleDragEnter,
            handleDragLeave,
            handleDragOver,
            handleDrop,
            handleFileChange,
            openFileDialog,
            removeFile,
        },
    ];
};

// Helper function to format bytes to human-readable format
export const formatBytes = (
    bytes: number,
    decimals = 2,
    addSpace = false,
): string => {
    if (bytes === 0) return "0 Bytes";

    const k = 1024;
    const dm = Math.max(decimals, 0);
    const sizes = ["Bytes", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return `${Number.parseFloat((bytes / k ** i).toFixed(dm))}${addSpace ? " " : ""}${sizes[i]}`;
};
