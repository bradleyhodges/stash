ALTER TABLE stash.user_preferences
    ADD COLUMN financial_year_start_month smallint NOT NULL DEFAULT 7,
    ADD COLUMN financial_year_start_day smallint NOT NULL DEFAULT 1,
    ADD COLUMN financial_calendar_timezone text,
    ADD CONSTRAINT user_preferences_financial_calendar_date_check CHECK (
        financial_year_start_month BETWEEN 1 AND 12
        AND financial_year_start_day BETWEEN 1 AND CASE
            WHEN financial_year_start_month = 2 THEN 28
            WHEN financial_year_start_month IN (4, 6, 9, 11) THEN 30
            ELSE 31
        END
    ),
    ADD CONSTRAINT user_preferences_financial_calendar_timezone_check CHECK (
        financial_calendar_timezone IS NULL
        OR length(financial_calendar_timezone) BETWEEN 1 AND 100
    );
