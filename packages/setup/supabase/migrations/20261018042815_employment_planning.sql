alter type public.employment_type add value if not exists 'self_employed';

alter table public.employment
    add column pro_rata_casual_hours numeric(6,1),
    add column pro_rata_casual_unit text,
    add column pro_rata_casual_period text,
    add column au_salary_sacrifice_amount numeric(16,2),
    add column au_salary_sacrifice_frequency public.salary_frequency,
    add column au_voluntary_super_amount numeric(16,2),
    add constraint employment_pro_rata_plan check (
        (pro_rata_casual_hours is null and pro_rata_casual_unit is null and pro_rata_casual_period is null)
        or (pro_rata_casual_hours is not null and pro_rata_casual_unit is not null and pro_rata_casual_period is not null
            and pro_rata_casual_hours between 0 and 558
            and pro_rata_casual_unit in ('hour', 'day')
            and pro_rata_casual_period in ('week', 'fortnight', 'month'))
    ),
    add constraint employment_salary_sacrifice_plan check (
        (au_salary_sacrifice_amount is null and au_salary_sacrifice_frequency is null)
        or (au_salary_sacrifice_amount is not null and au_salary_sacrifice_frequency is not null
            and au_salary_sacrifice_amount > 0 and au_salary_sacrifice_amount <= 1000000000000)
    ),
    add constraint employment_voluntary_super_plan check (
        au_voluntary_super_amount is null
        or (au_voluntary_super_amount > 0 and au_voluntary_super_amount <= 1000000000000)
    );
