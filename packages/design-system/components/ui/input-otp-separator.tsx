"use client";

import { IconMinus } from "@tabler/icons-react";
import * as React from "react";

function InputOTPSeparator({ ...props }: React.ComponentProps<"div">) {
    return (
        <div data-slot="input-otp-separator" aria-hidden="true" {...props}>
            <IconMinus aria-hidden="true" />
        </div>
    );
}

export { InputOTPSeparator };
