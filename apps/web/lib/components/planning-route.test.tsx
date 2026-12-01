import { expect, it, vi } from "vitest";

import Page from "../../app/(routes)/(authenticated)/planning/page";
import { PlanningPage } from "../../app/components/wealth/planning/planning-page";

vi.mock("@repo/seo/metadata", () => ({
    createPrivateMetadata: vi.fn(() => ({})),
}));
vi.mock("@/app/components/wealth/planning/planning-page", () => ({
    PlanningPage: () => null,
}));

it("delegates the planning route to the planning workspace", () => {
    expect(Page().type).toBe(PlanningPage);
});
