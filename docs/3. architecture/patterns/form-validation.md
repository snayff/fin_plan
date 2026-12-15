# Form Validation Pattern

This is the pattern the code uses today. Reference implementations: `components/assets/AccountForm.tsx` and `components/tier/ItemForm.tsx` (panel forms, built on the [shared form pieces](#shared-form-pieces)) and `pages/auth/RegisterPage.tsx` (auth forms).

## Pattern

1. **Check fields manually in the submit handler.** Parse the raw input, test it, and stop on the first failure.
2. **On validation failure:** set an inline error (`useFieldErrors`) and show it under the field (`FormField error=`); mark the field with `aria-invalid` where it has an accessible error. Do not call the mutation.
3. **Clear the error when the user edits the field.**
4. **Gate obviously incomplete forms.** For example, `ItemForm` disables Save while the name is empty.
5. **On API error:** the mutation hook calls `showError(...)` (from `@/lib/toast`) in its `onError`. The form itself does not toast API errors.

Backend routes parse request bodies with Zod schemas (mostly the shared ones), so client checks are for fast feedback only. Never rely solely on HTML5 `required` attributes — users can bypass them.

## Shared form pieces

Inline panel forms (assets, accounts, waterfall items, gifts) build on a few shared pieces rather than hand-rolling markup. There is no form library: the pieces are plain React.

| Piece                                                                                             | Where                             | Use                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FormField`                                                                                       | `components/common/FormField.tsx` | Label (+ aria-hidden required asterisk), the input, then its inline error or a hint. Pass `htmlFor` to make the label a `<label for>` the input (id `<htmlFor>-label`). |
| `FormActions`                                                                                     | `components/common/FormField.tsx` | The action row: Cancel · Delete · Still correct ✓ · Save. Omit a handler to hide its button.                                                                            |
| `FieldError`                                                                                      | `components/common/FormField.tsx` | An inline error outside a `FormField`.                                                                                                                                  |
| `inputClass`, `fieldClass(error, …extra)`, `selectTriggerClass`, `formPanelClass`, button classes | `components/common/formStyles.ts` | Shared class strings. `fieldClass` adds the attention border when the field has an error.                                                                               |
| `parseCurrency`                                                                                   | `components/common/formStyles.ts` | Parses a typed amount, ignoring `£`, commas and spaces.                                                                                                                 |
| `useFieldErrors<K>()`                                                                             | `hooks/useFormFields.ts`          | `errors` keyed by field; `report(errs)` replaces them and returns true when the form may save; `clearError(k)` on edit.                                                 |
| `useCurrencyInput(initial)`                                                                       | `hooks/useFormFields.ts`          | An amount field that shows the typed value while focused and formatted currency (honouring "show pence") after blur.                                                    |

Feature-level shared pieces follow the same idea: `usePlannedDisposal` / `useHoldingValue` with `PlannedDisposalFields` / `HoldingValueFields` (asset and account forms), and `AddGiftPersonForm` / `AddGiftEventForm` (gift panels).

## Example (`RecordBalanceInlineForm`)

```tsx
const { errors, clearError, report } = useFieldErrors<"value" | "date">();

function handleSave() {
  const numValue = parseFloat(value);
  const valid = report({
    value: !value || isNaN(numValue) || numValue < 0 ? "Value must be 0 or more" : undefined,
    date: date > todayISO() ? "Date cannot be in the future" : undefined,
  });
  if (valid) onSave({ value: numValue, date, note: note.trim() || null });
}

<FormField label="Value (£)" required error={errors.value}>
  <input
    aria-label="Balance value"
    value={value}
    onChange={(e) => {
      setValue(e.target.value);
      clearError("value");
    }}
    className={fieldClass(errors.value, "font-numeric")}
  />
</FormField>;
```

A form either reports every failing field at once (`AccountForm`, `RecordBalanceInlineForm`) or stops at the first failure (`ItemForm`, `AssetForm`); keep whichever a form already does.

Inline field errors use the `attention` token (`text-attention`, `border-attention`), not `destructive`.

## API errors in the hook (`useWaterfall`)

```typescript
onError: (error: unknown) => {
  const message = error instanceof Error ? error.message : undefined;
  showError(message ?? "Failed to save item");
},
```

## Auth forms

Auth pages render each labelled, required input with `AuthField` (`components/common/AuthField.tsx`), which takes `onValueChange(value)` instead of an event handler.

`RegisterPage` keeps a single form-level `error` string, shown in a banner at the top of the form. On a failed check it sets that error and calls `showError("Please fix the errors below.")`. On an API error it sets the error and toasts the API message.

`LoginPage` is the exception: it shows errors inline only, with no toast.

## Toast messages

| Trigger                        | Message                                        |
| ------------------------------ | ---------------------------------------------- |
| Validation failure (auth form) | `"Please fix the errors below."`               |
| Validation failure (item form) | None — the inline message is enough            |
| API error                      | `error.message`, or a specific fallback string |

## Direction (not yet adopted)

The intended direction is to validate against the shared Zod schema (`safeParse`) before submit, and map each issue to an inline field error. No frontend form does this yet.
