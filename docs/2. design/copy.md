# finplan — UI Copy

> How finplan's interface words things: toasts, errors, confirmations, buttons, empty states and the words to avoid. The voice follows `design-philosophy.md` (calm, non-judgemental, plain English) and the language invariants in `design-anchors.md` (anchor 3: plan, not ledger; anchor 9: non-advisory). Canonical tooltip text for financial terms is in `definitions.md`. Empty-state _layouts_ are in `design-system.md` § 3.5; this doc covers their words.

---

## General

- **Sentence case** everywhere: headings, buttons, labels, toasts.
- **Say the specific thing.** Name the item and what happened to it, not a generic status.
- **Show, don't claim.** The product never describes itself with virtue words: "calm", "honest", "simple", "seamless", "effortless", "powerful", "smart". Users judge those from how it behaves.
- **No filler or hype:** no "just", "simply", "easily", "unlock", "supercharge", no exclamation marks, no emoji.
- **Plan language** in the waterfall tiers: "budgeted", "planned", "allocated", "expected", never "spent", "paid", "charged" (anchor 3; the Gifts planner is the one scoped exception).

## Buttons

- **2 to 4 words, a verb and its object:** "Add income", "Save changes", "Remove account". A lone verb ("Save", "Remove") is fine only where the object is the dialog's own heading.
- The label says what will happen. A button labelled "Save" saves; it does not also navigate or send.
- A button that acts on several items names them: "Remove 3 items".

## Toast Messages

**Success:** Specific noun-phrase, past tense. Use `"saved"` not `"updated"`, `"removed"` not `"deleted"`, `"sent"` not `"created"`. Use contractions: `"you've"` not `"you have"`. No exclamation marks. No emoji.

Examples:

- `"Amount saved"` ✓ — `"Amount updated!"` ✗
- `"Purchase removed"` ✓ — `"Purchase deleted"` ✗
- `"You've left the household"` ✓ — `"You have left the household"` ✗

**Error:** `"Couldn't [verb] [noun] — [next step]"`. Next step is context-sensitive:

- Generic: `"try again"`
- Network: `"check your connection"`
- Persistent: `"contact support"`

Example: `"Couldn't save profile — try again"`.

## Delete Confirmations

Heading: `"Remove [Item Name]?"` — never `"Are you sure?"`
Body: `"[Item Name] will be permanently removed from your plan."`
Button: `"Remove"` (not `"Delete"` or `"Confirm"`)

## Empty State Headings (addable lists)

Use a question prompt: `"What [x] do you have?"` / `"What are you saving towards?"`.
Subtext: `"Add your first [x] to begin building your plan"`.

## Errors

The toast format above is the short form. Wherever an error has room (a form, a panel state), it says three things:

1. **What failed,** naming the item: "Couldn't save Car insurance".
2. **Why,** when the app knows and the user can act on it: "the amount must be more than £0". Never technical detail (status codes, stack traces, field names from the API).
3. **How to recover:** the next step, or that the previous value was kept.

Errors never blame the user ("You entered an invalid amount") and use red only as `design-system.md` reserves it (app errors and destructive actions).

## Empty States

Say which of these five kinds of empty it is, because each needs different words:

| Kind       | When                                 | Words                                                          |
| ---------- | ------------------------------------ | -------------------------------------------------------------- |
| First use  | Nothing has been added yet           | The addable-list heading and subtext above, and the add action |
| No results | A search matched nothing             | "No matches for '[query]'" and how to widen it                 |
| Filtered   | Items exist but a filter hides them  | Say a filter is hiding items, and offer to clear it            |
| No access  | The member cannot see or change this | Say who can, without implying an error                         |
| Failure    | Loading failed                       | An error as above, through `PanelState` (UI-005)               |

## Success and Confirmation

- Toasts follow the format above. A change that is already visible in place (an inline edit) needs no toast.
- Never claim a success that did not happen. Where an update is shown optimistically, a failure that follows reverts the value and says so with an error.
