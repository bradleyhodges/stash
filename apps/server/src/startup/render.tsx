import { renderToStaticMarkup } from "react-dom/server";

import { startupContent } from "./content";
import { StartupPage } from "./page";

interface StartupAssets {
    styles: string;
    script: string;
    favicon: string;
}

/** Render repository-owned assets once at build time, without hydration or external requests. */
export const renderStartup = ({
    styles,
    script,
    favicon,
}: StartupAssets): string =>
    `<!doctype html>${renderToStaticMarkup(
        <html lang="en">
            <head>
                <meta charSet="utf-8" />
                <meta
                    name="viewport"
                    content="width=device-width, initial-scale=1"
                />
                <meta name="robots" content="noindex, nofollow" />
                <meta name="color-scheme" content="light dark" />
                <title>{startupContent.title}</title>
                <link
                    rel="icon"
                    href={`data:image/svg+xml;base64,${favicon}`}
                />
                {/* These are compiled local assets, never request or database content. */}
                {/* biome-ignore lint/security/noDangerouslySetInnerHtml: trusted CSS with an exact CSP hash */}
                <style dangerouslySetInnerHTML={{ __html: styles }} />
            </head>
            <body>
                <StartupPage />
                {/* biome-ignore lint/security/noDangerouslySetInnerHtml: trusted compiled script with an exact CSP hash */}
                <script dangerouslySetInnerHTML={{ __html: script }} />
            </body>
        </html>,
    )}`;
