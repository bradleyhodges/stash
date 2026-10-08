BEGIN;

-- ============================================================================
-- updatedAt trigger helper
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW."updatedAt" := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


-- ============================================================================
-- User
-- ============================================================================

CREATE TABLE public."User" (
    "id"            TEXT         NOT NULL,
    "name"          TEXT,
    "email"         TEXT         NOT NULL,
    "emailVerified" TIMESTAMP(3),
    "image"         TEXT,

    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey"
        PRIMARY KEY ("id"),

    CONSTRAINT "User_email_key"
        UNIQUE ("email")
);


-- ============================================================================
-- Account
-- ============================================================================

CREATE TABLE public."Account" (
    "userId"            TEXT         NOT NULL,
    "type"              TEXT         NOT NULL,
    "provider"          TEXT         NOT NULL,
    "providerAccountId" TEXT         NOT NULL,

    "refresh_token"     TEXT,
    "access_token"      TEXT,
    "expires_at"        INTEGER,
    "token_type"        TEXT,
    "scope"             TEXT,
    "id_token"          TEXT,
    "session_state"     TEXT,

    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey"
        PRIMARY KEY ("provider", "providerAccountId"),

    CONSTRAINT "Account_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES public."User" ("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE
);


-- ============================================================================
-- Session
-- ============================================================================

CREATE TABLE public."Session" (
    "sessionToken" TEXT         NOT NULL,
    "userId"       TEXT         NOT NULL,
    "expires"      TIMESTAMP(3) NOT NULL,

    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey"
        PRIMARY KEY ("sessionToken"),

    CONSTRAINT "Session_sessionToken_key"
        UNIQUE ("sessionToken"),

    CONSTRAINT "Session_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES public."User" ("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE
);


-- ============================================================================
-- VerificationToken
-- ============================================================================

CREATE TABLE public."VerificationToken" (
    "identifier" TEXT         NOT NULL,
    "token"      TEXT         NOT NULL,
    "expires"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationToken_pkey"
        PRIMARY KEY ("identifier", "token")
);


-- ============================================================================
-- Authenticator
-- ============================================================================

CREATE TABLE public."Authenticator" (
    "credentialID"         TEXT    NOT NULL,
    "userId"               TEXT    NOT NULL,
    "providerAccountId"    TEXT    NOT NULL,
    "credentialPublicKey"  TEXT    NOT NULL,
    "counter"              INTEGER NOT NULL,
    "credentialDeviceType" TEXT    NOT NULL,
    "credentialBackedUp"   BOOLEAN NOT NULL,
    "transports"           TEXT,

    CONSTRAINT "Authenticator_pkey"
        PRIMARY KEY ("userId", "credentialID"),

    CONSTRAINT "Authenticator_credentialID_key"
        UNIQUE ("credentialID"),

    CONSTRAINT "Authenticator_userId_fkey"
        FOREIGN KEY ("userId")
        REFERENCES public."User" ("id")
        ON DELETE CASCADE
        ON UPDATE CASCADE
);


-- ============================================================================
-- Supporting indexes
-- ============================================================================

-- PostgreSQL does NOT automatically create indexes for foreign-key columns.
-- These materially improve user -> account/session relationship lookups and
-- cascading deletes.

CREATE INDEX "Account_userId_idx"
    ON public."Account" ("userId");

CREATE INDEX "Session_userId_idx"
    ON public."Session" ("userId");


-- Authenticator does not require an additional userId index because its
-- primary key begins with userId:
--
--     PRIMARY KEY ("userId", "credentialID")
--
-- That index can already efficiently service WHERE "userId" = ...


-- Useful for expiry/cleanup jobs and locating stale authentication records.

CREATE INDEX "Session_expires_idx"
    ON public."Session" ("expires");

CREATE INDEX "VerificationToken_expires_idx"
    ON public."VerificationToken" ("expires");


-- ============================================================================
-- updatedAt triggers
-- ============================================================================

CREATE TRIGGER "User_set_updatedAt"
BEFORE UPDATE ON public."User"
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER "Account_set_updatedAt"
BEFORE UPDATE ON public."Account"
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER "Session_set_updatedAt"
BEFORE UPDATE ON public."Session"
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


COMMIT;