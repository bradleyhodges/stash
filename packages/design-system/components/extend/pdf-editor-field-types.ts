import { PDF_FORM_FIELD_TYPE } from "@embedpdf/models";

export const FIELD_TYPE_LABELS: Partial<Record<PDF_FORM_FIELD_TYPE, string>> = {
    [PDF_FORM_FIELD_TYPE.TEXTFIELD]: "Text field",
    [PDF_FORM_FIELD_TYPE.CHECKBOX]: "Checkbox",
    [PDF_FORM_FIELD_TYPE.RADIOBUTTON]: "Radio button",
    [PDF_FORM_FIELD_TYPE.COMBOBOX]: "Dropdown",
    [PDF_FORM_FIELD_TYPE.LISTBOX]: "List box",
    [PDF_FORM_FIELD_TYPE.PUSHBUTTON]: "Button",
    [PDF_FORM_FIELD_TYPE.SIGNATURE]: "Signature field",
};

export function getFormFieldTypeLabel(type: PDF_FORM_FIELD_TYPE) {
    return FIELD_TYPE_LABELS[type] ?? "Form field";
}
