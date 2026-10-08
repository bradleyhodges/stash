import {
    Map as MapComponent,
    MapMarker,
    MarkerContent,
    MarkerPopup,
    MarkerTooltip,
} from "@repo/design-system/components/ui/map";
import type { Employee } from "@/app/utils/getEmployeeFromId";

export const SiteMap = ({
    Site,
    className,
}: {
    Site: Employee["Site"];
    className?: string;
}) => {
    const siteLocation = Site.AddressLatLong.split(",");
    const siteLocationLng = parseFloat(siteLocation[1]);
    const siteLocationLat = parseFloat(siteLocation[0]);

    return (
        <MapComponent
            center={[siteLocationLng, siteLocationLat]}
            zoom={3}
            styles={{
                light: "https://tiles.openfreemap.org/styles/liberty",
                dark: "https://tiles.openfreemap.org/styles/liberty",
            }}
            className={className}
        >
            <MapMarker longitude={siteLocationLng} latitude={siteLocationLat}>
                <MarkerContent>
                    <div className="size-4 rounded-full border-2 border-white bg-primary shadow-lg" />
                </MarkerContent>
                <MarkerTooltip>{Site.Description}</MarkerTooltip>
                <MarkerPopup>
                    <div className="space-y-1">
                        <p className="font-medium text-foreground">
                            {Site.Description}
                        </p>
                        <p className="text-muted-foreground text-xs">
                            {siteLocationLat.toFixed(4)},{" "}
                            {siteLocationLng.toFixed(4)}
                        </p>
                    </div>
                </MarkerPopup>
            </MapMarker>
        </MapComponent>
    );
};
