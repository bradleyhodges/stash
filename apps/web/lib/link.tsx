import { sfArrowUpRight } from "@bradleyhodges/sfsymbols";
import { SFIcon } from "@bradleyhodges/sfsymbols-react";
import { cn } from "cnfast";
import NextLink from "next/link";
import { formatUrl } from "url-lib";

type LinkProps = React.ComponentProps<typeof NextLink> & {
    className?: string;
    utm_medium?: string;
    utm_campaign?: string | undefined;
    hideArrow?: boolean;
    forceArrow?: boolean;
    hideUnderline?: boolean;
    naked?: boolean;
};

export const Link = ({
    children,
    hideArrow = false,
    hideUnderline = false,
    forceArrow = false,
    className,
    utm_medium,
    utm_campaign,
    naked = false,
    ...props
}: LinkProps) => {
    // Determine if the link is internal or external
    const isInternal =
        typeof props.href === "string" &&
        (props.href.startsWith("/") ||
            props.href.startsWith("#") ||
            props.href.startsWith("https://aura.lan.creditcorp.com.au"));

    // If the link is external, format the link to add referral/campaign information for the destination website
    const formattedLink = isInternal
        ? props.href
        : formatUrl(props.href.toString(), {
              utm_source: "aura.lan.creditcorp.com.au",
              utm_medium: utm_medium || "referral",
              ...(utm_campaign && { utm_campaign }),
          });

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
                          "group inline! wrap-break-word items-center gap-1 font-bold text-primary",
                          className,
                      )
                    : cn(className)
            }
            target={target}
        >
            {children}
            {(!isInternal && !hideArrow) ||
                (forceArrow && (
                    <SFIcon
                        icon={sfArrowUpRight}
                        className="mx-1 inline-block size-[.45em] fill-current align-super leading-none transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        weight={1.5}
                    />
                ))}
        </NextLink>
    );
};

export default Link;
