"use client";

import type React from "react";
import { use, useMemo } from "react";

import { type ArcjetIpDetailsProps, RemoteIpContext } from "./ip-context-value";

type RemoteIpContextProps = ArcjetIpDetailsProps & {
    children: React.ReactNode;
};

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
}: RemoteIpContextProps) => {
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

export const useRemoteIp = () => {
    const context = use(RemoteIpContext);
    if (!context)
        throw new Error("useRemoteIp must be used within RemoteIpProvider");

    return context;
};
