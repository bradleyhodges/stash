import { setContext, setTag, setUser } from "@sentry/nextjs";

export interface SentryUserContext {
    id?: string | null;
    email?: string | null;
    name?: string | null;
    customerId?: string | number | null;
    organisationId?: string | number | null;
    isEmployee?: boolean | null;
    employeeApNumber?: string | number | null;
}

const asString = (value: string | number | null | undefined) =>
    value === null || value === undefined ? undefined : String(value);

export const setSentryUserContext = (user: SentryUserContext | null) => {
    if (!user?.id) {
        setUser(null);
        setTag("user.authenticated", "false");
        setTag("user.kind", "anonymous");
        setTag("customer.id", "none");
        setContext("customer", null);

        return;
    }

    setUser({
        id: user.id,
        email: user.email ?? undefined,
        username: user.name ?? undefined,
    });

    setTag("user.authenticated", "true");
    setTag("user.kind", user.isEmployee ? "employee" : "customer");

    setTag(
        "customer.id",
        user.customerId !== null && user.customerId !== undefined
            ? String(user.customerId)
            : "none",
    );

    setContext("customer", {
        id: asString(user.customerId),
        organisation_id: asString(user.organisationId),
        is_employee: Boolean(user.isEmployee),
        employee_ap_number: asString(user.employeeApNumber),
    });
};
