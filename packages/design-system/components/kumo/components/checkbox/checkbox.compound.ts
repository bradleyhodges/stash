import {
    CheckboxBase,
    CheckboxGroup,
    CheckboxItem,
    CheckboxLegend,
} from "./checkbox";

export const Checkbox = Object.assign(CheckboxBase, {
    Item: CheckboxItem,
    Group: CheckboxGroup,
    Legend: CheckboxLegend,
});

Checkbox.displayName = "Checkbox";
