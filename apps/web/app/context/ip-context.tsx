"use client";

import { type ReactElement, type ReactNode, use, useMemo } from "react";
import { type ArcjetIpDetailsProps, RemoteIpContext } from "./ip-context-value";

type RemoteIpContextProps = ArcjetIpDetailsProps & {
    children: ReactNode;
};

/**
 * Publishes the projected request IP details to components rendered below the provider.
 *
 * @param props - The serializable request details and child components.
 *
 * @returns The child tree with its request IP context.
 */
export const RemoteIpProvider = ({
    children,
    latitude,
    longitude,
    accuracyRadius,
    timezone,
    postalCode,
    city,
    region,
    country,
    countryName,
    continent,
    continentName,
    asn,
    asnName,
    asnDomain,
    asnType,
    asnCountry,
    service,
    isHosting,
    isVpn,
    isProxy,
    isTor,
    isRelay,
    ip_address,
}: RemoteIpContextProps): ReactElement => {
    // Keep the context stable while the individual request details stay the same
    const value = useMemo(
        () => ({
            latitude,
            longitude,
            accuracyRadius,
            timezone,
            postalCode,
            city,
            region,
            country,
            countryName,
            continent,
            continentName,
            asn,
            asnName,
            asnDomain,
            asnType,
            asnCountry,
            service,
            isHosting,
            isVpn,
            isProxy,
            isTor,
            isRelay,
            ip_address,
        }),
        [
            latitude,
            longitude,
            accuracyRadius,
            timezone,
            postalCode,
            city,
            region,
            country,
            countryName,
            continent,
            continentName,
            asn,
            asnName,
            asnDomain,
            asnType,
            asnCountry,
            service,
            isHosting,
            isVpn,
            isProxy,
            isTor,
            isRelay,
            ip_address,
        ],
    );

    return (
        <RemoteIpContext.Provider value={value}>
            {children}
        </RemoteIpContext.Provider>
    );
};

export const useRemoteIp = (): ArcjetIpDetailsProps => {
    const context = use(RemoteIpContext);
    if (!context)
        throw new Error("useRemoteIp must be used within RemoteIpProvider");

    return context;
};
