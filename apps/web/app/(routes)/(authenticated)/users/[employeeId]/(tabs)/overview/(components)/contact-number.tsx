import parsePhoneNumber, { type CountryCode } from "libphonenumber-js";
import ReactCountryFlag from "react-country-flag";
import Link from "@/lib/link";

export const ContactNumber = ({
    phoneNumber,
    countryCode,
}: {
    phoneNumber: string;
    countryCode: string;
}) => {
    const phoneNumberObject = parsePhoneNumber(phoneNumber, {
        defaultCountry: countryCode as CountryCode,
    });

    const phoneNumberCountryCode = phoneNumberObject?.country;

    return (
        <span className="flex select-text items-center gap-1.5">
            <ReactCountryFlag
                countryCode={phoneNumberCountryCode as CountryCode}
                svg
                className="pointer-events-none h-3.5! w-4! shrink-0 select-none overflow-hidden rounded-sm"
            />
            <Link
                className="inline-flex! w-fit! font-semibold text-inherit transition-all hover:text-blue-600"
                href={`callto:${phoneNumberObject?.formatInternational()}`}
            >
                {phoneNumberObject?.formatNational()}
            </Link>
        </span>
    );
};
