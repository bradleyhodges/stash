const secret = process.env.SECRET_HEALTHCHECK_AUTH_KEY;
if (!secret) process.exit(1);
try {
    const response = await fetch(
        `http://127.0.0.1:${process.env.PORT ?? "3000"}/healthz`,
        {
            redirect: "manual",
            headers: { authorization: `Bearer ${secret}` },
            signal: AbortSignal.timeout(8000),
        },
    );
    process.exitCode =
        response.status === 200 && (await response.text()) === "OK" ? 0 : 1;
} catch {
    process.exitCode = 1;
}
