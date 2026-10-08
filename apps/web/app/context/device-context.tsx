"use client";

import type { DetectResult } from "node-device-detector";
import DeviceHelper from "node-device-detector/helper";
import type React from "react";
import { use, useMemo } from "react";
import { DeviceContext, type DeviceContextType } from "./device-context-value";

export const DeviceProvider = ({
    children,
    device,
}: {
    children: React.ReactNode;
    device: DetectResult;
}) => {
    const value = useMemo<DeviceContextType>(
        () => ({
            ...device,
            ...computeHelperValues(device),
        }),
        [device],
    );

    return (
        <DeviceContext.Provider value={value}>
            {children}
        </DeviceContext.Provider>
    );
};

const computeHelperValues = (device: DetectResult) => {
    return {
        isMobile: DeviceHelper.isMobile(device),
        isSmartphone: DeviceHelper.isSmartphone(device),
        isTablet: DeviceHelper.isTablet(device),
        isDesktop: DeviceHelper.isDesktop(device),
    };
};

export const useDeviceContext = () => {
    const context = use(DeviceContext);
    if (!context)
        throw new Error("useDeviceContext must be used within DeviceProvider");
    return context;
};
