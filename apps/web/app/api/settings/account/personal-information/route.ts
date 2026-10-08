import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { addError, respond } from "@bradleyhodges/jsonapi";
import { createSupabaseServiceClient } from "@repo/database";
import { captureSentryException } from "@repo/observability/error";
import { arcjet } from "@repo/security";
import parsePhoneNumber from "libphonenumber-js";
import { customAlphabet } from "nanoid";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { apiPreflight } from "@/app/utils/apiPreflight";
import { getCurrentUser } from "@/app/utils/getCurrentUser";

export const runtime = "nodejs";

const imagePayloadSchema = z.object({
    v: z.literal(1),
    alg: z.enum(["none", "gzip"]),
    mime: z.string().min(3).max(100),
    dataB64: z.string().min(1),
    originalBytes: z.number().int().nonnegative(),
    transmittedBytes: z.number().int().nonnegative(),
});

const formSchema = z.object({
    firstName: z.string().min(1, "First name is required"),
    lastName: z.string().min(1, "Last name is required"),
    email: z.any().optional(),
    contactPhone: z.string().min(1, "Contact phone is required"),
    avatar: z
        .union([z.string(), z.null()])
        .optional()
        .transform((val) => {
            if (!val || typeof val !== "string") return undefined;
            try {
                return imagePayloadSchema.parse(JSON.parse(val));
            } catch {
                return undefined;
            }
        }),
});

export type FormData = z.infer<typeof formSchema>;
export type ImagePayload = z.infer<typeof imagePayloadSchema>;

export const POST = async (request: NextRequest) => {
    // Run preflight validation
    const preflight = await apiPreflight({
        request,
        arcjet,
        params: formSchema,
    });

    if (preflight instanceof NextResponse) return preflight;

    const { params } = preflight;

    // Authenticate user
    const user = await getCurrentUser();
    if (!user) {
        addError(
            {
                status: 401,
                title: "Unauthorized",
                detail: "You must be logged in to utilise this endpoint",
            },
            // @ts-expect-error - jsonapi library types
            request,
        );
        return respond({
            // @ts-expect-error - jsonapi library types
            request,
            status: 401,
            success: false,
        });
    }

    // Extract parameters
    const { firstName, lastName, contactPhone, avatar } = params;

    // Sanitise the first name and last name (remove non-ascii characters)
    const sanitisedFirstName = firstName.trim().replace(/[^\x20-\x7E]/g, "");
    const sanitisedLastName = lastName.trim().replace(/[^\x20-\x7E]/g, "");

    // Convert the phone number to e.164 and validate it
    const phoneNumber = parsePhoneNumber(contactPhone, "AU");
    if (!phoneNumber) {
        addError(
            {
                status: 400,
                title: "Bad Request",
                detail: "The phone number is invalid",
            },
            // @ts-expect-error - jsonapi library types
            request,
        );
        return respond({
            // @ts-expect-error - jsonapi library types
            request,
            status: 400,
            success: false,
        });
    }

    // Initialise the new avatar url (if it exists)
    let newAvatarUrl: string | null = null;

    // Initialise the Supabase server (database) client
    const supabase = await createSupabaseServiceClient();

    // Upload the avatar to the Supabase storage
    if (avatar) {
        try {
            const image = imagePayloadSchema.parse(avatar);

            // Sanitise the image mime type
            assertAllowedMime(image.mime);

            // Hard caps (tune to your needs)
            const MAX_TRANSMITTED_BYTES = 6_000_000; // ~6MB in request body after client compression.
            const MAX_STORED_BYTES = 8_000_000;

            if (image.transmittedBytes > MAX_TRANSMITTED_BYTES) {
                // Max bytes uploaded after gunzip or raw decoding.

                // Check if the image payload is too large
                addError(
                    {
                        status: 413,
                        title: "Payload too large",
                        detail: "The image payload is too large",
                    },
                    // @ts-expect-error - jsonapi library types
                    request,
                );

                return respond({
                    // @ts-expect-error - jsonapi library types
                    request,
                    status: 413,
                    success: false,
                });
            }

            const input = bufferFromB64(image.dataB64);

            let bytes: Buffer;
            if (image.alg === "gzip") {
                bytes = await gunzipWithLimit(input, MAX_STORED_BYTES);
            } else {
                // alg=none means base64 is raw image bytes
                if (input.byteLength > MAX_STORED_BYTES) {
                    addError(
                        {
                            status: 413,
                            title: "Payload too large",
                            detail: "The image payload is too large",
                        },
                        // @ts-expect-error - jsonapi library types
                        request,
                    );

                    return respond({
                        // @ts-expect-error - jsonapi library types
                        request,
                        status: 413,
                        success: false,
                    });
                }
                bytes = input;
            }

            if (bytes.length < 16)
                // Basic file signature sanity-check (cheap)
                // (Optional, but helps reject some garbage)
                throw new Error("Image bytes too small");

            // Generate a random alphanumeric string
            const randomString = customAlphabet(
                "0123456789abcdefghijklmnopqrstuvwxyz",
                32,
            )();

            const { error } = await supabase.storage
                .from("avatar")
                .upload(`${randomString}.${user.id}.jpg`, bytes, {
                    contentType: image.mime,
                    upsert: true,
                    cacheControl: "3600",
                });

            if (error) {
                captureSentryException(error, {
                    tags: {
                        feature: "portal.account",
                        operation: "upload_avatar",
                    },
                    extra: {
                        customerId: user.customer.id,
                        userId: user.id,
                        mime: image.mime,
                    },
                });
                addError(
                    {
                        status: 500,
                        title: "Internal Server Error",
                        detail: "An error occurred while uploading the avatar",
                    },
                    // @ts-expect-error - jsonapi library types
                    request,
                );

                return respond({
                    // @ts-expect-error - jsonapi library types
                    request,
                    status: 500,
                    success: false,
                });
            } else {
                // Set the new avatar url
                newAvatarUrl = `https://ua3.my.aura.lan.creditcorp.com.au/${user.id}/${randomString}`;
            }
        } catch (error) {
            captureSentryException(error, {
                level: "warning",
                tags: {
                    feature: "portal.account",
                    operation: "parse_avatar_payload",
                },
                extra: {
                    customerId: user.customer.id,
                    userId: user.id,
                },
            });
            addError(
                {
                    status: 400,
                    title: "Bad Request",
                    detail: "The image payload is invalid",
                },
                // @ts-expect-error - jsonapi library types
                request,
            );

            return respond({
                // @ts-expect-error - jsonapi library types
                request,
                status: 400,
                success: false,
            });
        }
    }

    // Update the user's personal information
    const { error } = await supabase
        .from("customer")
        .update({
            first_name: sanitisedFirstName,
            last_name: sanitisedLastName,
            contact_phone: phoneNumber.format("E.164"),
            ...(newAvatarUrl ? { avatar: newAvatarUrl } : {}),
        })
        .eq("id", user.customer.id);

    if (error) {
        captureSentryException(error, {
            tags: {
                feature: "portal.account",
                operation: "update_personal_information",
            },
            extra: {
                customerId: user.customer.id,
                userId: user.id,
            },
        });
        addError(
            {
                status: 500,
                title: "Internal Server Error",
                detail: "An error occurred while updating the user's personal information",
            },
            // @ts-expect-error - jsonapi library types
            request,
        );

        return respond({
            // @ts-expect-error - jsonapi library types
            request,
            status: 500,
            success: false,
        });
    }

    // Respond with the success status
    return respond({
        // @ts-expect-error - jsonapi library types
        request,
        status: 200,
        success: true,
    });
};

function bufferFromB64(b64: string): Buffer {
    // Buffer.from will ignore invalid chars; we want to reject obvious garbage
    if (!/^[A-Za-z0-9+/=\s]+$/.test(b64))
        throw new Error("Invalid base64 characters");
    return Buffer.from(b64, "base64");
}

async function gunzipWithLimit(
    input: Buffer,
    maxOutputBytes: number,
): Promise<Buffer> {
    const gunzip = createGunzip();
    const chunks: Buffer[] = [];
    let total = 0;

    gunzip.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxOutputBytes) {
            gunzip.destroy(new Error("Decompressed data exceeds limit"));
            return;
        }
        chunks.push(chunk);
    });

    await pipeline(Readable.from(input), gunzip);
    return Buffer.concat(chunks, total);
}

function assertAllowedMime(mime: string) {
    const allowed = new Set([
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif",
    ]);
    if (!allowed.has(mime)) {
        throw new Error(`Unsupported mime type: ${mime}`);
    }
}
