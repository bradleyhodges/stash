import crypto from 'node:crypto';

/**
 * Hashes a plain text password using a random salt.
 * 
 * @param {string} password - The plain text password
 * @returns {Promise<string>} A single string containing the salt and the hash combined
 */
export const hashPassword = async (password: string) => {
    return new Promise((resolve, reject) => {
        // 1. Generate a secure, random 16-byte salt
        const salt = crypto.randomBytes(16).toString('hex');

        // 2. Hash the password with the salt (Key length: 64 bytes)
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) reject(err);
            
            // 3. Combine salt and hash into one string to store in the database
            resolve(`${salt}:${derivedKey.toString('hex')}`);
        });
    });
}

/**
 * Verifies a plain text password against a stored combined hash.
 * 
 * @param {string} password - The plain text password to check
 * @param {string} storedHash - The salt:hash string from the database
 * @returns {Promise<boolean>} True if valid, false otherwise
 */
export const verifyPassword = async (password: string, storedHash: string) => {
    return new Promise((resolve, reject) => {
        // Split the stored string to extract the original salt and hash
        const [salt, originalHash] = storedHash.split(':');
    
        // Hash the incoming password using the exact same salt
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) reject(err);
            
            // Use timingSafeEqual to protect against timing attacks
            const match = crypto.timingSafeEqual(
                Buffer.from(originalHash, 'hex'),
                derivedKey
            );
            resolve(match);
        });
    });
}