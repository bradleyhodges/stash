const WHOLE_UNIT_CURRENCIES = new Set(
    "BIF,CLP,DJF,GNF,JPY,KMF,KRW,MGA,PYG,RWF,VND,VUV,XAF,XOF,XPF".split(","),
);

const TWO_DECIMAL_CURRENCIES = new Set(
    "USD,AED,AFN,ALL,AMD,ANG,AOA,ARS,AUD,AWG,AZN,BAM,BBD,BDT,BMD,BND,BOB,BRL,BSD,BWP,BYN,BZD,CAD,CDF,CHF,CNY,COP,CRC,CVE,CZK,DKK,DOP,DZD,EGP,ETB,EUR,FJD,FKP,GBP,GEL,GIP,GMD,GTQ,GYD,HKD,HNL,HTG,HUF,IDR,ILS,INR,ISK,JMD,KES,KGS,KHR,KYD,KZT,LAK,LBP,LKR,LRD,LSL,MAD,MDL,MKD,MMK,MNT,MOP,MUR,MVR,MWK,MXN,MYR,MZN,NAD,NGN,NIO,NOK,NPR,NZD,PAB,PEN,PGK,PHP,PKR,PLN,QAR,RON,RSD,RUB,SAR,SBD,SCR,SEK,SGD,SHP,SLE,SOS,SRD,STD,SZL,THB,TJS,TOP,TRY,TTD,TWD,TZS,UAH,UGX,UYU,UZS,WST,XCD,XCG,YER,ZAR,ZMW".split(
        ",",
    ),
);

/**
 * Convert safe provider minor units for currencies with a known Stripe scale.
 * Stripe presentment differs from ISO for ISK, UGX and MGA.
 */
export const stripeMajor = (
    amount: number,
    currency: string,
): number | null => {
    if (!Number.isSafeInteger(amount)) return null;

    const code = currency.toUpperCase();

    if (WHOLE_UNIT_CURRENCIES.has(code)) return amount;

    return TWO_DECIMAL_CURRENCIES.has(code) ? amount / 100 : null;
};
