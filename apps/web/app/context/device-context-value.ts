import type { DetectResult } from "node-device-detector";
import { createContext } from "react";

export type DeviceContextType = DetectResult & {
    isMobile: boolean;
    isTablet: boolean;
    isDesktop: boolean;
    isSmartphone: boolean;
};

export const DeviceContext = createContext<DeviceContextType | null>(null);
