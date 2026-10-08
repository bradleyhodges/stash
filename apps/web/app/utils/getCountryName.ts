export const getCountryName = (
    countryCode: string,
    locale: string = "en",
): string | undefined => {
    try {
        const regionNames = new Intl.DisplayNames([locale], { type: "region" });
        return regionNames.of(countryCode.toUpperCase());
    } catch (error) {
        console.error("Invalid country code or locale", error);
        return undefined;
    }
};
