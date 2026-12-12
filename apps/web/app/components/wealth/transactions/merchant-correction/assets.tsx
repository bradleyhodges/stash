"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Cropper,
    CropperCropArea,
    CropperDescription,
    CropperImage,
} from "@repo/design-system/components/ui/cropper";
import { IconMapPin, IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import {
    type JSX,
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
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
import { Field } from "../../forms/field";
import { requestMerchantCorrection } from "./client";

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

    return (
        <div className="space-y-3">
            <div>
                <label htmlFor={inputId} className="font-medium">
                    Logo{" "}
                    <span className="font-normal text-muted-foreground">
                        (optional)
                    </span>
                </label>

                <input
                    id={inputId}
                    type="file"
                    accept={MERCHANT_LOGO_TYPES.join(",")}
                    aria-describedby={`${inputId}-hint`}
                    className="mt-2 block w-full cursor-pointer text-sm file:mr-3 file:rounded-md file:border-0 file:bg-kumo-tint file:px-3 file:py-2 file:font-medium file:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    onChange={({ currentTarget }) => {
                        // Allow the same file to be picked again after removing or rejecting it
                        const file = currentTarget.files?.[0];
                        currentTarget.value = "";
                        if (!file) return;

                        const type = MERCHANT_LOGO_TYPES.find(
                            (type) => type === file.type,
                        );
                        if (
                            !type ||
                            !file.size ||
                            file.size > MERCHANT_LOGO_MAX_BYTES
                        ) {
                            setError(
                                "Choose a still JPEG, PNG or WebP image up to 4 MB.",
                            );
                            return;
                        }

                        setError("");
                        setEditing(false);
                        onChange({ file, type });
                    }}
                />

                <p
                    id={`${inputId}-hint`}
                    className="mt-1 text-xs text-muted-foreground"
                >
                    JPEG, PNG or WebP up to 4 MB. Only upload a logo you can
                    share.
                </p>
            </div>

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            {value && (
                <div className="space-y-2">
                    <p className="truncate text-sm">{value.file.name}</p>

                    {editing && <LogoCrop value={value} onChange={onChange} />}

                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            aria-expanded={editing}
                            onClick={() => {
                                if (editing)
                                    onChange({
                                        file: value.file,
                                        type: value.type,
                                    });
                                setEditing(!editing);
                            }}
                        >
                            {editing ? "Use original framing" : "Crop logo"}
                        </Button>

                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                onChange();
                                setEditing(false);
                            }}
                        >
                            Remove logo
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
};

/** Maps the cropper's oriented image pixels to normalized coordinates for the encoder. */
const LogoCrop = ({
    value,
    onChange,
}: {
    value: MerchantLogoDraft;
    onChange: (value: MerchantLogoDraft) => void;
}): JSX.Element => {
    const [source, setSource] = useState("");
    const [zoom, setZoom] = useState(1);
    const dimensions = useRef({ width: 0, height: 0 });
    const zoomId = useId();
    const { file, type } = value;

    useEffect(() => {
        const url = URL.createObjectURL(file);
        setSource(url);

        return () => URL.revokeObjectURL(url);
    }, [file]);

    /** Keep the callback stable so draft updates cannot trigger a crop recalculation loop. */
    const updateCrop = useCallback(
        (pixels: MerchantCrop | null): void => {
            const { width, height } = dimensions.current;
            if (!pixels || !width || !height) return;
            const x = Math.max(0, pixels.x / width);
            const y = Math.max(0, pixels.y / height);

            onChange({
                file,
                type,
                crop: {
                    x,
                    y,
                    width: Math.min(1 - x, pixels.width / width),
                    height: Math.min(1 - y, pixels.height / height),
                },
            });
        },
        [file, type, onChange],
    );

    return (
        <div className="space-y-2">
            {source && (
                <Cropper
                    image={source}
                    aspectRatio={1}
                    zoom={zoom}
                    minZoom={1}
                    maxZoom={3}
                    onZoomChange={setZoom}
                    className="h-48 rounded-md bg-kumo-recessed"
                    onCropChange={updateCrop}
                >
                    <CropperImage
                        onLoad={({ currentTarget }) => {
                            dimensions.current = {
                                width: currentTarget.naturalWidth,
                                height: currentTarget.naturalHeight,
                            };
                        }}
                    />

                    <CropperCropArea />

                    <CropperDescription>
                        Move the logo with the arrow keys or by dragging.
                    </CropperDescription>
                </Cropper>
            )}

            <label htmlFor={zoomId} className="flex items-center gap-3 text-sm">
                Zoom
                <input
                    id={zoomId}
                    type="range"
                    min="1"
                    max="3"
                    step="0.05"
                    value={zoom}
                    onChange={({ currentTarget }) =>
                        setZoom(currentTarget.valueAsNumber)
                    }
                    className="w-full accent-primary"
                />
            </label>
        </div>
    );
};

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
