"use client";

import {
    type AnchorHTMLAttributes,
    type ComponentType,
    createContext,
    type ReactElement,
    type ReactNode,
    type Ref,
    use,
} from "react";

export type LinkComponentProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
    /**
     * @deprecated Use `href` instead. The `to` prop is a routing-framework concept
     * (e.g. React Router) that does not belong on a presentational component.
     *
     * If your application uses a client-side router, configure the `LinkProvider`
     * with a wrapper component that maps `href` to your router's navigation prop:
     *
     * ```tsx
     * const AppLink = ({ href, ref, ...rest }) => (
     *   <ReactRouterLink ref={ref} to={href} {...rest} />
     * );
     *
     * <LinkProvider component={AppLink}>
     *   <App />
     * </LinkProvider>
     * ```
     */
    to?: string;
};

const DefaultLinkComponent = ({
    to,
    href,
    children,
    ref,
    ...rest
}: LinkComponentProps & { ref?: Ref<HTMLAnchorElement> }): ReactElement => {
    return (
        <a ref={ref} href={href ?? to ?? undefined} {...rest}>
            {children}
        </a>
    );
};

type ForwardLinkComponent = ComponentType<
    LinkComponentProps & { ref?: Ref<HTMLAnchorElement> }
>;

const LinkComponentContext =
    createContext<ForwardLinkComponent>(DefaultLinkComponent);

/** Returns the routing adapter supplied by the closest link provider. */
export const useLinkComponent = (): ForwardLinkComponent =>
    use(LinkComponentContext);

/**
 * Provides a custom link component for all Kumo Link instances in the tree.
 *
 * Use this to integrate framework-specific routing (React Router, Next.js, etc.)
 * while keeping Kumo's Link component framework-agnostic.
 *
 * Your custom component receives standard anchor props (including `href`) and
 * is responsible for bridging to your router's API:
 *
 * @example React Router integration
 * ```tsx
 * import { Link as ReactRouterLink } from "react-router-dom";
 *
 * const AppLink = ({
 *   href,
 *   ref,
 *   ...rest
 * }: LinkComponentProps & { ref?: React.Ref<HTMLAnchorElement> }) => (
 *     <ReactRouterLink ref={ref} to={href ?? ""} {...rest} />
 * );
 *
 * <LinkProvider component={AppLink}>
 *   <App />
 * </LinkProvider>
 * ```
 *
 * @example Next.js integration
 * ```tsx
 * import NextLink from "next/link";
 *
 * const AppLink = (props: LinkComponentProps & { ref?: React.Ref<HTMLAnchorElement> }) => (
 *   <NextLink {...props} />
 * );
 *
 * <LinkProvider component={AppLink}>
 *   <App />
 * </LinkProvider>
 * ```
 */
export const LinkProvider = ({
    component,
    children,
}: {
    component?: ForwardLinkComponent;
    children: ReactNode;
}): ReactElement => {
    return (
        <LinkComponentContext.Provider
            value={component ?? DefaultLinkComponent}
        >
            {children}
        </LinkComponentContext.Provider>
    );
};
