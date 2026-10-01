import { type Prisma, PrismaClient } from "./src/generated/prisma/client";
import process from "node:process";
import { keys as env } from "./keys";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma = globalForPrisma.prisma || new PrismaClient({
    adapter: new PrismaPg({ connectionString: env().DATABASE_URL })
});

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type { Prisma as Database };
