"use client";

import RedbarkIconWhite from "@repo/design-system/branding/redbark/icon@white.svg";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconExternalLink } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";

const TARGET_URL = "https://app.redbark.com/connections";

export const AddNewAccount = () => {
    return (
        <Link
            href={TARGET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="group"
        >
            <Button
                variant="primary"
                className="justify-center gap-0 pl-4 text-center"
            >
                <Image
                    src={RedbarkIconWhite}
                    aria-hidden={true}
                    alt="Redbark"
                    width={16}
                    height={16}
                    className="mr-2 size-4"
                />
                <span>Connect more</span>
                <div className="flex h-4 w-0 items-center justify-center overflow-hidden opacity-0 transition-all duration-150 group-hover:ml-1 group-hover:w-4 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100">
                    <IconExternalLink
                        className="size-4! shrink-0 grow-0"
                        stroke={3}
                    />
                </div>
            </Button>
        </Link>
    );
};
