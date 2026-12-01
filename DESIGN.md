# Vactor design system

Vactor ships the light shadcn/ui Create preset [`b1VlItwQ`](https://ui.shadcn.com/create?preset=b1VlItwQ): Luma on Radix, Neutral base, theme and charts, Inter for body and headings, Lucide icons, and Medium radius. The CLI emits `0.625rem` for Medium and reports that same value as `default` when resolving a project.

## Tokens

- **Color:** `background` / `foreground` for the canvas and reading text, `card` and `popover` for surfaces, `primary` / `primary-foreground` for the main action and played waveform bars, `muted-foreground` for secondary text and unplayed bars, and `destructive` for errors and destructive actions. Use `border` for separators and stronger `muted-foreground` boundaries where users need to find a form control. Keyboard focus has a 2px `primary` outline.
- **Type:** Inter throughout. Use 12px for metadata, 14px for labels and supporting text, 16px for reading text, 18–24px for sections, 30–36px for page titles, and up to 60px for the home headline. Use tabular numerals for timed audio and counts.
- **Shape and spacing:** Luma scales corners from `--radius: 0.625rem`; controls use `rounded-3xl`/`rounded-4xl` and cards `rounded-4xl`. Use Tailwind’s 4px spacing scale: 8px between labels and controls and 16–24px inside cards and form groups. `container-page` caps content at 76rem with 16/24/32px viewport gutters.
- **Motion:** Brief CSS state transitions, upload progress, loading spinners and skeletons. Respect `prefers-reduced-motion`; no animation runtime or theme switcher.

## Components and usage

| Use | Compose with |
| --- | --- |
| Actions and navigation | `Button` with `asChild` for links, a descriptive label for icon buttons, and 44px targets for primary actions. Use `aria-current` for the active filter or dashboard route. |
| Forms and filters | `Field`, `FieldLabel`, `FieldDescription`, and `FieldError` with `Input`, `Textarea`, `NativeSelect`, or `Checkbox`. Match `htmlFor` to `id`, link help with `aria-describedby`, and keep native form semantics. |
| Multi-select voice traits | `ToggleGroup` and `ToggleGroupItem` with a labeled fieldset. |
| Listings, panels, and identity | `Card`, `Badge`, `Avatar`, and `Separator`. Use outline badges for tags and secondary badges for categories. |
| Loading, empty results, and deletion | `Skeleton`, `Empty`, and `AlertDialog` with a distinct cancel action. |

Import primitives from `src/components/ui` and `cn` from `src/lib/utils.ts`. Use class overrides for layout or sizing; put shared control styling in the primitive. Keep the player in the root layout so navigation preserves playback, and retain its canvas slider’s keyboard controls and ARIA values.
