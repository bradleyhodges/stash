import { sfArrowUpRight } from "@bradleyhodges/sfsymbols";
import { SFIcon } from "@bradleyhodges/sfsymbols-react";
import { cn } from "cnfast";
import NextLink from "next/link";

type LinkProps = React.ComponentProps<typeof NextLink> & {
    className?: string;
    utm_medium?: string;
    utm_campaign?: string | undefined;
    hideArrow?: boolean;
    forceArrow?: boolean;
    hideUnderline?: boolean;
    naked?: boolean;
};

const stashOrigin = "https://usestash.net";

/** Resolve strings against the Stash website for exact internal-origin comparison. */
const parseLink = (href: string): URL | null => {
    try {
        return new URL(href, stashOrigin);
    } catch {
        return null;
    }
};

/** Render a Next link with referral information and an indicator for external web URLs. */
const Link = ({
    children,
    hideArrow = false,
    hideUnderline = false,
    forceArrow = false,
    className,
    utm_medium,
    utm_campaign,
    naked = false,
    href,
    ...props
}: LinkProps) => {
    const destination = typeof href === "string" ? parseLink(href) : null;
    const isInternal =
        typeof href === "string"
            ? destination?.origin === stashOrigin &&
              !destination.username &&
              !destination.password
            : !href.protocol && !href.host && !href.hostname && !href.slashes;

    // If the link is external, format the link to add referral/campaign information for the destination website
    let formattedLink = href;
    if (
        !isInternal &&
        destination &&
        ["http:", "https:"].includes(destination.protocol)
    ) {
        destination.searchParams.set("utm_source", "usestash.net");
        destination.searchParams.set("utm_medium", utm_medium || "referral");
        if (utm_campaign)
            destination.searchParams.set("utm_campaign", utm_campaign);
        formattedLink = destination.href;
    }

    // If the link is external and a target attribute is not provided, add a target attribute
    let target = props.target;
    if (!props.target && !isInternal) {
        target = "_blank";
    }

    return (
        <NextLink
            {...props}
            href={formattedLink}
            className={
                !naked
                    ? cn(
                          !hideUnderline && "animated-link",
                          "group inline! items-center gap-1 font-bold wrap-break-word text-primary",
                          className,
                      )
                    : cn(className)
            }
            target={target}
        >
            {children}
            {((!isInternal && !hideArrow) || forceArrow) && (
                <SFIcon
                    icon={sfArrowUpRight}
                    className="mx-1 inline-block size-[.45em] fill-current align-super leading-none transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    weight={1.5}
                />
            )}
        </NextLink>
    );
};

export default Link;
