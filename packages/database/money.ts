// ISO 4217 List One (2026-09-17), matching the cached-money schema migration.
const divisors = new Map<string, number>();
for (const code of "BIF,CLP,DJF,GNF,ISK,JPY,KMF,KRW,PYG,RWF,UGX,UYI,VND,VUV,XAF,XOF,XPF".split(
    ",",
))
    divisors.set(code, 1);
for (const code of "BHD,IQD,JOD,KWD,LYD,OMR,TND".split(","))
    divisors.set(code, 1000);
for (const code of "CLF,UYW".split(",")) divisors.set(code, 10000);
for (const code of "AED,AFN,ALL,AMD,AOA,ARS,AUD,AWG,AZN,BAM,BBD,BDT,BMD,BND,BOB,BOV,BRL,BSD,BTN,BWP,BYN,BZD,CAD,CDF,CHE,CHF,CHW,CNY,COP,COU,CRC,CUP,CVE,CZK,DKK,DOP,DZD,EGP,ERN,ETB,EUR,FJD,FKP,GBP,GEL,GHS,GIP,GMD,GTQ,GYD,HKD,HNL,HTG,HUF,IDR,ILS,INR,IRR,JMD,KES,KGS,KHR,KPW,KYD,KZT,LAK,LBP,LKR,LRD,LSL,MAD,MDL,MGA,MKD,MMK,MNT,MOP,MRU,MUR,MVR,MWK,MXN,MXV,MYR,MZN,NAD,NGN,NIO,NOK,NPR,NZD,PAB,PEN,PGK,PHP,PKR,PLN,QAR,RON,RSD,RUB,SAR,SBD,SCR,SDG,SEK,SGD,SHP,SLE,SOS,SRD,SSP,STN,SVC,SYP,SZL,THB,TJS,TMT,TOP,TRY,TTD,TWD,TZS,UAH,USD,USN,UYU,UZS,VED,VES,WST,XAD,XCD,XCG,YER,ZAR,ZMW,ZWG".split(
    ",",
))
    divisors.set(code, 100);
/** Redbark Money.amount is an integer in ISO currency minor units.
 * Unknown currencies and unsafe integers remain unavailable, never guessed.
 */
export function fromMinorUnits(
    amount: number | null,
    currency: string | null,
): number | null {
    if (
        amount === null ||
        !Number.isSafeInteger(amount) ||
        !currency ||
        !divisors.has(currency.toUpperCase())
    )
        return null;
    return amount / (divisors.get(currency.toUpperCase()) as number);
}
