import type { Session } from "@repo/auth";
import { getSession } from "@repo/auth";
import { TimeZoneProvider } from "@repo/design-system/components/time/timezone-provider";
import {
    readZoneHint,
    TIME_ZONE_COOKIE,
} from "@repo/design-system/lib/time/cookie";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AuthenticatedLayout } from "@/app/components/layout";
import { UserProvider } from "@/app/context/user/provider";
import { getUserFromSession } from "@/app/utils/getUserFromSession";

export const dynamic = "force-dynamic";

type AuthenticatedSubroutesLayoutProperties = {
    readonly children: ReactNode;
};

const AuthenticatedSubroutesLayout = async ({
    children,
}: AuthenticatedSubroutesLayoutProperties) => {
    // Get the current session
    const session = await getSession();

    // Get the current user's information
    const user = await getUserFromSession(session as Session);

    // If the user is not logged in, redirect to the login page
    if (!session || !user) {
        return redirect("/auth");
    }

    // The reader's timezone, as reported by their browser on a previous visit.
    // Absent on a first visit, in which case timestamps render in the canonical
    // zone until the browser reports back.
    const zoneHint = readZoneHint(
        (await cookies()).get(TIME_ZONE_COOKIE)?.value,
    );

    // Remove the password and redbark api keys from the user object
    const {
        password,
        redbark_api_key,
        ...userWithoutPasswordAndRedbarkApiKeys
    } = user;

    return (
        <UserProvider
            session={session}
            user={userWithoutPasswordAndRedbarkApiKeys}
        >
            <TimeZoneProvider initialZone={zoneHint}>
                <AuthenticatedLayout>{children}</AuthenticatedLayout>
            </TimeZoneProvider>
        </UserProvider>
    );
};

export default AuthenticatedSubroutesLayout;
