import type * as React from "react";

import { cn } from "../lib/utils";
import { Progress as BaseProgress } from "./ui/progress";

export {
    ProgressIndicator,
    ProgressLabel,
    ProgressTrack,
    ProgressValue,
} from "./ui/progress";

export const Progress = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseProgress>) => {
    return (
        <BaseProgress
            className={cn(
                "w-full overflow-hidden rounded-full **:data-[slot='progress-indicator']:h-[inherit] **:data-[slot='progress-track']:h-[inherit]",
                className,
            )}
            {...props}
        />
    );
};
