"use client";

import {
    MapControls,
    MapMarker,
    Map as MapView,
    MarkerContent,
    useMap,
} from "@repo/design-system/components/ui/map";
import { IconMapPinFilled } from "@tabler/icons-react";
import { type JSX, useEffect, useEffectEvent, useState } from "react";
import type { MerchantLocation } from "@/lib/transactions/merchant-correction";

type LocationMapProps = {
    location?: MerchantLocation;
    onChange?: (location: MerchantLocation) => void;
};

/** Shows a user-selected business location without requesting device geolocation. */
export const LocationMap = ({
    location,
    onChange,
}: LocationMapProps): JSX.Element => {
    const [available] = useState(browserSupportsMap);
    if (!available)
        return <p role="status">The map is unavailable on this device.</p>;

    return (
        <MapView
            className="h-48 overflow-hidden rounded-md border border-kumo-line sm:h-56"
            center={location ? [location.lng, location.lat] : [0, 20]}
            zoom={location ? 14 : 1}
            dragRotate={false}
            scrollZoom={false}
        >
            <LocationEvents location={location} onChange={onChange} />

            <MapControls showZoom showCompass={false} />

            {location && (
                <MapMarker
                    latitude={location.lat}
                    longitude={location.lng}
                    draggable={Boolean(onChange)}
                    onDragEnd={({ lat, lng }) =>
                        onChange?.({ lat, lng: wrapLongitude(lng) })
                    }
                >
                    <MarkerContent>
                        <IconMapPinFilled
                            className="size-7 text-primary drop-shadow-md"
                            aria-hidden="true"
                        />
                    </MarkerContent>
                </MapMarker>
            )}
        </MapView>
    );
};

/** Listen for explicit placement and keep the selected location in the viewport. */
const LocationEvents = ({ location, onChange }: LocationMapProps): null => {
    const { map } = useMap();
    const lat = location?.lat;
    const lng = location?.lng;
    const label = location?.label;
    const editable = Boolean(onChange);
    const select = useEffectEvent((lat: number, lng: number): void => {
        onChange?.({ lat, lng: wrapLongitude(lng) });
    });

    useEffect(() => {
        if (!map || !editable) return;
        const click = map.on("click", ({ lngLat }) =>
            select(lngLat.lat, lngLat.lng),
        );

        return () => click.unsubscribe();
    }, [map, editable]);

    useEffect(() => {
        if (map && label && lat !== undefined && lng !== undefined)
            map.jumpTo({ center: [lng, lat], zoom: 14 });
    }, [map, label, lat, lng]);

    return null;
};

/** Normalize longitude after picking from a repeated world map. */
const wrapLongitude = (value: number): number =>
    ((((value + 180) % 360) + 360) % 360) - 180;

/** Check rendering support before creating the larger MapLibre canvas. */
const browserSupportsMap = (): boolean => {
    try {
        const context = document.createElement("canvas").getContext("webgl2");
        context?.getExtension("WEBGL_lose_context")?.loseContext();

        return Boolean(context);
    } catch {
        return false;
    }
};
