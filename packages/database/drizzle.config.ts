import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env", quiet: true });
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

export default defineConfig({
    dialect: "postgresql",
    schema: "./drizzle/schema.ts",
    out: "./drizzle",
    schemaFilter: ["stash"],
    introspect: { casing: "preserve" },
    dbCredentials: { url: process.env.DATABASE_URL },
});
