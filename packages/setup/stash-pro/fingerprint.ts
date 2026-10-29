import { execSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";

interface HardwareSpecs {
    uuid: string | null;
    machineId: string | null;
    cpuModel: string;
    macAddresses: string[];
}

/**
 * Safely reads a file synchronously, returning null if it doesn't exist or is inaccessible.
 */
const safeReadFile = (filePath: string): string | null => {
    try {
        if (fs.existsSync(filePath))
            return fs.readFileSync(filePath, "utf8").trim();
    } catch {
        // Fail silently to allow fallback mechanisms to run
    }

    return null;
};

/**
 * Gathers all non-internal, valid MAC addresses sorted deterministically.
 */
const getMacAddresses = (): string[] => {
    const interfaces = os.networkInterfaces();
    const macs: string[] = [];

    for (const interfaceName of Object.keys(interfaces)) {
        const networkInterface = interfaces[interfaceName];
        if (!networkInterface) continue;

        for (const net of networkInterface) {
            // Filter out loopback, internal, and empty MACs
            if (!net.internal && net.mac && net.mac !== "00:00:00:00:00:00") {
                macs.push(net.mac.toLowerCase());
            }
        }
    }

    // Sort to ensure the fingerprint remains identical regardless of interface order
    return macs.sort();
};

/**
 * Gets CPU info to anchor the fingerprint to the host silicons.
 */
const getCpuModel = (): string => {
    const cpus = os.cpus();
    if (cpus && cpus.length > 0) return cpus[0].model.trim();

    return "Unknown CPU Architecture";
};

/**
 * Attempts to resolve the true Host UUID depending on the environment.
 */
const getHostUUID = (): string | null => {
    // 1. Linux Host Check (Via mounted host /sys directory)
    const linuxUuidPaths = [
        "/host/sys/class/dmi/id/product_uuid",
        "/sys/class/dmi/id/product_uuid",
    ];

    for (const path of linuxUuidPaths) {
        const uuid = safeReadFile(path);
        if (uuid && uuid.length > 10) return uuid;
    }

    // 2. Windows Host Check via WSL/Docker Desktop fallback
    // Docker Desktop on Windows runs inside a Linux VM. If inside WSL, we can query powershell.exe directly
    try {
        const isWslOrDockerWin = safeReadFile("/proc/version")
            ?.toLowerCase()
            .includes("microsoft");
        if (isWslOrDockerWin) {
            // Query Windows MachineGUID via PowerShell wrapper if accessible
            const winGuid = execSync(
                'powershell.exe -Command "(Get-ItemProperty -Path Registry::HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography).MachineGuid"',
                { stdio: ["pipe", "pipe", "ignore"], timeout: 1500 },
            )
                .toString()
                .trim();

            if (winGuid && winGuid.length > 10) return winGuid;
        }
    } catch {
        // Windows execution failed or path is locked down
    }

    return null;
};

/**
 * Attempts to resolve a persistent Machine ID.
 */
const getMachineId = (): string | null => {
    const machineIdPaths = [
        "/host/etc/machine-id",
        "/etc/machine-id",
        "/host/var/lib/dbus/machine-id",
        "/var/lib/dbus/machine-id",
    ];

    for (const path of machineIdPaths) {
        const id = safeReadFile(path);
        if (id && id.length > 5) return id;
    }

    return null;
};

/**
 * Generates a stable, unique, hardware-bound cryptographic fingerprint for Stash Pro remote license activation.
 *
 * @example
 * ```typescript
 * const fingerprint = generateHostFingerprint();
 * console.log(fingerprint);
 * ```
 */
export const generateHostFingerprint = (): string => {
    const specs: HardwareSpecs = {
        uuid: getHostUUID(),
        machineId: getMachineId(),
        cpuModel: getCpuModel(),
        macAddresses: getMacAddresses(),
    };

    // Build a deterministic payload string
    // If high-value markers (UUID, MachineId) miss, we anchor heavily onto the CPU + Network setup
    const identityPayload = [
        `UUID:${specs.uuid || "NONE"}`,
        `MID:${specs.machineId || "NONE"}`,
        `CPU:${specs.cpuModel}`,
        `MACS:${specs.macAddresses.join(",")}`,
    ].join("|");

    // Return a SHA-256 hash representing the hardware fingerprint
    return crypto.createHash("sha256").update(identityPayload).digest("hex");
};
