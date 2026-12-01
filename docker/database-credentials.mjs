import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import {
    chmod,
    link,
    lstat,
    mkdir,
    open,
    rename,
    rm,
    stat,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

class DatabaseCredentialsError extends Error {}

async function hasInitializedDatabase(directory) {
    try {
        if (!(await stat(directory)).isDirectory()) {
            throw new Error("Expected a database directory");
        }
    } catch {
        throw new DatabaseCredentialsError(
            "The PostgreSQL data volume could not be inspected. Check the bootstrap volume mount and permissions.",
        );
    }
    try {
        const marker = await stat(
            join(directory, "18", "docker", "PG_VERSION"),
        );
        if (!marker.isFile()) {
            throw new DatabaseCredentialsError(
                "The PostgreSQL initialization marker is invalid. Check the database volume before restarting.",
            );
        }
        return true;
    } catch (error) {
        if (error.code === "ENOENT") return false;
        if (error instanceof DatabaseCredentialsError) throw error;
        throw new DatabaseCredentialsError(
            "The PostgreSQL data volume could not be inspected. Check the bootstrap volume mount and permissions.",
        );
    }
}

function validatePassword(password, label) {
    if (
        typeof password !== "string" ||
        !password ||
        /[\n\r\0]/.test(password)
    ) {
        throw new DatabaseCredentialsError(
            `The ${label} database password is invalid. Restore the saved secret or provide a password without line breaks or null characters.`,
        );
    }
}

/** Restrict existing secret volumes as well as directories created on first startup. */
async function secureDirectory(directory) {
    const entry = await lstat(directory);
    if (!entry.isDirectory()) throw new Error("Invalid credential directory");
    await chmod(directory, 0o700);
}

async function passwordPlan(
    directory,
    supplied,
    label,
    environmentKey,
    initialized,
) {
    let existing;
    try {
        await secureDirectory(directory);
        const path = join(directory, "password");
        if (!(await lstat(path)).isFile())
            throw new Error("Invalid credential file");
        const file = await open(
            path,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        );
        try {
            if (!(await file.stat()).isFile())
                throw new Error("Invalid credential file");
            await file.chmod(0o600);
            existing = await file.readFile("utf8");
        } finally {
            await file.close();
        }
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw new DatabaseCredentialsError(
                `The saved ${label} database password could not be read. Check the secret volume and permissions.`,
            );
        }
    }
    if (supplied) validatePassword(supplied, label);
    if (existing !== undefined) {
        validatePassword(existing, label);
        if (supplied && supplied !== existing) {
            throw new DatabaseCredentialsError(
                `The supplied ${environmentKey} does not match the stored secret. Keep the existing password or rotate credentials explicitly.`,
            );
        }
        return { directory, password: existing, create: false };
    }
    if (initialized && !supplied) {
        throw new DatabaseCredentialsError(
            `Existing PostgreSQL data was found, but its ${label} secret is missing. Restore the secret volume or supply the existing ${environmentKey} before restarting. No new passwords were saved.`,
        );
    }
    return {
        directory,
        password: supplied || randomBytes(32).toString("hex"),
        create: true,
    };
}

/** Persist directory changes before another container can consume the credentials. */
async function syncDirectory(directory) {
    if (process.platform === "win32") return;
    const file = await open(directory, "r");
    try {
        await file.sync();
    } finally {
        await file.close();
    }
}

/** Publish only a complete credential, preserving existing password files. */
async function publishSecret(directory, name, value, replace) {
    const temporary = join(
        directory,
        `.${name}-${randomBytes(8).toString("hex")}`,
    );
    const destination = join(directory, name);
    const file = await open(temporary, "wx", 0o600);
    try {
        try {
            await file.writeFile(value);
            await file.sync();
        } finally {
            await file.close();
        }
        if (replace) await rename(temporary, destination);
        else await link(temporary, destination);
    } finally {
        await rm(temporary, { force: true });
    }
    await syncDirectory(directory);
}

/** Persist the derived URL using the same durability guarantees as the password. */
async function writeConnectionUrl(directory, username, password) {
    const url = new URL("postgresql://postgres:5432/stash");
    url.username = username;
    url.password = password;
    await publishSecret(directory, "database-url", url.toString(), true);
}

/** Provision distinct durable credentials; a restart must never rotate the database's passwords. */
export async function provisionDatabaseCredentials(
    adminDirectory,
    runtimeDirectory,
    environment = process.env,
    databaseDirectory = "/var/lib/postgresql",
) {
    const initialized = await hasInitializedDatabase(databaseDirectory);
    // Validate both plans before creating either file, especially during an upgrade.
    const plans = await Promise.all([
        passwordPlan(
            adminDirectory,
            environment.POSTGRES_PASSWORD,
            "administrator",
            "POSTGRES_PASSWORD",
            initialized,
        ),
        passwordPlan(
            runtimeDirectory,
            environment.STASH_DB_PASSWORD,
            "runtime",
            "STASH_DB_PASSWORD",
            initialized,
        ),
    ]);
    for (const plan of plans) {
        await mkdir(plan.directory, { recursive: true, mode: 0o700 });
        await secureDirectory(plan.directory);
        await syncDirectory(dirname(plan.directory));
        if (plan.create)
            await publishSecret(
                plan.directory,
                "password",
                plan.password,
                false,
            );
    }
    await writeConnectionUrl(adminDirectory, "stash_admin", plans[0].password);
    await writeConnectionUrl(
        runtimeDirectory,
        "stash_runtime",
        plans[1].password,
    );
}

if (
    process.argv[1] &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        await provisionDatabaseCredentials(
            "/secrets/admin",
            "/secrets/runtime",
        );
    } catch (error) {
        console.error(
            error instanceof DatabaseCredentialsError
                ? `Database credential provisioning failed. ${error.message}`
                : "Database credential provisioning failed. Check persisted secret volumes and permissions; existing passwords were not overwritten.",
        );
        process.exitCode = 1;
    }
}
