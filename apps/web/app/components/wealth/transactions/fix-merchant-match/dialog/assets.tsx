"use client";

import { Button } from "@repo/design-system/components/button";
import { useFileUpload } from "@repo/design-system/hooks/use-file-upload";
import {
    IconAlertCircle,
    IconMapPin,
    IconPhoto,
    IconSearch,
    IconUpload,
    IconX,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { type JSX, useId, useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
    MERCHANT_LOGO_MAX_BYTES,
    MERCHANT_LOGO_TYPES,
    MERCHANT_SEARCH_MAX_LENGTH,
    type MerchantCrop,
    type MerchantLocation,
    type MerchantLogoUpload,
    type MerchantPlace,
    merchantLocation,
} from "@/lib/transactions/merchant-correction";
import { requestMerchantCorrection } from "@/lib/transactions/request-merchant-correction";

const LocationMap = dynamic(
    () => import("./map").then(({ LocationMap }) => LocationMap),
    {
        ssr: false,
        loading: () => <p role="status">Loading map…</p>,
    },
);

export type MerchantLogoDraft = {
    file: File;
    type: MerchantLogoUpload["type"];
    crop?: MerchantCrop;
};

/** Adds a logo to the draft without uploading it before consent. */
export const MerchantLogoField = ({
    value,
    onChange,
}: {
    value?: MerchantLogoDraft;
    onChange: (value?: MerchantLogoDraft) => void;
}): JSX.Element => {
    const [error, setError] = useState("");
    const [editing, setEditing] = useState(Boolean(value?.crop));
    const inputId = useId();
    const maxSizeMB = 2;
    const maxSize = maxSizeMB * 1024 * 1024; // 2MB default

    const [
        { files, isDragging, errors },
        {
            handleDragEnter,
            handleDragLeave,
            handleDragOver,
            handleDrop,
            openFileDialog,
            removeFile,
            getInputProps,
        },
    ] = useFileUpload({
        accept: MERCHANT_LOGO_TYPES.join(","),
        maxSize,
        maxFiles: 1,
        onFilesChange: (files) => {
            const file = files[0]?.file;

            // Only local files have bytes to upload, and removing one clears the draft
            if (!(file instanceof File)) {
                onChange(undefined);
                return;
            }

            const type = MERCHANT_LOGO_TYPES.find((type) => type === file.type);
            if (!type || !file.size || file.size > MERCHANT_LOGO_MAX_BYTES) {
                setError("Choose a still JPEG, PNG or WebP image up to 4 MB.");
                return;
            }

            setError("");
            setEditing(false);
            onChange({ file, type });
        },
    });
    const previewUrl = files[0]?.preview || null;
    const _fileName = files[0]?.file.name || null;

    return (
        <div className="space-y-3">
            <div className="flex flex-col gap-3">
                <label htmlFor={inputId} className="font-medium">
                    Logo{" "}
                    <span className="font-normal text-muted-foreground">
                        (optional)
                    </span>
                </label>

                <div className="flex flex-col gap-2">
                    <div className="relative">
                        {/* Drop area */}
                        <div
                            className="group relative flex min-h-52 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-input bg-kumo-tint/60 transition-all hover:border-kumo-line hover:bg-kumo-tint/80 has-[input:focus]:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-ring/50 data-[dragging=true]:bg-accent/50"
                            data-dragging={isDragging || undefined}
                            onDragEnter={handleDragEnter}
                            onDragLeave={handleDragLeave}
                            onDragOver={handleDragOver}
                            onDrop={handleDrop}
                            tabIndex={0}
                            role="button"
                        >
                            <input
                                {...getInputProps()}
                                aria-label="Upload image file"
                                className="sr-only"
                                id={inputId}
                                type="file"
                                aria-describedby={`${inputId}-hint`}
                            />

                            {value && previewUrl ? (
                                <>
                                    {!editing && (
                                        <div className="absolute inset-0 flex w-full items-center justify-center p-4">
                                            {/** biome-ignore lint/performance/noImgElement: This would not be an appropriate place to use Next/Image */}
                                            <img
                                                alt={
                                                    files[0]?.file?.name ||
                                                    "Uploaded image"
                                                }
                                                className="mx-auto max-h-full rounded object-contain"
                                                src={previewUrl}
                                            />
                                        </div>
                                    )}

                                    <div className="relative size-full min-h-52 space-y-2">
                                        {!editing && (
                                            <div className="absolute top-4 right-4 z-10">
                                                <button
                                                    aria-label="Remove image"
                                                    className="z-50 flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white transition-all outline-none hover:bg-black/80 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                                    onClick={() =>
                                                        removeFile(files[0]?.id)
                                                    }
                                                    type="button"
                                                >
                                                    <IconX
                                                        aria-hidden="true"
                                                        className="size-4"
                                                    />
                                                </button>
                                            </div>
                                            // ) : (
                                            //     <LogoCrop
                                            //         value={value}
                                            //         onChange={onChange}
                                            //     />
                                        )}
                                        {/* 
                                        <div className="flex flex-wrap gap-2 h-full min-h-52 items-end justify-end flex-col p-4 cursor-default">
                                            <Tooltip>
                                                <TooltipTrigger
                                                    delay={400}
                                                    render={
                                                        <Button
                                                            type="button"
                                                            variant="tertiary-subtle"
                                                            aria-expanded={
                                                                editing
                                                            }
                                                            onClick={() => {
                                                                if (editing)
                                                                    onChange({
                                                                        file: value.file,
                                                                        type: value.type,
                                                                    });
                                                                setEditing(
                                                                    !editing,
                                                                );
                                                            }}
                                                            className="p-1! size-10 items-center justify-center"
                                                        >
                                                            {editing ? (
                                                                <>
                                                                    <IconX
                                                                        stroke={
                                                                            2
                                                                        }
                                                                        className="size-4"
                                                                    />
                                                                    Cancel
                                                                </>
                                                            ) : (
                                                                <IconCrop
                                                                    stroke={2}
                                                                    className="size-6"
                                                                />
                                                            )}
                                                        </Button>
                                                    }
                                                />
                                                <TooltipContent>
                                                    <p>
                                                        {editing
                                                            ? "Cancel"
                                                            : "Crop"}
                                                    </p>
                                                </TooltipContent>
                                            </Tooltip>
                                        </div> */}
                                    </div>
                                </>
                            ) : (
                                <div className="relative flex flex-col items-center justify-center px-8 py-7 text-center">
                                    <div
                                        aria-hidden="true"
                                        className="mb-2 flex size-11 shrink-0 items-center justify-center rounded-full border bg-background"
                                    >
                                        <IconPhoto className="size-4 opacity-60" />
                                    </div>

                                    <p className="mb-1.5 text-sm font-medium">
                                        Drop your image here
                                    </p>

                                    <p
                                        className="text-xs text-muted-foreground"
                                        id={`${inputId}-hint`}
                                    >
                                        {MERCHANT_LOGO_TYPES
                                            // Last item should be separated by ", or"
                                            .map((type, index) =>
                                                index ===
                                                MERCHANT_LOGO_TYPES.length - 1
                                                    ? `${type} or ${MERCHANT_LOGO_TYPES[index + 1]}`
                                                    : type,
                                            )
                                            .join(", ")}{" "}
                                        (max. {maxSizeMB} MB)
                                    </p>

                                    <Button
                                        className="mt-4 text-sm transition-all group-hover:text-primary group-hover:ring-primary/50"
                                        variant="tertiary-subtle"
                                        icon={IconUpload}
                                    >
                                        Select image
                                    </Button>

                                    <button
                                        type="button"
                                        onClick={openFileDialog}
                                        className="absolute top-0 left-0 z-10 size-full cursor-pointer opacity-0"
                                        aria-label="Select image"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {errors.length > 0 && (
                        <div
                            className="flex items-center gap-1 text-xs text-destructive"
                            role="alert"
                        >
                            <IconAlertCircle className="size-3 shrink-0" />
                            <span>{errors[0]}</span>
                        </div>
                    )}
                </div>
            </div>

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}
        </div>
    );
};

// /** Maps the cropper's oriented image pixels to normalized coordinates for the encoder. */
// const LogoCrop = ({
//     value,
//     onChange,
// }: {
//     value: MerchantLogoDraft;
//     onChange: (value: MerchantLogoDraft) => void;
// }): JSX.Element => {
//     const [source, setSource] = useState("");
//     const [zoom, setZoom] = useState(1);
//     const dimensions = useRef({ width: 0, height: 0 });
//     const zoomId = useId();
//     const { file, type } = value;

//     useEffect(() => {
//         const url = URL.createObjectURL(file);
//         setSource(url);

//         return () => URL.revokeObjectURL(url);
//     }, [file]);

//     /** Keep the callback stable so draft updates cannot trigger a crop recalculation loop. */
//     const updateCrop = useCallback(
//         (pixels: MerchantCrop | null): void => {
//             const { width, height } = dimensions.current;
//             if (!pixels || !width || !height) return;
//             const x = Math.max(0, pixels.x / width);
//             const y = Math.max(0, pixels.y / height);

//             onChange({
//                 file,
//                 type,
//                 crop: {
//                     x,
//                     y,
//                     width: Math.min(1 - x, pixels.width / width),
//                     height: Math.min(1 - y, pixels.height / height),
//                 },
//             });
//         },
//         [file, type, onChange],
//     );

//     return (
//         <div className="relative h-2">
//             <div className="absolute top-0 left-0 w-full h-56">
//                 {source && (
//                     <Cropper
//                         image={source}
//                         aspectRatio={1}
//                         zoom={zoom}
//                         minZoom={1}
//                         maxZoom={3}
//                         onZoomChange={setZoom}
//                         className="h-[inherit] rounded-md bg-kumo-recessed absolute inset-0 flex items-center justify-center w-full z-10"
//                         onCropChange={updateCrop}
//                     >
//                         <CropperImage
//                             onLoad={({ currentTarget }) => {
//                                 dimensions.current = {
//                                     width: currentTarget.naturalWidth,
//                                     height: currentTarget.naturalHeight,
//                                 };
//                             }}
//                         />

//                         <CropperCropArea />

//                         <CropperDescription>
//                             Move the logo with the arrow keys or by dragging.
//                         </CropperDescription>
//                     </Cropper>
//                 )}

//                 <label
//                     htmlFor={zoomId}
//                     className="flex h-6 items-center gap-3 text-sm absolute bottom-2 left-2 w-[calc(100%-16px)] z-20 bg-white/80 backdrop-blur-sm rounded-xl px-3 py-1.5"
//                 >
//                     Zoom
//                     <input
//                         id={zoomId}
//                         type="range"
//                         min="1"
//                         max="3"
//                         step="0.05"
//                         value={zoom}
//                         onChange={({ currentTarget }) =>
//                             setZoom(currentTarget.valueAsNumber)
//                         }
//                         className="w-full accent-primary"
//                     />
//                 </label>
//             </div>
//         </div>
//     );
// };

/** Accepts a geocoded business result, a map pin or keyboard-entered coordinates. */
export const MerchantLocationField = ({
    value,
    onChange,
}: {
    value?: MerchantLocation;
    onChange: (value?: MerchantLocation) => void;
}): JSX.Element => {
    const { csrfToken } = useCsrf();
    const [expanded, setExpanded] = useState(Boolean(value));
    const [showMap, setShowMap] = useState(false);
    const [place, setPlace] = useState("");
    const [searched, setSearched] = useState("");
    const results = useQuery({
        queryKey: ["merchant-place", searched],
        queryFn: ({ signal }) =>
            requestMerchantCorrection<{ places: MerchantPlace[] }>(
                csrfToken,
                { action: "place", query: searched },
                signal,
            ),
        enabled: searched.length >= MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
        gcTime: 0,
        retry: false,
        staleTime: 2 * 60_000,
    });

    return (
        <div className="space-y-3">
            <Button
                type="button"
                variant="secondary"
                icon={IconMapPin}
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
            >
                {expanded
                    ? "Hide location controls"
                    : value
                      ? "Edit location"
                      : "Add location"}
            </Button>

            {value?.label && (
                <p className="text-sm text-muted-foreground">{value.label}</p>
            )}

            {expanded && (
                <div className="space-y-3 rounded-lg border border-kumo-line p-3">
                    <div className="flex items-end gap-2">
                        <Field
                            label="Place or public business address"
                            value={place}
                            maxLength={MERCHANT_SEARCH_MAX_LENGTH}
                            containerClassName="min-w-0 flex-1"
                            onChange={({ currentTarget }) =>
                                setPlace(currentTarget.value)
                            }
                            onKeyDown={(event) => {
                                if (event.key !== "Enter") return;
                                event.preventDefault();
                                const query = place.trim();
                                if (
                                    query.length >=
                                    MERCHANT_HOSTED_SEARCH_MIN_LENGTH
                                )
                                    setSearched(query);
                            }}
                        />

                        <Button
                            type="button"
                            variant="secondary"
                            shape="square"
                            aria-label="Search for a place"
                            icon={IconSearch}
                            loading={results.isFetching}
                            disabled={
                                place.trim().length <
                                MERCHANT_HOSTED_SEARCH_MIN_LENGTH
                            }
                            onClick={() => {
                                const query = place.trim();
                                if (searched === query) void results.refetch();
                                else setSearched(query);
                            }}
                        />
                    </div>

                    {results.isError && (
                        <p role="status" className="text-sm">
                            Place search is unavailable. You can still enter
                            coordinates.
                        </p>
                    )}

                    {results.data && (
                        <ul className="max-h-40 space-y-1 overflow-auto">
                            {results.data.places.map(
                                ({ id, label, lat, lng }) => (
                                    <li key={id}>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            className="h-auto min-h-10 w-full justify-start whitespace-normal"
                                            onClick={() => {
                                                onChange({
                                                    label: label.slice(0, 300),
                                                    lat,
                                                    lng,
                                                });
                                                setSearched("");
                                                setPlace(
                                                    label.slice(
                                                        0,
                                                        MERCHANT_SEARCH_MAX_LENGTH,
                                                    ),
                                                );
                                            }}
                                        >
                                            {label}
                                        </Button>
                                    </li>
                                ),
                            )}

                            {!results.data.places.length && (
                                <li className="text-sm text-muted-foreground">
                                    No places found.
                                </li>
                            )}
                        </ul>
                    )}

                    <p className="text-xs text-muted-foreground">
                        Search uses public business details with{" "}
                        <a
                            href="https://www.openstreetmap.org/copyright"
                            target="_blank"
                            rel="noreferrer"
                            className="underline"
                        >
                            © OpenStreetMap contributors
                        </a>
                        .
                    </p>

                    <Coordinates
                        key={`${value?.lat ?? ""}/${value?.lng ?? ""}`}
                        value={value}
                        onChange={onChange}
                    />

                    {showMap && (
                        <LocationMap location={value} onChange={onChange} />
                    )}

                    {!showMap && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setShowMap(true)}
                        >
                            Open map
                        </Button>
                    )}

                    {value && (
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onChange()}
                        >
                            Remove location
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};

/** Keeps incomplete numeric input separate from an explicitly accepted location. */
const Coordinates = ({
    value,
    onChange,
}: {
    value?: MerchantLocation;
    onChange: (value: MerchantLocation) => void;
}): JSX.Element => {
    const [lat, setLat] = useState(
        value ? String(Number(value.lat.toFixed(6))) : "",
    );
    const [lng, setLng] = useState(
        value ? String(Number(value.lng.toFixed(6))) : "",
    );
    const parsed = merchantLocation.safeParse({
        lat: Number(lat),
        lng: Number(lng),
    });
    const changed = Boolean(
        lat.trim() &&
            lng.trim() &&
            (!value || value.lat !== Number(lat) || value.lng !== Number(lng)),
    );

    return (
        <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
                <Field
                    label="Latitude"
                    inputMode="decimal"
                    value={lat}
                    onChange={({ currentTarget }) =>
                        setLat(currentTarget.value)
                    }
                />

                <Field
                    label="Longitude"
                    inputMode="decimal"
                    value={lng}
                    onChange={({ currentTarget }) =>
                        setLng(currentTarget.value)
                    }
                />
            </div>

            {changed && !parsed.success && (
                <p role="status">
                    Latitude must be −90 to 90 and longitude −180 to 180.
                </p>
            )}

            {changed && parsed.success && (
                <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onChange(parsed.data)}
                >
                    Use these coordinates
                </Button>
            )}
        </div>
    );
};

/** Encode a user-consented draft for the bounded local JSON endpoint. */
export const readMerchantLogo = async (
    draft: MerchantLogoDraft,
): Promise<MerchantLogoUpload> => {
    const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener("error", () =>
            reject(new Error("This logo could not be read.")),
        );
        reader.addEventListener("load", () => {
            const url = reader.result;
            if (typeof url !== "string" || !url.includes(",")) {
                reject(new Error("This logo could not be read."));
                return;
            }

            resolve(url.slice(url.indexOf(",") + 1));
        });
        reader.readAsDataURL(draft.file);
    });

    return { type: draft.type, base64, crop: draft.crop };
};
