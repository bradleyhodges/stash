import page from "../out/startup/page.json" with { type: "json" };

// Built before dev, tests and production compilation; esbuild embeds these bytes.
export const startupHtml: string = page.html;
export const startupContentSecurityPolicy: string = page.contentSecurityPolicy;
