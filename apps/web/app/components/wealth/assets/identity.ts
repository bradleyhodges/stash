import type { Asset } from "@/lib/wealth/types";
import { OTHER_ASSET_LABELS } from "./metal-value";

const QUANTITY_FORMATTER = new Intl.NumberFormat("en-AU", {
    maximumFractionDigits: 6,
});

/** Recognisable identity in the list without exposing VINs or lengthy optional details. */
export const assetIdentity = (asset: Asset): string | null => {
    if (asset.kind === "other" && asset.other && asset.other.type !== "other") {
        const quantity = asset.other.quantityGrams;

        return [
            OTHER_ASSET_LABELS[asset.other.type],
            quantity === null
                ? null
                : `${QUANTITY_FORMATTER.format(quantity)} g`,
        ]
            .filter(Boolean)
            .join(" · ");
    }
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
};
