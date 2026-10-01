import { keys as env } from "./keys";
import type { PrismaConfig } from "prisma";

export default {
    schema: "prisma/schema.prisma",
    migrations: {
        path: "prisma/migrations",
    },
    datasource: {
        url: env().DATABASE_URL,
    },
} satisfies PrismaConfig;