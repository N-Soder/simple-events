import { useState } from "react";
import { useForm, type FieldErrors, type Path, type PathValue } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  eventFormSchema,
  FIELD_ORDER,
  PRIVACY_FIELDS,
  type EventFormOutput,
  type EventFormValues,
} from "@/lib/eventForm";

/**
 * State for the event form, shared by the create page and the dashboard.
 *
 * It lives in a hook rather than inside `EventForm` because the pages need it
 * beyond the form: the dashboard refills it from the server after a save and
 * leaves it alone on the quieter refreshes that follow adding an item or
 * removing a reply, so edits the host has not saved yet survive those.
 */
export function useEventForm(defaultValues: EventFormValues) {
  const form = useForm<EventFormValues, unknown, EventFormOutput>({
    resolver: zodResolver(eventFormSchema),
    defaultValues,
  });
  const [privacyOpen, setPrivacyOpen] = useState(false);

  /** Change a value the way typing would: it counts as an unsaved edit and clears that field's error. */
  const set = <N extends Path<EventFormValues>>(name: N, value: PathValue<EventFormValues, N>) => {
    form.setValue(name, value, { shouldDirty: true });
    form.clearErrors(name);
  };

  /**
   * Move focus to the first problem a reader would meet going down the page,
   * opening the privacy section first if that is where it is.
   */
  const focusFirstInvalid = (errors: FieldErrors<EventFormValues>) => {
    const first = FIELD_ORDER.find((field) => errors[field]) ?? (Object.keys(errors)[0] as keyof EventFormValues | undefined);
    if (!first) return;
    if (PRIVACY_FIELDS.includes(first)) setPrivacyOpen(true);
    window.setTimeout(() => document.getElementById(first)?.focus(), 0);
  };

  const submit = (
    onValid: (values: EventFormOutput) => unknown,
    onInvalid?: (errors: FieldErrors<EventFormValues>) => void,
  ) =>
    form.handleSubmit(onValid, (errors) => {
      onInvalid?.(errors);
      focusFirstInvalid(errors);
    });

  return { form, set, submit, privacyOpen, setPrivacyOpen };
}

export type EventFormState = ReturnType<typeof useEventForm>;
