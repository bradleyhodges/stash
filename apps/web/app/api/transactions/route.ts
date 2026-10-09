import {
    addError,
    type JSONAPIResponseProps,
    respond,
} from "@bradleyhodges/jsonapi";
import { getSession } from "@repo/auth";
import { createSupabaseServiceClient } from "@repo/database";
import { captureSentryException } from "@repo/observability/error";
import type { TransactionList } from "@repo/redbark/types";
// import { arcjet } from "@repo/security";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { apiPreflight } from "@/app/utils/apiPreflight";
import { useRedbark } from "@/lib/redbark";

export const runtime = "nodejs";

// const formSchema = z.object({
//     firstName: z.string().min(1, "First name is required"),
//     lastName: z.string().min(1, "Last name is required"),
//     email: z.any().optional(),
//     contactPhone: z.string().min(1, "Contact phone is required"),
//     avatar: z
//         .union([z.string(), z.null()])
//         .optional()
//         .transform((val) => {
//             if (!val || typeof val !== "string") return undefined;
//             try {
//                 return imagePayloadSchema.parse(JSON.parse(val));
//             } catch {
//                 return undefined;
//             }
//         }),
// });

export type SuccessfulResponse = JSONAPIResponseProps<TransactionList["data"]>;

export const POST = async (request: NextRequest) => {
    // Initialise the Redbark client
    const redbark = useRedbark();

    // Run preflight validation
    const preflight = await apiPreflight({
        request,
        arcjet: undefined,
        // params: formSchema,
    });

    if (preflight instanceof NextResponse) return preflight;

    const { params } = preflight;

    // Authenticate user
    const user = await getSession();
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

    // // Initialise the Supabase server (database) client
    // const supabase = await createSupabaseServiceClient();

    // List the most current transactions for the account
    const transactions = await redbark.listTransactions({
        query: {
            // TODO: Automate this to get the account from the user's profile
            account: "acct_2fg4Wo0iSm9bGe512EInDx",
            limit: 100,
            from: "2026-10-01",
        },
    });

    // Respond with the success status
    return respond({
        data: transactions.data,
        // @ts-expect-error - jsonapi library types
        request,
        status: 200,
        success: true,
    });
};
