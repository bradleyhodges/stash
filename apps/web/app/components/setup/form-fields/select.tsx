"use client";

import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@repo/design-system/components/command";
import { Field, FieldError } from "@repo/design-system/components/field";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/select";
import { font } from "@repo/design-system/fonts";
import { IconChevronDown } from "@tabler/icons-react";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useController } from "react-hook-form";
import type { FormSchema } from "@/app/schemas/setup/form";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

type InputFieldName = {
    [Key in keyof FormSchema]-?: NonNullable<FormSchema[Key]> extends
        | string
        | number
        ? Key
        : never;
}[keyof FormSchema];

type Item = { value: string; label: string };
type SelectProps = React.ComponentProps<typeof Select>;
type SelectContentProps = React.ComponentProps<typeof SelectContent>;
type MustHaveEitherItemsOrChildren =
    | {
          items?: Item[];
          children?: never;
      }
    | {
          items?: Item[];
          children: React.ReactNode;
      };

export const SelectField = ({
    label,
    control,
    name,
    items,
    children,
    position = undefined,
    disabled = false,
    renderValue,
    placeholder = "Select an option",
    optional = false,
    advanced = false,
    help,
    helpLabel,
    clearErrors,
    ...props
}: {
    name: InputFieldName;
    position?: SelectContentProps["position"];
    items?: Item[];
    children?: React.ReactNode;
    renderValue?: (value: string, label: string) => React.ReactNode;
    placeholder?: string;
} & CommonFieldProps &
    Omit<SelectProps, "name" | "value" | "children" | "items"> &
    MustHaveEitherItemsOrChildren) => {
    const id = useId();
    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef } = useFieldErrorAnimation<HTMLDivElement>(
        control,
        fieldState.invalid,
    );
    const selectedValue = field.value
        ? (items?.find(
              (item) => item.value === (field.value as string),
          ) as Item)
        : null;

    return (
        <Field
            data-invalid={fieldState.invalid}
            aria-disabled={disabled}
            className="flex w-full flex-col gap-1"
        >
            <FieldLabel
                id={id}
                label={label}
                optional={optional}
                advanced={advanced}
                help={help}
                helpLabel={helpLabel}
            />

            <div ref={errorAnimationRef} className="animate__animated relative">
                <Select
                    {...props}
                    {...field}
                    id={id}
                    onValueChange={(value) => {
                        clearErrors(name);
                        field.onChange(value);
                    }}
                    value={field.value}
                    aria-invalid={fieldState.invalid}
                    aria-disabled={disabled}
                    disabled={disabled}
                    aria-describedby={`${id}-error`}
                    onOpenChange={(open) => {
                        if (open) clearErrors(name);
                    }}
                >
                    <SelectTrigger className="w-full">
                        <SelectValue>
                            {selectedValue ? (
                                renderValue ? (
                                    renderValue(
                                        field.value as string,
                                        selectedValue?.label,
                                    )
                                ) : field.value ? (
                                    selectedValue?.label
                                ) : null
                            ) : (
                                <span className="text-gray-400/80">
                                    {placeholder}
                                </span>
                            )}
                        </SelectValue>
                    </SelectTrigger>

                    <SelectContent
                        position={position}
                        className={cn(
                            font.inter.className,
                            "font-medium text-base",
                        )}
                    >
                        {children
                            ? children
                            : items &&
                              items.length > 0 &&
                              items.map((item) => (
                                  <SelectItem
                                      key={item.value}
                                      value={item.value}
                                  >
                                      {item.label}
                                  </SelectItem>
                              ))}
                    </SelectContent>
                </Select>

                <div
                    className={cn(
                        "pointer-events-none absolute -inset-px z-10 select-none rounded-[12px] bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] peer-[aria-invalid=true]:opacity-100",
                        fieldState.invalid && "opacity-100",
                    )}
                    aria-hidden={true}
                    data-slot="input-border"
                />
            </div>

            {fieldState.invalid && (
                <FieldError errors={[fieldState.error]} id={`${id}-error`} />
            )}
        </Field>
    );
};

export const SearchableSelectField = ({
    label,
    control,
    name,
    items,
    children,
    position = undefined,
    disabled = false,
    renderValue,
    placeholder = "Select an option",
    searchPlaceholder = "Search for an option...",
    optional = false,
    advanced = false,
    help,
    helpLabel,
    clearErrors,
    emptySearchMessage = "No options found.",
    ...props
}: {
    name: InputFieldName;
    position?: SelectContentProps["position"];
    items?: Item[];
    children?: React.ReactNode;
    renderValue?: (value: string, label: string) => React.ReactNode;
    placeholder?: string;
    searchPlaceholder?: string;
    emptySearchMessage?: string;
} & CommonFieldProps &
    Omit<SelectProps, "name" | "value" | "children" | "items"> &
    MustHaveEitherItemsOrChildren) => {
    const id = useId();
    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef } = useFieldErrorAnimation<HTMLDivElement>(
        control,
        fieldState.invalid,
    );
    const selectedValue = field.value
        ? (items?.find(
              (item) => item.value === (field.value as string),
          ) as Item)
        : null;
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");

    useEffect(() => {
        if (open) {
            setSearch("");
            clearErrors(name);
        }
    }, [open]);

    return (
        <Field
            data-invalid={fieldState.invalid}
            aria-disabled={disabled}
            className="flex w-full flex-col gap-1"
        >
            <FieldLabel
                id={id}
                label={label}
                optional={optional}
                advanced={advanced}
                help={help}
                helpLabel={helpLabel}
            />

            <Popover onOpenChange={setOpen} open={open}>
                <div
                    ref={errorAnimationRef}
                    className="animate__animated relative"
                >
                    <div
                        className={cn(
                            "pointer-events-none absolute -inset-px z-10 select-none rounded-[12px] bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] peer-[aria-invalid=true]:opacity-100",
                            fieldState.invalid && "opacity-100",
                        )}
                        aria-hidden={true}
                        data-slot="input-border"
                    />

                    <PopoverTrigger
                        {...props}
                        {...field}
                        aria-expanded={open}
                        className={cn(
                            "peer group/select-trigger relative z-20 flex h-9! w-full min-w-0 items-center justify-between gap-1.5 whitespace-nowrap rounded-lg border border-gray-300/80 border-input bg-white px-3.5 py-0 font-medium text-base text-black shadow-xs outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[size=default]:h-9 data-[size=sm]:h-8 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 md:text-base dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:hover:bg-input/50 [&>svg:last-child]:hidden [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
                        )}
                        role="combobox"
                        type="button"
                        tabIndex={0}
                        aria-haspopup="listbox"
                        data-slot="select-trigger"
                        data-size="default"
                        id={id}
                        value={field.value}
                        aria-invalid={fieldState.invalid}
                        aria-disabled={disabled}
                        disabled={disabled}
                        aria-describedby={`${id}-error`}
                    >
                        <span
                            className={cn(
                                "truncate",
                                !field.value && "text-muted-foreground",
                            )}
                        >
                            {field.value
                                ? items?.find(
                                      (item) => item.value === field.value,
                                  )?.label
                                : placeholder}
                        </span>

                        <span aria-hidden="true">
                            <IconChevronDown className="size-4 shrink-0 opacity-50 transition-transform duration-200 group-aria-expanded/select-trigger:rotate-180 motion-reduce:transition-none" />
                        </span>
                    </PopoverTrigger>
                </div>

                <PopoverContent
                    align="start"
                    side="bottom"
                    className="w-full min-w-(--anchor-width) border-input p-0!"
                    naked
                    id={`${id}-options`}
                >
                    <Command
                        filter={(value, search) => {
                            const normalizedValue = value.toLowerCase();
                            const normalizedSearch = search
                                .toLowerCase()
                                .replace(/\s+/g, "");
                            return normalizedValue.includes(normalizedSearch)
                                ? 1
                                : 0;
                        }}
                        className="p-0!"
                        onSelect={(value) => {
                            clearErrors(name);
                            field.onChange(value);
                            setOpen(false);
                        }}
                    >
                        <div className="border-input border-b p-1">
                            <CommandInput placeholder="Search timezone..." />
                        </div>

                        <CommandList
                            className={cn(
                                font.inter.className,
                                "p-1 font-medium text-base",
                            )}
                        >
                            <CommandEmpty>{emptySearchMessage}</CommandEmpty>

                            <CommandGroup>
                                {children
                                    ? children
                                    : items?.map((item) => (
                                          <CommandItem
                                              key={item.value}
                                              value={item.value}
                                          >
                                              {item.label}
                                          </CommandItem>
                                      ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>

            {fieldState.invalid && (
                <FieldError errors={[fieldState.error]} id={`${id}-error`} />
            )}
        </Field>
    );
};
