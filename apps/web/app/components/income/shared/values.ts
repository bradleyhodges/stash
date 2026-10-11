import { fieldNumber, fieldText } from "../../wealth/forms/values";
export const optionalNumber = (form: FormData, key: string) =>
    fieldText(form, key) === "" ? null : fieldNumber(form, key);
export const optionalText = (form: FormData, key: string) =>
    fieldText(form, key) || null;
