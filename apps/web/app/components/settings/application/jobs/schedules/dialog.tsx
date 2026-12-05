"use client";

import {
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import type { JobCommand } from "@repo/shared/jobs/schema";
import cron from "cron-validate";
import cronstrue from "cronstrue";
import { type ReactElement, useRef, useState } from "react";
import {
    type JobSchedule,
    jobRequestError,
    type ScheduleDraft,
    scheduleErrors,
    schedulePresets,
} from "@/lib/jobs/model";
import { SettingsRequestError } from "@/lib/notifications/settings-response";
import { Field } from "../../../../wealth/forms/field";
import {
    AppFormProvider,
    focusFormError,
    useAppForm,
} from "../../../../wealth/forms/form-state";
import {
    SelectField,
    TimezoneSelectField,
} from "../../../../wealth/forms/select-field";
import { ToggleRow } from "../../../shared/toggle-row";

/** Edits a selected schedule against its version and retains the draft on conflicts. */
export const JobScheduleDialog = ({
    job,
    busy,
    save,
    reload,
    close,
    canEnable = true,
}: {
    job: JobSchedule;
    busy: boolean;
    save: (command: JobCommand) => Promise<unknown>;
    reload: () => Promise<JobSchedule>;
    close: () => void;
    canEnable?: boolean;
}): ReactElement => {
    const [snapshot, setSnapshot] = useState(job);
    const [draft, setDraft] = useState<Partial<ScheduleDraft>>({});
    const [error, setError] = useState("");
    const [conflict, setConflict] = useState(false);
    const [reloading, setReloading] = useState(false);
    const inFlight = useRef(false);
    const values = { ...snapshot, ...draft };
    const stale = conflict || snapshot.version !== job.version;
    const disabled = busy || reloading;
    const form = useAppForm(() => scheduleErrors(values));
    const isScheduleValid =
        values.schedule !== "" && cron(values?.schedule ?? "").isValid();

    /**
     * Reconciles an edited field with the saved schedule.
     *
     * @param key - The schedule field being edited.
     * @param value - The draft value for that field.
     */
    const change = <K extends keyof ScheduleDraft>(
        key: K,
        value: ScheduleDraft[K],
    ): void => {
        setDraft((previous) => {
            const next = { ...previous, [key]: value };
            if (value === snapshot[key]) delete next[key];

            return next;
        });
    };

    /** Saves the schedule only when its prerequisites and revision are still valid. */
    const submit = async (): Promise<void> => {
        if (
            inFlight.current ||
            disabled ||
            stale ||
            (values.enabled && !canEnable) ||
            !Object.keys(draft).length
        )
            return;
        inFlight.current = true;
        setError("");
        try {
            await save({
                action: "configure",
                jobId: job.id,
                version: snapshot.version,
                enabled: values.enabled,
                schedule: values.schedule.trim(),
                timezone: values.timezone.trim(),
            });
            close();
        } catch (cause) {
            // A lost configure response may already have advanced the version. Recheck before retrying
            setConflict(
                !(cause instanceof SettingsRequestError) ||
                    cause.status === 409 ||
                    cause.status >= 500,
            );
            setError(
                jobRequestError(
                    cause,
                    "The schedule could not be confirmed. Reload the latest version before trying again.",
                ),
            );
        } finally {
            inFlight.current = false;
        }
    };

    /** Reloads the current schedule version while keeping the user's edits for review. */
    const refresh = async (): Promise<void> => {
        if (inFlight.current) return;
        inFlight.current = true;
        setReloading(true);
        setError("");
        try {
            setSnapshot(await reload());
            setConflict(false);
            form.methods.clearErrors();
        } catch (cause) {
            setError(
                jobRequestError(
                    cause,
                    "The latest schedule could not be loaded. Try again.",
                ),
            );
        } finally {
            inFlight.current = false;
            setReloading(false);
        }
    };

    return (
        <AppFormProvider form={form}>
            <form
                noValidate
                className="space-y-5"
                onSubmit={form.methods.handleSubmit(submit, () =>
                    focusFormError(form),
                )}
            >
                <DialogHeader>
                    <DialogTitle>Edit {job.label} schedule</DialogTitle>

                    <DialogDescription>
                        Choose when this job runs automatically. Times use the
                        timezone below.
                    </DialogDescription>
                </DialogHeader>

                <ToggleRow
                    label="Scheduled runs enabled"
                    description="Turning this off stops new scheduled runs. Queued and running work can be cancelled separately."
                    checked={values.enabled}
                    onChange={(value) => change("enabled", value)}
                    disabled={disabled || (!canEnable && !values.enabled)}
                />

                {!canEnable && (
                    <p className="text-sm text-kumo-subtle">
                        Download or confirm your recovery key in Backups before
                        enabling encrypted backups. You can still turn this
                        schedule off.
                    </p>
                )}

                <SelectField
                    label="Schedule preset"
                    value={
                        schedulePresets.some(
                            (preset) => preset.value === values.schedule,
                        )
                            ? values.schedule
                            : "custom"
                    }
                    onValueChange={(value) => {
                        if (value !== "custom") change("schedule", value);
                    }}
                    disabled={disabled}
                    items={[
                        { label: "Custom schedule", value: "custom" },
                        ...schedulePresets,
                    ]}
                />

                <Field
                    label="Schedule"
                    name="schedule"
                    value={values.schedule}
                    onValueChange={(value) => change("schedule", value)}
                    disabled={disabled}
                    required
                    maxLength={100}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={!isScheduleValid}
                    hint={
                        isScheduleValid
                            ? cronstrue.toString(values.schedule)
                            : ""
                    }
                />

                <TimezoneSelectField
                    label="Timezone"
                    name="timezone"
                    value={values.timezone}
                    onValueChange={(value) => change("timezone", value)}
                    disabled={disabled}
                    required
                    autoComplete="off"
                />

                {stale && (
                    <div className="space-y-2 rounded-lg border border-kumo-line p-3">
                        <p className="text-sm">
                            Settings have changed. Load the latest version and
                            review your draft before saving. Your edited fields
                            will be kept.
                        </p>

                        <Button
                            type="button"
                            variant="secondary"
                            disabled={disabled}
                            onClick={refresh}
                        >
                            Reload and keep draft
                        </Button>
                    </div>
                )}

                {error && (
                    <p
                        role="alert"
                        className="text-sm text-red-700 dark:text-red-400"
                    >
                        {error}
                    </p>
                )}

                <DialogFooter>
                    <Button
                        type="button"
                        variant="ghost"
                        disabled={disabled}
                        onClick={close}
                    >
                        Cancel
                    </Button>

                    <Button
                        type="submit"
                        variant="primary"
                        loading={busy}
                        disabled={
                            disabled ||
                            stale ||
                            (values.enabled && !canEnable) ||
                            !Object.keys(draft).length
                        }
                    >
                        Save schedule
                    </Button>
                </DialogFooter>
            </form>
        </AppFormProvider>
    );
};
