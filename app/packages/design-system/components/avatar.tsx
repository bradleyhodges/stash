import { sfPersonCropCircle } from "@bradleyhodges/sfsymbols";
import { SFIcon } from "@bradleyhodges/sfsymbols-react";
import { avatarColors } from "@bradleyhodges/swiss/colors";
import {
    Avatar as AvatarComponent,
    AvatarFallback,
    AvatarImage,
} from "@repo/design-system/components/ui/avatar";
import { font } from "@repo/design-system/fonts";
import { cn } from "cnfast";
import { cache } from "react";

const AvatarSize = {
    xs: "size-4 text-[9px] leading-[9px]",
    sm: "size-7 text-[11px] leading-[11px]",
    md: "size-9 text-[13px] leading-[13px]",
    lg: "size-12 text-[15px] leading-[15px]",
    xl: "size-16 text-[19px] leading-[19px]",
    "2xl": "size-22 text-[28px] leading-[28px]",
    "5xl": "size-32 text-[42px] leading-[42px]",
};

export type AvatarProps = {
    name?: string;
    image?: string;
    className?: string;
    size?: keyof typeof AvatarSize;
    boldColours?: boolean;
};

export const Avatar = cache(
    ({
        name,
        image,
        className,
        size = "md",
        boldColours = false,
    }: AvatarProps) => {
        // Get a unique background and text color for the avatar for the person
        // based on their name to use as the avatar fallback
        const avatarColours = avatarColors(
            name ?? (Math.random() + 1).toString(36).substring(7),
        );

        // If the name is already just two characters, then we can use it as is
        const initials = name
            ? name?.split(" ").length === 1
                ? name
                : name?.split(" ")[0]?.[0] + name?.split(" ")[1]?.[0]
            : null;

        return (
            <AvatarComponent
                className={cn(
                    "flex select-none items-center justify-center overflow-hidden rounded-full border border-slate-100 font-semibold shadow-md shadow-slate-950/10",
                    font.EuclidCircularB.className,
                    AvatarSize[size],
                    className,
                )}
            >
                {image && (
                    <AvatarImage
                        src={image}
                        className="object-cover object-center"
                    />
                )}
                <AvatarFallback
                    style={{
                        backgroundColor: boldColours
                            ? avatarColours.text
                            : avatarColours.background,
                        color: boldColours ? "#ffffff" : avatarColours.text,
                    }}
                    className="[font-size:inherit]!"
                >
                    <span className={cn(!boldColours && "opacity-80")}>
                        {initials ? (
                            initials
                        ) : (
                            <SFIcon
                                icon={sfPersonCropCircle}
                                className="size-4"
                                aria-hidden="true"
                            />
                        )}
                    </span>
                </AvatarFallback>
            </AvatarComponent>
        );
    },
);
