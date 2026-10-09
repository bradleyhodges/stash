"use client";
import { IconBuildingBank } from "@tabler/icons-react";
import Image from "next/image";
import { useState } from "react";

/** Provider images are decorative next to an institution name, with a stable fallback. */
export function BankLogo({ src }: { src?: string | null }) {
    const [failed, setFailed] = useState<string | null>(null);
    let safe = false;
    try {
        const url = new URL(src ?? "");
        safe = url.protocol === "https:" && !url.username && !url.password;
    } catch {
        safe = false;
    }
    return (
        <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-kumo-line bg-white">
            {safe && src && failed !== src ? (
                <Image
                    unoptimized
                    src={src}
                    alt=""
                    width={28}
                    height={28}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-6 object-contain"
                    onError={() => setFailed(src)}
                />
            ) : (
                <IconBuildingBank
                    className="size-4 text-gray-500"
                    aria-hidden="true"
                />
            )}
        </span>
    );
}
