import crypto from "node:crypto";

const SALT_LENGTH_BYTES = 16;
const KEY_LENGTH_BYTES = 64;

/**
 * Hash a password with scrypt and a fresh random salt.
 *
 * @param password - The unmodified password as entered by the user.
 *
 * @returns The hexadecimal salt and derived key separated by a colon.
 *
 * @throws {Error} If the runtime cannot generate a salt or derive the key.
 */
export const hashPassword = async (password: string): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
        const salt = crypto.randomBytes(SALT_LENGTH_BYTES).toString("hex");

        // Supply the encoded salt to match the format required for verification
        crypto.scrypt(password, salt, KEY_LENGTH_BYTES, (err, derivedKey) => {
            if (err) return reject(err);

            resolve(`${salt}:${derivedKey.toString("hex")}`);
        });
    });
};

/**
 * Verify a password against its stored salt and scrypt hash.
 *
 * @param password - The unmodified password to verify.
 * @param storedHash - The salt and derived key from the account row.
 *
 * @returns Whether the stored hash is well formed and matches the password.
 *
 * @throws {Error} If the runtime fails to derive the candidate key.
 */
export const verifyPassword = async (
    password: string,
    storedHash: string,
): Promise<boolean> => {
    const [salt, originalHash, extra] = storedHash.split(":", 3);

    // Reject malformed records before decoding hex, which can truncate invalid input
    if (
        !salt ||
        originalHash?.length !== KEY_LENGTH_BYTES * 2 ||
        extra !== undefined ||
        !/^[\da-f]+$/i.test(originalHash)
    )
        return false;

    // Compare fixed-length bytes without leaking the matching prefix through timing
    const expectedKey = Buffer.from(originalHash, "hex");
    const derivedKey = await new Promise<Buffer>((resolve, reject) => {
        crypto.scrypt(password, salt, KEY_LENGTH_BYTES, (err, derivedKey) => {
            if (err) return reject(err);
            resolve(derivedKey);
        });
    });

    return crypto.timingSafeEqual(expectedKey, derivedKey);
};
