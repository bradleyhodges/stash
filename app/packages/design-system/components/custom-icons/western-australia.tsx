import { cn } from "cnfast";
import type { SVGProps } from "react";

const WesternAustraliaIcon = ({
    className,
    ...props
}: SVGProps<SVGSVGElement>) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 14.95 22.05"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn("lucide text-current", className)}
        aria-hidden={true}
        {...props}
    >
        <path d="M13.09,1.74c0.38-0.47-0.05-0.7-0.45-0.74-0.180.36-0.430.41-0.750.11-0.090.64-0.780.44-0.90.94-0.190.42-0.190.42-0.690.340.59,1.99-1.13,1.33-1.33,1.15-0.640.46-0.970.99-0.59,1.48-0.810.45-0.8,1.67-1.91,1.77-0.430.08-0.930.04-1.230.47-0.55-0.06-0.920.68-1.540.36-0.830.4-1.8,1.16-2.21,1.97-0.1-0.09-0.12-0.26-0.25-0.36-0.170.17-0.290.33-0.230.620.07,1.3-0.08,2.070.79,3.17-0.230.13-0.370.31-0.490.510.81,1.81,2.04,3.65,2.16,5.7-0.260.62-0.760.69-0.18,1.360.77-0.05,1.820.97,2.50.090.05-0.390.49-0.260.68-0.380.2-0.130.18-0.520.59-0.510.55-0.1,1.150.02,1.67-0.030.21-0.260.39-0.110.560.030.59-0.10.66-0.630.93-1.030.82-0.59,3.13-0.71,3.71-1.06l-0.06-15.83c0.17-0.31-0.27-0.73-0.6-0.39" />
    </svg>
);

WesternAustraliaIcon.displayName = "WesternAustraliaIcon";

// Icon alias(es)
const WesternAustralia = WesternAustraliaIcon;

export default WesternAustraliaIcon;
export { WesternAustralia, WesternAustraliaIcon };
