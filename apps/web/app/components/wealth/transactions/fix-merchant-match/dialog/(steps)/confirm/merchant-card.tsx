"use client";

import { IconBuildingStore, IconCheck } from "@tabler/icons-react";
import Image from "next/image";
import { type JSX, useEffect, useState } from "react";
import type { MerchantLogoDraft } from "../../assets";

export const MerchantCard = ({
    name,
    logo,
    success = false,
}: {
    name: string;
    logo?: MerchantLogoDraft | undefined;
    success?: boolean;
}): JSX.Element => {
    const Icon = success ? IconCheck : IconBuildingStore;

    return (
        <div className="flex items-center gap-3 rounded-lg border border-kumo-line bg-kumo-tint p-3 font-medium">
            <div className="relative flex size-8 items-center justify-center overflow-hidden rounded-full">
                {logo && <MerchantCardLogo file={logo.file} />}

                <Icon
                    className="size-4 shrink-0 opacity-50"
                    aria-hidden="true"
                />
            </div>

            <span className="wrap-break-word">{name}</span>
        </div>
    );
};

/** Previews the draft locally without sending it to the Next.js image optimizer. */
const MerchantCardLogo = ({ file }: { file: File }): JSX.Element | null => {
    const [preview, setPreview] = useState<{ file: File; url: string }>();

    // Own the URL for the lifetime of this file in the review card
    useEffect(() => {
        const url = URL.createObjectURL(file);
        setPreview({ file, url });

        return () => URL.revokeObjectURL(url);
    }, [file]);

    if (preview?.file !== file) return null;

    return (
        <Image
            src={preview.url}
            alt={file.name}
            fill
            sizes="40px"
            className="z-5 object-cover"
            unoptimized
        />
    );
};
