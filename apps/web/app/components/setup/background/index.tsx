import { MeshGradient } from "./gradient";
import { Grid01 } from "./grid";

export const SetupBackground = () => {
    return (
        <div className="absolute inset-0 top-0 left-0 size-full min-h-svh min-w-svw">
            <MeshGradient className="-z-1 opacity-40" />

            <div className="absolute top-0 right-0 -z-2 w-full max-w-62.5 xl:max-w-[20vw] rtl:right-auto rtl:left-0 rtl:-scale-x-100">
                <Grid01 fillOpacity={0.4} />
            </div>

            <div className="absolute bottom-0 left-0 -z-2 w-full max-w-62.5 rotate-180 xl:max-w-[20vw] rtl:right-0 rtl:left-auto rtl:-scale-x-100">
                <Grid01 fillOpacity={0.4} />
            </div>
        </div>
    );
};
