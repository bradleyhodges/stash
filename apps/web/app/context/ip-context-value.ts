import type { ArcjetIpDetails } from "@repo/security";
import { createContext } from "react";

export type ArcjetIpDetailsProps = Pick<
    ArcjetIpDetails,
    | "latitude"
    | "longitude"
    | "accuracyRadius"
    | "timezone"
    | "postalCode"
    | "city"
    | "region"
    | "country"
    | "countryName"
    | "continent"
    | "continentName"
    | "asn"
    | "asnName"
    | "asnDomain"
    | "asnType"
    | "asnCountry"
    | "service"
> & {
    isHosting: boolean | undefined;
    isVpn: boolean | undefined;
    isProxy: boolean | undefined;
    isTor: boolean | undefined;
    isRelay: boolean | undefined;
    ip_address: string | undefined;
};

export const RemoteIpContext = createContext<ArcjetIpDetailsProps>({
    latitude: undefined,
    longitude: undefined,
    accuracyRadius: undefined,
    timezone: undefined,
    postalCode: undefined,
    city: undefined,
    region: undefined,
    country: undefined,
    countryName: undefined,
    continent: undefined,
    continentName: undefined,
    asn: undefined,
    asnName: undefined,
    asnDomain: undefined,
    asnType: undefined,
    asnCountry: undefined,
    service: undefined,
    isHosting: undefined,
    isVpn: undefined,
    isProxy: undefined,
    isTor: undefined,
    isRelay: undefined,
    ip_address: undefined,
});
