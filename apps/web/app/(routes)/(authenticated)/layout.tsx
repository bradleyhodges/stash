import { getSession } from "@repo/auth";
import { TimeZoneProvider } from "@repo/design-system/components/time/timezone-provider";
import {
    readZoneHint,
    TIME_ZONE_COOKIE,
} from "@repo/design-system/lib/time/cookie";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SkulletProvider } from "skullet/react";

import { AuthenticatedLayout } from "@/app/components/layout";
import { UserProvider } from "@/app/context/user/provider";
import { TanstackProvider } from "@/app/providers/tanstack";
import { getUserFromSession } from "@/app/utils/getUserFromSession";

export const dynamic = "force-dynamic";

interface AuthenticatedSubroutesLayoutProperties {
    readonly children: ReactNode;
}

const AuthenticatedSubroutesLayout = async ({
    children,
}: AuthenticatedSubroutesLayoutProperties) => {
    // Get the current session
    const session = await getSession();

    // Get the current user's information
    const user = await getUserFromSession(session);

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

    return (
        <TanstackProvider accountId={user.id}>
            <UserProvider session={session} user={user}>
                <TimeZoneProvider initialZone={zoneHint}>
                    <SkulletProvider>
                        <AuthenticatedLayout>{children}</AuthenticatedLayout>
                    </SkulletProvider>
                </TimeZoneProvider>
            </UserProvider>
        </TanstackProvider>
    );
};

export default AuthenticatedSubroutesLayout;
