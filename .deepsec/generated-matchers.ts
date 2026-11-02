import { compileDeclarativeMatchers, type DeepsecPlugin } from "deepsec/config";

const specs = [
    {
        version: 1,
        slug: "authjs-handler-reexport",
        description:
            "Detects the Auth.js catch-all endpoint through its direct Next.js GET and POST handler re-export.",
        noiseTier: "precise",
        filePatterns: ["apps/web/app/api/auth/**/route.ts"],
        patterns: [
            {
                source: "^export\\s+const\\s*\\{\\s*GET\\s*,\\s*POST\\s*\\}\\s*=\\s*handlers\\s*;?\\s*$",
                flags: "m",
                label: "Auth.js GET and POST handler re-export",
            },
        ],
        examples: ["export const { GET, POST } = handlers;"],
        closesSurfaceIds: ["nextjs-auth-endpoint"],
    },
    {
        version: 1,
        slug: "nextjs-admin-route-method",
        description:
            "Detects HTTP method handlers registered by Next.js route files in the administrative API subtree.",
        noiseTier: "precise",
        filePatterns: ["apps/web/app/api/admin/**/route.ts"],
        patterns: [
            {
                source: "^export\\s+(?:async\\s+)?function\\s+(?:GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\\s*\\(",
                flags: "m",
                label: "Exported Next.js admin route method",
            },
        ],
        examples: ["export async function GET() {"],
        closesSurfaceIds: ["admin-settings-http"],
    },
    {
        version: 1,
        slug: "nextjs-root-not-found-boundary",
        description:
            "Detects the default export that registers the root App Router not-found rendering boundary.",
        noiseTier: "precise",
        filePatterns: ["apps/web/app/not-found.tsx"],
        patterns: [
            {
                source: "^export\\s+default\\b",
                flags: "m",
                label: "Next.js not-found boundary default export",
            },
        ],
        examples: ["export default function NotFound() {"],
        closesSurfaceIds: ["nextjs-rendering-boundaries"],
    },
    {
        version: 1,
        slug: "root-package-script-registry",
        description:
            "Detects the root package script registry that exposes the repository's pnpm and Turbo CLI commands.",
        noiseTier: "precise",
        filePatterns: ["package.json"],
        patterns: [
            {
                source: '^\\s*"scripts"\\s*:\\s*\\{',
                flags: "m",
                label: "Root package script registry",
            },
        ],
        examples: ['  "scripts": {'],
        closesSurfaceIds: ["repository-cli"],
    },
    {
        version: 1,
        slug: "nextjs-admin-settings-handler",
        description:
            "Detects Next.js App Router HTTP method exports for the administrative settings endpoint.",
        noiseTier: "precise",
        filePatterns: ["apps/web/app/api/admin/settings/route.ts"],
        patterns: [
            {
                source: "^export\\s+(?:async\\s+function\\s+(?:GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\\s*\\(|const\\s+(?:GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\\s*=)",
                flags: "m",
                label: "Next.js admin settings route handler",
            },
        ],
        examples: ["export async function GET(", "export const PATCH ="],
        closesSurfaceIds: ["admin-settings-http"],
    },
];

export const generatedMatchersPlugin: DeepsecPlugin = {
    name: "deepsec-generated-matchers",
    matchers: compileDeclarativeMatchers(specs),
};
