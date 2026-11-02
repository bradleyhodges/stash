import { expect, it, vi } from "vitest";

import { AuthenticatedLayout } from "../../app/components/layout";

const config = vi.hoisted(() => vi.fn());
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: config,
}));
vi.mock("@repo/design-system/components/kumo/components/sidebar", () => ({
    Sidebar: () => null,
    SidebarHeader: () => null,
    SidebarProvider: () => null,
    SidebarTrigger: () => null,
}));
vi.mock("@/app/context/breadcrumbs/provider", () => ({
    BreadcrumbProvider: () => null,
}));
vi.mock("@/app/components/layout/header/breadcrumbs", () => ({
    HeaderBreadcrumbs: () => null,
}));
vi.mock("@/app/components/layout/header/notifications", () => ({
    HeaderNotifications: () => null,
}));
vi.mock("@/app/components/layout/header/user", () => ({
    HeaderUser: () => null,
}));
vi.mock("@/app/components/layout/sidebar/navigation", () => ({
    SidebarNavigation: () => null,
}));
vi.mock("@/app/components/layout/sidebar/sidebar-state", () => ({
    SidebarState: () => null,
}));

it.each([true, false])(
    "only publishes the Brandfetch client ID while enabled=%s",
    async (enabled) => {
        const saved = {
            is_brandfetch_api_enabled: enabled,
            brandfetch_client_id: "saved-public-client",
            brandfetch_api_key: "private-key-fixture",
            instance_name: "Fixture",
            currency: "NZD",
            get stash_pro_product_key(): string {
                throw new Error(
                    "Branding must not read the legacy product key",
                );
            },
            date_format: "MM/DD/YYYY",
            time_format: "HH:mm",
        };
        config.mockResolvedValue(saved);
        const layout = await AuthenticatedLayout({ children: null });
        expect(layout.props.value).toEqual({
            brandfetchClientId: enabled ? "saved-public-client" : "",
            instanceName: "Fixture",
            currency: "NZD",
            dateFormat: "MM/DD/YYYY",
            timeFormat: "HH:mm",
        });
        expect(saved.brandfetch_client_id).toBe("saved-public-client");
        expect(JSON.stringify(layout.props.value)).not.toContain(
            "private-key-fixture",
        );
    },
);
