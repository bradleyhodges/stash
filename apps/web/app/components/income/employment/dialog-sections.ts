export { EMPLOYMENT_DIALOG_SECTIONS as employmentDialogSections };

const EMPLOYMENT_DIALOG_SECTIONS = {
    employer: "Employer",
    pay: "Pay",
    bonus: "Bonuses",
    tax: "Tax & Super",
} as const;

export type EmploymentDialogSection = keyof typeof EMPLOYMENT_DIALOG_SECTIONS;
