try {
    const signal = AbortSignal.timeout(8000);
    const origin = `http://127.0.0.1:${process.env.PORT ?? "6350"}`;
    const response = await fetch(`${origin}/_core/health/ready`, {
        redirect: "manual",
        signal,
    });
    // A login page or unrelated successful response must not mark the container ready.
    const ready =
        response.status === 200 && (await response.json()).status === "ready";
    if (!ready) process.exitCode = 1;
    else {
        // Prove the supervised Next process can serve a real request through the public proxy.
        const web = await fetch(`${origin}/health`, {
            redirect: "manual",
            signal,
        });
        process.exitCode =
            web.status === 200 && (await web.text()) === "OK" ? 0 : 1;
    }
} catch {
    process.exitCode = 1;
}
