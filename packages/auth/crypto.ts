import crypto from "node:crypto";

/**
 * Hashes a plain text password using a random salt.
 *
 * @param {string} password - The plain text password
 * @returns {Promise<string>} A single string containing the salt and the hash combined
 */
export const hashPassword = async (password: string): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
        // 1. Generate a secure, random 16-byte salt
        const salt = crypto.randomBytes(16).toString("hex");

        // 2. Hash the password with the salt (Key length: 64 bytes)
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) return reject(err);

            // 3. Combine salt and hash into one string to store in the database
            resolve(`${salt}:${derivedKey.toString("hex")}`);
        });
    });
};

/**
 * Verifies a plain text password against a stored combined hash.
 *
 * @param {string} password - The plain text password to check
 * @param {string} storedHash - The salt:hash string from the database
 * @returns {Promise<boolean>} True if valid, false otherwise
 */
export const verifyPassword = async (
    password: string,
    storedHash: string,
): Promise<boolean> => {
    const [salt, originalHash, extra] = storedHash.split(":", 3);
    // Reject missing or corrupt records before decoding hex, which otherwise truncates invalid input.
    if (
        !salt ||
        originalHash?.length !== 128 ||
        extra !== undefined ||
        !/^[\da-f]+$/i.test(originalHash)
    ) {
        return false;
    }
    const expectedKey = Buffer.from(originalHash, "hex");
    const derivedKey = await new Promise<Buffer>((resolve, reject) => {
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) return reject(err);
            resolve(derivedKey);
        });
    });

    return crypto.timingSafeEqual(expectedKey, derivedKey);
};
