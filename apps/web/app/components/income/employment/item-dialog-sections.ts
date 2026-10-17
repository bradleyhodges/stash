export const employmentDialogSections = {
    employer: "Employer",
    pay: "Pay",
    bonus: "Bonuses",
    tax: "Tax & Super",
} as const;
export type EmploymentDialogSection = keyof typeof employmentDialogSections;
