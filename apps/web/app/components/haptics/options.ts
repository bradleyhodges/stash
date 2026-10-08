const WEB_HAPTICS_OPTIONS =
    process.env.NODE_ENV === "development"
        ? ({ debug: true } as const)
        : undefined;

export { WEB_HAPTICS_OPTIONS };
