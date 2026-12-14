# Viewer layout, part 5: the Blend flow

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)
Part 5 of 7. Part 1 builds what this flow plugs into:
- the options bar's two rows;
- the one-shot hand-back to the Cursor;
- the viewport note;
- Overlays rows;
- the selection row and the Selected pane;
- the title bar and view bar;
- Carbon tag tokens.

Part 4 (Registration) builds the registration view's bar and its Appearance popover, which this part reuses. If this part lands first, it builds that popover.

## Problem Statement

Blending another image into a viewport today starts in Display, depends on a hidden setting, and fails quietly.

- **Starting is hidden.** A blend starts from Display's Blend section (collapsed by default) or from dropping a strip tile on a viewport's "Overlay" half. Part 1 has already removed that drop zone.
- **A hidden setting blocks it.** Overlay, Checker and Flicker need the eye's registration "in use", which only "Use for OD" in a registration's pane, or New, sets. Without it the grader reads "No registration in use. Pick one in Registration · OD."
- **The registration can't be chosen.** The blend lines up by the registration in use, and nothing on the blend says which one or lets the grader pick another.
- **Failure is quiet.**
  - When the other image leaves the strip, With falls back to the next image without saying so.
  - With fewer than 3 pairs, this image draws alone but stays tinted, under a single line at the top left.
  - After a shader failure, the mode silently resets to Off.
- **The title barely says it.** "· blended with …" sits at the end of the title, which is the first thing cut as the bar narrows.
- **What you use while looking sits in a panel.** Series' slider and Flicker's Pause and Swap are in Display, away from the image.

## Solution

A Blend tool on the rail, the blend as an Overlays row, its settings in the Selected pane:

1. **Blend** (Make band, after Registration, icon `ShapeIntersect`) opens "With ▾" in row 1. It lists this eye's images in the strip that a registration lines up with this one. Each image names the registration that would line them up (the newest with points on both), its owner and its pairs. Images that can't be lined up stay listed, off, with the reason. With none at all, the list and row 2 name R.
2. **A pick makes the blend** (Overlay, today's looks), and the Cursor comes back with the blend selected. Overlays gets a Blend section with one row ("With IR", the mode as a tag, an eye, Remove).
3. **The Selected pane holds the blend's settings:**
   - the mode, an icon switcher: Overlay, Checker, Flicker, Series;
   - With;
   - Lined up by;
   - Tile size for Checker;
   - the ticks for Series;
   - one Appearance button with a section per image;
   - Remove.
4. **The title bar shows "+ IR"** as a teal read-only tag beside the eye and modality, never cut. It turns gray, with an icon, while the row's eye hides the other image or while the blend can't draw.
5. **The view bar carries what you use while looking:** Series' position, and Flicker's Pause and Swap, while that mode is on.
6. **When the blend can't draw,** the viewport draws its own image, untinted, and says why in a note that stays while the cause lasts. Nothing switches on its own.
7. **Overlays and tools work in a blended viewport,** as today.
8. **Remove ends the blend.** So does a new image in the viewport. Nothing is saved.

## User Stories

### Starting a blend

1. As a grader, I want a Blend tool on the rail, in the Make band after Registration, with the `ShapeIntersect` icon and the tooltip "Blend · draws another image of this eye into the viewport", so that blending starts from the rail like every other creation.
2. As a grader, I want arming Blend to open "With ▾" in row 1 at once, after the selected viewport's number, with focus in it, so that my first action is choosing the image.
3. As a grader, I want "With ▾" to list this eye's images in the strip that a registration lines up with this one, whether or not a viewport shows them, so that I can blend an image I haven't laid out.
4. As a grader, I want each entry's second line to name the registration that would line it up (the newest with points on both), its owner ("Mine" for mine) and its pairs, so that I know what the blend will use.
5. As a grader, I want an image whose registration has too few pairs to be listed but off, with the reason ("2 pairs: it needs 3"), so that I see what's missing.
6. As a grader, I want row 2 to say "Pick the image of OD to draw into viewport 1", so that the next step is said.
7. As a grader with no image of this eye lined up, I want the list to say why, and row 2 to warn "No image of OD in the strip is lined up with this one. Registration (R) makes one", so that I know the fix.
8. As a grader just back from the registration view, I want Blend's list to put the registration's other image first, so that a blend of what I just registered is two clicks.
9. As a grader, I want dropping a tile on a viewport always to show the image (part 1's one drop zone), with no "Blend here" zone, so that a drop never means two things.
10. As a grader, I want Esc with the list open to close it, and the next Esc to go back to the Cursor (part 1's ladder), so that I can back out without blending.

### The blend is on

11. As a grader, I want a pick to draw the image into the viewport in Overlay mode with today's looks (this image red, the other cyan), so that I see the blend at once.
12. As a grader, I want the Cursor to come back with the new blend selected, and the Cursor's bar to name it ("With IR · viewport 1") with Hide, Remove and Options (review decision 8), so that I can act on it at once.
13. As a keyboard user, I want focus on the viewport after the pick, so that keys act on the image.
14. As a grader, I want Overlays to get a Blend section while a blend is on, holding one row "With IR" with the mode as a tag, an eye and Remove (Carbon's Remove, subtract icon), so that the blend is listed like every overlay.
15. As a grader, I want no Blend section in Overlays while no blend is on, so that the list stays short.
16. As a grader, I want each viewport to keep its own blend, with no limit, as today, so that two viewports can blend different pairs.

### The title bar tag

17. As a grader, I want "+ IR" as a read-only tag beside the eye and modality ("1 OD · CF F2 + IR …0004172981 · 2024-03-12"), never cut, so that I see which viewports carry a second image at a glance.
18. As a grader, I want the tag teal (teal 70 background, teal 20 text) while the blend draws, and the title bar's background unchanged, so that the tag stands out without a third colour on the bar.
19. As a grader, I want the tag's tooltip and accessible name to give the mode and the other image's full name, so that "+ IR" never hides which IR.
20. As a grader, I want the tag gray with the `ViewOff` icon while the row's eye hides the other image, and gray with the `Warning` icon while the blend can't draw, so that hidden and broken look different, without relying on colour (review a11y 9).
21. As a grader in Series, I want the tag to name the image shown, so that the title follows the slider.
22. As a grader, I want today's "· blended with …" suffix gone, so that the title says it once.

### The Selected pane

23. As a grader, I want the blend's pane in part 1's shape: "With IR"; "Blend · this session" (not saved); then the mode, With, Lined up by, the mode's own settings, Appearance; Remove at the far end of the action row, so that it reads like every pane.
24. As a grader, I want the mode as an icon-only content switcher, Overlay, Checker, Flicker, Series (Opacity, Grid, Flash and a Series icon), with names in tooltips and accessible names, the same switcher as the registration view's bar, so that one choice looks the same everywhere (review decision 7).
25. As a grader, I want the mode only in the pane, with no copy on the view bar, so that there is one place for it (review decision 9).
26. As a grader, I want the row's tag to follow the mode, so that the list shows it.
27. As a grader choosing Checker, I want Tile size (8–512 px, default 64) under the switcher, as today.
28. As a grader, I want "With ▾" in the pane to switch the other image, with the same two-line entries as Blend's list, so that changing it doesn't need the tool.
29. As a grader, I want "Lined up by ▾" listing the registrations with points on both images, newest first, each with its pairs and owner, and a pick relining the blend at once, so that I choose the alignment.
30. As a grader, I want one Appearance button opening a popover with a section for this image (Tint, Opacity, Invert) and a section for the other (Render mode, W/L, Tint, Tint colour, Opacity, Invert, Reset), each headed with its image and "in every blend with this image", so that both looks are in one place.
31. As a grader, I want "This image's look" and "IR's look" gone, and "look" gone from the UI words, so that the buttons can't be misread.
32. As a grader, I want the looks to stay window-wide per image and role for the page session, as today, so that the same IR looks the same in every blend.

### While looking (the view bar)

33. As a grader using Flicker, I want Pause / Play and Swap on the viewport's view bar while Flicker is on, never folded, so that I control it where I'm looking.
34. As a grader, I want Flicker to play on its own at 1 s unless reduced motion is set, as today.
35. As a grader using Series, I want the position on the view bar while Series is on ("‹ IR · 2023-09-28 ▾ ›", the image's name as a list), never folded, so that I walk the series without opening the panel.
36. As a grader, I want Page Up and Page Down to step the series only while its position has focus, and to page the grid otherwise, so that paging keys keep their meaning.
37. As a grader, I want a double-click on the position to go back to this image, as today.
38. As a grader using Series, I want the ticks in the pane (this image plus the nearest of its kind by date, up to the device's cap), with With and Lined up by gone, because Series uses every registration, as today.
39. As a grader ticking past the device's cap, I want "At most n images at once on this device" said beside the ticks, as today.

### Hiding, relining and removing

40. As a grader, I want the row's eye (or Hide on the Cursor's bar) to hide the other image for a look, keeping the blend, so that comparing is one click each way.
41. As a grader, I want Remove on the row, the pane or the Cursor's bar to end the blend at once, with no dialog, because nothing is deleted, so that ending is one click.
42. As a grader, I want the Blend section to go and the bar to return to its tip after Remove.
43. As a grader, I want a new image in the viewport to end its blend, and swapping viewports to keep it, as today.

### When it can't draw

44. As a grader whose blend's registration has fewer than 3 pairs, I want the viewport to draw its own image untinted, and the note at its top left to say "Blend off: Registration 12 has 2 pairs, it needs 3", so that I know why and the image isn't misleadingly tinted.
45. As a grader whose blend's other image left the strip, I want the note to say "Blend off: OD · IR · 2024-03-12 isn't in the strip", and With not to fall back to another image, so that nothing changes behind my back.
46. As a grader whose blend's shader failed, I want the note to say "Blend off: couldn't blend these images", and the mode not reset to Off, so that I keep my settings.
47. As a grader in Series with nothing else ticked, I want the note to say so, so that an empty series isn't silent.
48. As a grader, I want that note to stay while the cause lasts and go when it's fixed, unlike refusal notes, which fade, so that a broken blend never looks like a hidden one (review UX 5).
49. As a grader, I want the row to carry a warning and the pane to name the cause and the fix ("Add a pair in Registration 12 (R)"), so that the fix is in reach.
50. As a grader, I want a blend that can't draw not to refuse anything: no not-allowed pointer, clicks and tools working, so that my other work goes on.
51. As a grader, I want the blend to draw again as soon as the cause is fixed (a third pair placed, the image back in the strip), keeping its mode and looks, so that I don't redo it.

### Overlays and tools in a blended viewport

52. As a grader, I want a new blend to leave the viewport's Hide overlays as it was, with segmentations, grids, lines and form points drawing and tools working, as today, so that blending doesn't hide my work.
53. As a grader, I want registration points in a blended viewport only when their row's eye is open (part 4), so that the blend isn't cluttered by default.

### Hard cases

54. As a grader with 16 images over two patients and two blends, I want each viewport's title to keep its "+ CF F2" tag while the patient ID cuts from the front, and Overlays to follow the selected viewport's blend, so that each blend stays visible.
55. As a grader with a blend in each eye, I want each list and row to say its eye ("This eye · OS"), so that eyes never mix.
56. As a grader, I want long image names in "With ▾" and "Lined up by ▾" to end with … and show whole on hover, so that the lists stay readable.

### Accessibility

57. As a screen-reader user, I want "With ▾" and "Lined up by ▾" to be Carbon Dropdowns whose options carry their second line as an accessible description, with off options aria-disabled and their reason in the description, so that I hear why an image can't be picked.
58. As a screen-reader user, I want the "+ IR" tag's state (on, hidden, can't draw) in its accessible name, so that the tag's colour and icon aren't the only cue.
59. As a screen-reader user, I want the can't-draw note's text announced once through part 1's polite live region when it appears, and the pane's cause readable, so that I learn of it without watching.
60. As a keyboard user, I want the Appearance popover to be a non-modal dialog (focus in, Esc closes, focus back to the button), so that it follows part 1's popover rule.
61. As a keyboard user, I want the Series position and Flicker's buttons in the view bar's Tab order, so that the series is walkable by keyboard.
62. As a grader with reduced motion set, I want Flicker not to play on its own, as today.

## Implementation Decisions

### How this part fits

- This part lands on `feature/viewer-layout-build` after the skeleton. It replaces Display's Blend section, the last interim home of a blend's start.
- Display is deleted by whichever of this part and the Registration part lands last. If this part lands first, Display keeps only its Registration section.
- **Shared with the Registration part, built once by whichever lands first:**
  - the icon-only blend mode switcher (Overlay, Checker, Flicker, plus Series here);
  - the Appearance popover (one button, a section per image).
- If the Registration part has landed, the interim rule "a blend lines up by the newest registration with points on both images" is already in place, and this part adds "Lined up by ▾" on top of it. If not, this part removes the dependence on the eye's registration "in use" itself.
- The region tickets win over the Blend storyboard where they differ. The storyboard's two look buttons become one Appearance button (decision 7 F), and the Cursor's bar shows part 1's selection row for the blend (decision 8).

### Modules

- **Tool list (registry, keymap):**
  - **The tool:** Blend joins the Make band after Registration, with the `ShapeIntersect` icon and no key (ASSUMPTION).
  - **The hand-back:** it is one-shot, as G and Distance: a pick makes the blend, and the Cursor is armed with it selected.
  - **Help:** it lists Page Up / Page Down for the series position.
- **Blend's "With" list (options bar):**
  - **The control:** a Carbon Dropdown with two-line options.
  - **Each option's line:** it is built by a pure function over this eye's strip images and saved registrations. The registration is the newest with points on both images. The line gives the owner and the pairs, and marks an image off, with its reason, below 3 pairs.
  - **Order:** after Back to grid, the registration's other image comes first.
  - **Empty case:** the warning that names R.
  - The same function feeds the pane's "With ▾".
- **`ViewportBlend` (today's per-viewport blend state):**
  - **Lining up:** it takes a chosen registration ("Lined up by", defaulting to the newest with points on both) and no longer reads the eye's registration "in use".
  - **Off:** Off is no longer a mode. A blend exists, then Remove disposes of it.
  - **With:** the With fallback to the first candidate goes, so a missing image is a cause, not a switch.
  - **Shader failure:** it no longer resets the mode.
  - **Causes:** a single "can't draw" cause, with a fixed order: too few pairs, image not in the strip, shader failure, empty series. The note, the tag, the row and the pane all read it. While a cause is set, the viewport draws its own image untinted.
  - **The title suffix goes.** The title bar reads a tag state (on, hidden, can't draw) and the other image's short name.
  - **The "Overlay" drop helpers go,** since part 1 removed the zone.
- **Title bar (ViewportFrame):** a read-only tag after the eye and modality, which never cuts. It is teal while on (a new tag colour, ASSUMPTION teal 70 / 20 per the viewer's step 70/20 rule), and gray with `ViewOff` while hidden or with `Warning` while it can't draw. Its tooltip and accessible name carry the mode, the full name and the state.
- **View bar (ViewControls):** while the viewport's blend is in Series, the position group (‹, the image list, ›); while it is in Flicker, Pause / Play and Swap. Neither ever folds. Page Up / Down step the series only while the position has focus.
- **Viewport note:** the blend's cause note is the sticky form, staying while the cause lasts. It is the same component part 1 gives refusals, which fade. It has no close button: it goes when the cause goes (ASSUMPTION).
- **Overlays (Blend section):** shown only while the viewport has a blend. Its one row has the tag, the eye and Remove, and carries a warning while the blend can't draw.
- **Selected pane (blend pane):** part 1's shape:
  - **Kind line:** "Blend · not saved".
  - **Action row:** Remove only.
  - **Fields:** the icon switcher for the mode, With ▾, Lined up by ▾, Tile size (Checker), the ticks and the cap line (Series), the Appearance button, and the cause with its fix while it can't draw.
  - **What goes:** Series' slider leaves the pane for the view bar.
- **`client/DESIGN.md`:**
  - add a deviation row for the teal tag colour;
  - add a deviation row for icons on the small gray tag (Carbon's Tag guidelines advise against decorative icons on it; here the icon carries the state, a11y 9);
  - extend "Two-line entries" to Blend's With and Lined up by;
  - rewrite "Content switcher" to say blend modes are icon only, names in tooltips;
  - record the view bar's blend controls as the same exception as the B-scan field.
  Check each Carbon claim with carbon-mcp when writing the rows.

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from ticket 26's Answer and review decisions 7, 8 and 9, a11y 9 and UX 5, not from the code. At RED, each new assertion must fail against the skeleton's build, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers.** It covers:
  - Blend opening "With ▾" with focus, two-line entries, an off entry's reason, and the warning naming R when none is lined up;
  - the registration's other image first after Back to grid;
  - a pick arming the Cursor with the blend selected, and the selection row Hide, Remove, Options;
  - the Blend section appearing and going;
  - the title tag on, hidden (`ViewOff`) and can't draw (`Warning`), with its accessible name;
  - the pane's order, the icon switcher's names, Tile size only for Checker, and ticks only for Series, with With and Lined up by hidden then;
  - one Appearance popover with two sections;
  - the view bar's Series position and Flicker buttons only in those modes;
  - no mode on the view bar;
  - Page Up / Down stepping the series only with the position focused;
  - the can't-draw note staying until the cause is fixed;
  - Remove with no dialog;
  - an axe pass on the list, the pane and the popover.
  Prior art: `BlendSection.test.ts`, `ToolOptionsBar.test.ts`, `ViewControls.test.ts`, `LayersPanel.test.ts`, `WorkspaceFrame.test.ts`. The title bar (ViewportFrame) has no test file of its own yet.
- **`ViewportBlend` unit tests** (prior art `viewportBlend.test.ts`, `seriesBlend.test.ts`). They cover:
  - Lined up by choosing the alignment, and the default being the newest with points on both;
  - With never falling back;
  - the cause order;
  - a shader failure keeping the mode;
  - the layers being null (the plain image, untinted) while a cause is set;
  - the blend drawing again once the cause clears.
- **The list's line function** gets its own unit tests: the newest registration with points on both, owner and pairs, off below 3 pairs, and the order after Back to grid.
- **Checked by hand on the dev build**, against the Blend storyboard: the teal and gray tags, the untinted fallback, Flicker's timing and reduced motion, and Series against the texture cap.

## Out of Scope

- **The skeleton's mechanisms**, used as they are.
- **The registration view's Blend cell:** its bar and rule (it opens with overlays hidden) are part 4's. This part only shares the switcher and popover.
- **The other flows**, each in its own spec: Segment, ETDRS grid, Registration and Grading.
- **The narrow window, in part 7:** below 672 px, and the pane opening over the images (review decision 9 accepts that cost).
- **Options the map didn't take:**
  - a "Blend here" drop zone;
  - "Blend into 1" on R's list;
  - everything on Blend's bar;
  - the blend's settings on the Cursor's bar;
  - Hide overlays pressed when a blend starts;
  - today's silent fallback and reset;
  - a tinted title bar;
  - a mode dropdown on the view bar.
- **Saving blends:** nothing is saved, as today.
- **Linking viewports, and the cross-hair's alignment:** GitHub issue 377.
- **A key for Blend:** none yet.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 26 "Blend in a viewport, end to end" (Answer and working notes: Q1 B, Q2 B, Q3 B and its follow-up B, Q4 B, Q5 A);
  - ticket 32 Q1 C (gray, not yellow, while it can't draw);
  - ticket 17 Q4 B and ticket 18 Q4 C (the row, the pane, "Lined up by");
  - ticket 15's 2026-12-14 amendment (Page Up / Down in a series);
  - ticket 22's 2026-12-14 amendment (Back to grid, then Blend);
  - the control placement table (DP-09 to DP-28, VH-12, KY-18);
  - the reversals page;
  - the storyboard `assets/26-blend-flow/` (viewer26);
  - the full-set review: decision 7 F (one Appearance button; icon-only switcher, bar and pane), decision 8 (Hide, Remove, Options), decision 9 A (mode pane-only), a11y 9 (the off tag carries an icon), UX 5 (the can't-draw note stays while the cause lasts), Carbon 5 (two-line entries).
- **Review decisions in this spec:** 7 (for the blend), 8 (for the blend) and 9.
- **Decided 2026-12-14 (Kaustav): the gray tag keeps its icon.** Ticket 32 Q1 C chose a gray tag with no icon, because Carbon advises against icons on the small tag. The review's "For the specs" list then asks for an icon on the off tag (a11y 9, WCAG 1.4.1). The tag carries `ViewOff` while hidden and `Warning` while it can't draw, recorded as a `DESIGN.md` deviation. Not taken: the word "off"; no icon (32 Q1 C as written).
- **ASSUMPTIONs:**
  - **The tool:** no key for Blend; the `ShapeIntersect` icon.
  - **The tag:** teal 70 / 20.
  - **The Series icon:** in the mode switcher; it is to be picked when building.
  - **Wording:** the notes' wording; the pane's kind line "Blend · not saved".
  - **The can't-draw note:** it has no close button.
  - **Lined up by:** a new blend takes the newest registration with points on both images.
- **Code facts at the baseline (development `72b2c97a`):**
  - **Where blends live:** one `ViewportBlend` per viewport. Its candidates are the registration's other 2D images in the strip, not those shown in viewports.
  - **Lining up:** pair modes need the eye's registration in use, set only by "Use for" or New, in memory.
  - **Series:** it uses every registration of the eye, capped by the device's texture units.
  - **Looks:** they are window-wide per image and role (`blendStyles`).
  - **Failures:** a shader failure resets the mode to Off; a missing image falls back to the first candidate.
  - **The title:** it gets a suffix.
  - **Nothing is saved.**
