import type { Asset } from "@/lib/wealth/types";

/** Recognisable identity in the list without exposing VINs or lengthy optional details. */
export function assetIdentity(asset: Asset): string | null {
    if (asset.kind === "vehicle" && asset.vehicle) {
        const vehicle = asset.vehicle;
        return (
            [
                [
                    vehicle.modelYear ?? vehicle.buildYear,
                    vehicle.make,
                    vehicle.model,
                ]
                    .filter(Boolean)
                    .join(" "),
                [vehicle.registrationNumber, vehicle.registrationState]
                    .filter(Boolean)
                    .join(" "),
            ]
                .filter(Boolean)
                .join(" · ") || null
        );
    }
    if (asset.kind === "property" && asset.property) {
        const property = asset.property;
        return (
            [
                property.addressLine1,
                property.addressLine2,
                property.addressCity,
                [property.addressState, property.addressPostcode]
                    .filter(Boolean)
                    .join(" "),
            ]
                .filter(Boolean)
                .join(", ") || null
        );
    }
    return null;
}
