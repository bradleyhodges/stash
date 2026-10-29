import { config } from "dotenv";

import { bootstrapAdministrator } from "../../auth/bootstrap";
import { DomainError } from "../query";
import { closeDatabase } from "../transaction";

async function main() {
    config({ path: ".env", quiet: true });
    if (process.env.MIGRATION_DATABASE_URL) {
        process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL;
    }
    try {
        await bootstrapAdministrator({
            username: process.env.STASH_ADMIN_USERNAME,
            email: process.env.STASH_ADMIN_EMAIL,
            password: process.env.STASH_ADMIN_PASSWORD,
            country: process.env.STASH_COUNTRY,
            region: process.env.STASH_REGION ?? "",
        });
        console.log(
            "Administrator created. Sign in using the supplied username and password.",
        );
    } catch (error) {
        console.error(
            error instanceof DomainError
                ? error.message
                : "Administrator creation failed; no account changes were committed",
        );
        process.exitCode = 1;
    } finally {
        delete process.env.STASH_ADMIN_PASSWORD;
        await closeDatabase();
    }
}
void main();
