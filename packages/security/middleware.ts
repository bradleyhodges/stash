import {
    defaults,
    type NoseconeOptions,
    withVercelToolbar,
} from "@nosecone/next";

export { createMiddleware as noseconeMiddleware } from "@nosecone/next";
export { NOSECONE_OPTIONS as noseconeOptions };

const NOSECONE_OPTIONS: NoseconeOptions = {
    ...defaults,
    // Content Security Policy (CSP) is disabled by default because the values
    // depend on which Next Forge features are enabled
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: {
        policy: ["no-referrer-when-downgrade"],
    },
};

const _NOSECONE_OPTIONS_WITH_TOOLBAR: NoseconeOptions =
    withVercelToolbar(NOSECONE_OPTIONS);
