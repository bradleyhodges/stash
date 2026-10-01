/** Sidebar variant definitions mapping layout, collapse, and side options. */
export const KUMO_SIDEBAR_VARIANTS = {
    variant: {
        sidebar: {
            classes: "",
            description: "Standard sidebar with border separator",
        },
        floating: {
            classes: "",
            description: "Floating sidebar with shadow and rounded corners",
        },
        inset: {
            classes: "",
            description: "Inset sidebar within the content area",
        },
    },
    collapsible: {
        icon: {
            classes: "",
            description: "Collapses to show icons only",
        },
        offcanvas: {
            classes: "",
            description: "Slides off screen when collapsed",
        },
        none: {
            classes: "",
            description: "Cannot be collapsed",
        },
    },
    side: {
        left: {
            classes: "",
            description: "Left-aligned sidebar",
        },
        right: {
            classes: "",
            description: "Right-aligned sidebar",
        },
    },
} as const;

export const KUMO_SIDEBAR_DEFAULT_VARIANTS = {
    variant: "sidebar",
    collapsible: "icon",
    side: "left",
} as const;

export const KUMO_SIDEBAR_STYLING = {
    width: {
        expanded: "16rem",
        icon: "3rem",
    },
    mobile: {
        breakpoint: 768,
    },
} as const;

export type SidebarSide = "left" | "right";
export type SidebarVariant = "sidebar" | "floating" | "inset";
export type SidebarCollapsible = "icon" | "offcanvas" | "none";
