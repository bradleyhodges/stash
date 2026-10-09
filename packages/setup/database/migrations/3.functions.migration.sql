CREATE OR REPLACE FUNCTION public.bytea_to_numeric(b bytea)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE STRICT
AS $function$
DECLARE
  result numeric := 0;
  i int;
  len int := octet_length(b);
BEGIN
  FOR i IN 0 .. len - 1 LOOP
    result := result * 256 + get_byte(b, i);
  END LOOP;
  RETURN result;
END;
$function$

CREATE OR REPLACE FUNCTION public.to_base32(n numeric, width integer)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE STRICT
AS $function$
DECLARE
  alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  res text := '';
  rem int;
BEGIN
  WHILE n > 0 LOOP
    rem := mod(n, 32)::int;
    -- Prepend the corresponding Base32 character
    res := substr(alphabet, rem + 1, 1) || res;
    n := floor(n / 32);
  END LOOP;
  -- Pad with '0' to ensure the string has the desired width
  WHILE char_length(res) < width LOOP
    res := '0' || res;
  END LOOP;
  RETURN res;
END;
$function$

CREATE OR REPLACE FUNCTION public.generate_ulid(prefix text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
    ts bigint;             -- Timestamp in milliseconds
    ts_base32 text;        -- Base32-encoded timestamp
    rnd bytea;             -- 80 bits of random data (10 bytes)
    rnd_num numeric;       -- Numeric representation of the random bytes
    rnd_base32 text;       -- Base32-encoded randomness
    ulid text;             -- Concatenated ULID string (26 characters)
BEGIN
    -- Obtain current timestamp in milliseconds
    ts := floor(extract(epoch from clock_timestamp()) * 1000);
    ts_base32 := to_base32(ts, 10);
    
    -- Generate 10 random bytes (80 bits) using pgcrypto
    rnd := extensions.gen_random_bytes(10);
    rnd_num := bytea_to_numeric(rnd);
    rnd_base32 := to_base32(rnd_num, 16);
    
    -- Concatenate the timestamp and random components
    ulid := ts_base32 || rnd_base32;
    
    -- If a prefix is provided, prepend it with an underscore delimiter
    IF prefix IS NOT NULL THEN
         RETURN prefix || '_' || ulid;
    ELSE
         RETURN ulid;
    END IF;
END;
$function$
