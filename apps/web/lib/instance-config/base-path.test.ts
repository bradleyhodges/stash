import { expect, it } from "vitest";

import { BASE_PATH, BASE_URL } from "../basePath";

it("can evaluate during server rendering without browser globals or Vite", () => {
    expect(BASE_PATH).toBe("");
    expect(BASE_URL).toBe("/");
});
