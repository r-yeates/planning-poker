# Text sizes

The Tailwind text sizes the app uses. Pick the closest match instead of adding a new size.

## Room page and dialogs

| Class | Size | Use for |
| --- | --- | --- |
| `text-2xl` | 24px | Page titles, the name prompt title, headline values (room code, timer, summary totals) |
| `text-xl` | 20px | Voting card values |
| `text-lg` | 18px | Dialog titles, the vote results heading |
| `text-base` | 16px | Panel headings, participant names, the vote on a participant's card, large action buttons |
| `text-sm` | 14px | Default: body text, buttons, form labels |
| `text-xs` | 12px | Helper text, badges, keyboard hints |

## Home and legal pages

- Page headings are larger and responsive: `text-4xl` up to `text-6xl` on the home page, `text-3xl` up to `text-4xl` on the legal page.
- Legal page section headings use `text-2xl`.
- The Sprintro name in the header uses `text-lg`.

## Accessibility

- Keep readable text at `text-xs` (12px) or larger. The one exception is the 10px initials in the small vote result avatars, where the name is shown next to them.
- Check colour contrast in both light and dark themes.
- Choose heading elements by document structure, not by size.
