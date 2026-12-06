# Form Validation Pattern

This is the pattern the code uses today. Reference implementations: `components/tier/ItemForm.tsx` (item forms) and `pages/auth/RegisterPage.tsx` (auth forms).

## Pattern

1. **Check fields manually in the submit handler.** Parse the raw input, test it, and stop on the first failure.
2. **On validation failure:** set an inline error in local state. Mark the field with `aria-invalid` and show the message under it. Do not call the mutation.
3. **Clear the error when the user edits the field.**
4. **Gate obviously incomplete forms.** For example, `ItemForm` disables Save while the name is empty.
5. **On API error:** the mutation hook calls `showError(...)` (from `@/lib/toast`) in its `onError`. The form itself does not toast API errors.

Backend routes parse request bodies with Zod schemas (mostly the shared ones), so client checks are for fast feedback only. Never rely solely on HTML5 `required` attributes — users can bypass them.

## Item form example (`ItemForm`)

```tsx
const [amountError, setAmountError] = useState<string | null>(null);

function handleSave() {
  const parsed = parseAmount(amount);
  if (!amount || isNaN(parsed) || parsed <= 0) {
    setAmountError("Amount must be greater than 0");
    return;
  }
  setAmountError(null);
  onSave({ name: name.trim(), amount: parsed /* … */ });
}

<input
  aria-required="true"
  aria-invalid={amountError ? true : undefined}
  className={amountError ? "border-attention/60 focus:border-attention" : ""}
  onChange={(e) => {
    setAmount(e.target.value);
    setAmountError(null);
  }}
/>;
{
  amountError && <p className="-mt-0.5 text-xs text-attention">{amountError}</p>;
}
```

Inline field errors use the `attention` token (`text-attention`, `border-attention`), not `destructive`.

## API errors in the hook (`useWaterfall`)

```typescript
onError: (error: unknown) => {
  const message = error instanceof Error ? error.message : undefined;
  showError(message ?? "Failed to save item");
},
```

## Auth forms

`RegisterPage` keeps a single form-level `error` string, shown in a banner at the top of the form. On a failed check it sets that error and calls `showError("Please fix the errors below.")`. On an API error it sets the error and toasts the API message.

`LoginPage` is the exception: it shows errors inline only, with no toast.

## Toast messages

| Trigger                        | Message                                         |
| ------------------------------ | ----------------------------------------------- |
| Validation failure (auth form) | `"Please fix the errors below."`                |
| Validation failure (item form) | None — the inline message is enough             |
| API error                      | `error.message`, or a specific fallback string  |

## Direction (not yet adopted)

The intended direction is to validate against the shared Zod schema (`safeParse`) before submit, and map each issue to an inline field error. No frontend form does this yet.
