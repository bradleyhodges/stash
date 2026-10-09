const csrfSafeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export const shouldRequireCsrf = ({
    method,
    override,
}: {
    method: string;
    override?: boolean;
}) => override ?? !csrfSafeMethods.has(method.toUpperCase());
