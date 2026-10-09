-- Redbark OpenAPI Money.amount is integer minor units, unlike manual financial amounts.
-- Currency exponents: SIX ISO 4217 List One, published 2026-09-17, retrieved 2026-10-09.
-- https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
-- Unknown/non-monetary codes and malformed minor units remain unavailable, never guessed.
create function public.wealth_bank_major(p_amount numeric,p_currency text) returns numeric
language sql immutable strict security invoker set search_path='' as $$
 select case when p_amount>'-Infinity'::numeric and p_amount<'Infinity'::numeric and p_amount=trunc(p_amount) then
  p_amount / case
   when upper(p_currency)=any(string_to_array('BIF,CLP,DJF,GNF,ISK,JPY,KMF,KRW,PYG,RWF,UGX,UYI,VND,VUV,XAF,XOF,XPF',',')) then 1
   when upper(p_currency)=any(string_to_array('BHD,IQD,JOD,KWD,LYD,OMR,TND',',')) then 1000
   when upper(p_currency)=any(string_to_array('CLF,UYW',',')) then 10000
   when upper(p_currency)=any(string_to_array('AED,AFN,ALL,AMD,AOA,ARS,AUD,AWG,AZN,BAM,BBD,BDT,BMD,BND,BOB,BOV,BRL,BSD,BTN,BWP,BYN,BZD,CAD,CDF,CHE,CHF,CHW,CNY,COP,COU,CRC,CUP,CVE,CZK,DKK,DOP,DZD,EGP,ERN,ETB,EUR,FJD,FKP,GBP,GEL,GHS,GIP,GMD,GTQ,GYD,HKD,HNL,HTG,HUF,IDR,ILS,INR,IRR,JMD,KES,KGS,KHR,KPW,KYD,KZT,LAK,LBP,LKR,LRD,LSL,MAD,MDL,MGA,MKD,MMK,MNT,MOP,MRU,MUR,MVR,MWK,MXN,MXV,MYR,MZN,NAD,NGN,NIO,NOK,NPR,NZD,PAB,PEN,PGK,PHP,PKR,PLN,QAR,RON,RSD,RUB,SAR,SBD,SCR,SDG,SEK,SGD,SHP,SLE,SOS,SRD,SSP,STN,SVC,SYP,SZL,THB,TJS,TMT,TOP,TRY,TTD,TWD,TZS,UAH,USD,USN,UYU,UZS,VED,VES,WST,XAD,XCD,XCG,YER,ZAR,ZMW,ZWG',',')) then 100
  end
 end;
$$;
revoke all on function public.wealth_bank_major(numeric,text) from public,anon,authenticated;
grant execute on function public.wealth_bank_major(numeric,text) to service_role;

create or replace view public.wealth_account_dto with(security_invoker=true) as
 select a."user",a.id,jsonb_build_object('id',a.id,'name',coalesce(a.name,'Bank account'),'type',coalesce(a.type,'unknown'),'currency',upper(coalesce(b.currency,a.currency,'UNKNOWN')),'balance',public.wealth_bank_major(b.current_amount,coalesce(b.currency,a.currency)),'institution',a.institution_name,'freshness',b.freshness,'observedAt',b.observed_at) data
 from public.redbark_account a join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
 left join public.redbark_balance b on b.user_redbark_id=u.id and b.account_id=a.id and b.deleted_at is null where a.deleted_at is null;
