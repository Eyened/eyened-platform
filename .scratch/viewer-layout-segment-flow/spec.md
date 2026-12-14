# Viewer layout, part 2: the Segment flow

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)
Part 2 of 7. Part 1 builds the skeleton and the mechanisms this flow plugs into: the options bar's two rows, the refusal in three places, the Esc ladder, the selection row, the Selected pane's one shape, the save-failure toast, and nothing placed or painted while overlays are hidden.

## Problem Statement

Painting a segmentation today takes the grader across three regions, and each step speaks in a different place.

- **Three tools for one job.** Brush, Polygon and Enhance are three rail tools that all write into the same thing. The rail's Brush icon is also the Brush method's icon, so it shows twice while painting.
- **Arming starts with a refusal.** Arming Brush with nothing selected says "Select a segmentation to draw" in the options bar, where people don't see it or don't read it as a message (feedback 2026-12-03).
- **Starting a new one happens on the right.** "+" on the Segmentations header opens a popover with the Feature box, Advanced… and Region box…. The grader goes to the right panel, then back to the image.
- **The class you paint is on the right.** A multi-class or multi-label segmentation's class is picked in the Selected pane, away from the bar that names the target.
- **Failures land in three places.** A failed create shows at the top of Segmentations. A failed stroke shows as an inline notification across the viewport. A failed save shows on the row and in the pane.
- **Painting unseen.** With overlays hidden, strokes still paint, so a grader can paint without seeing the mask.
- **The region box needs a drag.** People who can't drag can't start a segmentation in a region box (WCAG 2.5.7).
- **What a stroke writes can fold out of sight.** At 1440 px Questionable already folds into More, and at 600 px Paint / Erase does. A grader who pressed X earlier, or ticked Questionable, then has no cue, and the next stroke erases or saves questionable data.

## Solution

One Segment tool (S) on the rail, and one flow from arming to deleting, with each step where the region decisions put it:

1. **S arms Segment.** With nothing selected in the viewport, its "Paint into" list opens in row 1 at once: New first (the Feature box, "In a region box…", "With options…"), then "Mine on this image". Row 2 says what to do.
2. **Typing filters the features; picking one creates the segmentation**, as today. If the create fails, row 2 warns, the field goes back, and picking the feature again retries.
3. **The new segmentation is the target**, selected and shown alone. Row 1 holds:
   - the target;
   - "Class ▾" for a multi-class or multi-label target;
   - the method switch (Brush, Polygon, Enhance);
   - the method's settings, with Paint / Erase and Questionable always in sight.
4. **Strokes paint and save when they end.**
   - **A failed stroke** shows in row 2 and in the viewport's note until a stroke works.
   - **A stroke is refused** in three places (row 2, the note, the pointer) when:
     - that viewport's overlays are hidden;
     - the target is another grader's or a model's (row 2 points to Duplicate in the Selected pane);
     - a region box is waiting.
5. **Ctrl+Z** or Undo in the pane takes back the last stroke on this image.
6. **A failed save** shows the skeleton's toast, whose Show leads to Retry in the Selected pane.
7. **Every viewport keeps its own target.** A click in another viewport shows that viewport's target, or none, and how to get one.
8. **V, a click on the mask, then Delete** opens today's dialog. Hide, or the row's eye, hides the mask.

"In a region box…" becomes a step of Segment: drag a box, or click two corners, then today's dialog opens. "+" leaves Segmentations.

## User Stories

### Arming Segment

1. As a grader, I want one Segment tool (S) on the rail, in the Make band after the Measure tools, so that painting has one place to start.
2. As a grader, I want Segment's rail icon to be a contour with a pen (`WatsonHealthContourDraw`), with Brush keeping the brush icon as a method, so that the tool and its method no longer show the same picture.
3. As a grader, I want B, L and E to arm Segment with Brush, Polygon or Enhance, so that the keys I already know still work.
4. As a grader, I want S to arm Segment with the method I used last in this session, so that switching away and back doesn't reset me to Brush.
5. As a grader, I want Segment's tooltip to give its name, its key and what it does ("Paints into or erases from a segmentation"), so that I learn it from the rail.
6. As a grader, I want Brush, Polygon and Enhance gone from the rail as separate tools, so that the rail shows one tool for one job.
7. As a grader, I want Segment to stay armed after each stroke and after a new segmentation is made, so that I can keep painting without re-arming.

### The "Paint into" list

8. As a grader arming Segment with nothing selected in the viewport, I want the "Paint into" list to open at once in row 1, so that my first action is choosing what to paint into, not reading a refusal.
9. As a keyboard user, I want focus to go into the list's Feature box when it opens at arm time, so that I can type a feature name at once.
10. As a grader, I want the list to hold New first (the Feature box, "In a region box…", "With options…"), then my segmentations on this image, so that a long list of mine never pushes New down.
11. As a grader, I want my group headed "Mine on this image", the word the rest of the viewer uses for my work, so that I find my own in one scan.
12. As a grader, I want each of my entries to show its colour, its feature name and, on a second line, its kind (Binary, Probability, Multi-class, Multi-label), so that I can tell two segmentations of one feature apart.
13. As a grader, I want long names to end with … and show whole on hover and in their accessible name, so that a long list stays readable.
14. As a grader, I want other graders' and model segmentations kept out of the list (they stay in Segmentations), so that the list holds only what I can paint into.
15. As a grader on a B-scan viewport, I want the list to hold only B-scan segmentations, as today, so that I don't pick one that can't be drawn here.
16. As a grader, I want typing in the Feature box to filter the features, so that I find "Geographic atrophy" by typing "geo".
17. As a grader, I want the field to read "Choose a segmentation" while the viewport has no target, so that the bar says what is missing.
18. As a grader, I want the field's tooltip to say "Paint into · I picks the segmentation under the pointer", so that I learn the I key from the field.
19. As a grader, I want I over a mask to make it the target, and on a multi-class target to pick the class under the pointer, so that I can choose from the image.
20. As a grader, I want a Cursor click on one of my masks to make it the target too (part 1's pick rule), so that choosing on the image works with either tool.
21. As a grader, I want Esc to close the open list first, leaving Segment armed, so that one Esc takes back one thing.
22. As a grader, I want the list not to open by itself when the viewport already has a target, so that arming Segment over my work goes straight to painting.

### Making a new segmentation

23. As a grader, I want picking a feature to create a new segmentation on this image at once, as today (a Questionable segmentation, tagged with the subtask on the grading route), so that starting takes one pick.
24. As a grader, I want the field to say "Creating Geographic atrophy…" with a loading mark, and row 2 to say the same as an instruction, so that I know the create is on its way.
25. As a grader, I want the new segmentation to become the target, selected and shown alone, so that I see exactly what I paint into.
26. As a grader whose create failed, I want row 2 to warn "Couldn't create Geographic atrophy. Pick it again to retry" and the field to go back to "Choose a segmentation", so that I know nothing was made and how to retry.
27. As a grader, I want picking the same feature again to retry the create, so that a retry is the same action as the first try.
28. As a grader, I want "With options…" to open today's New segmentation dialog with Placement on Full image, so that I can still choose the type and the feature first.
29. As a grader, I want "+" gone from the Segmentations header, with its popover, the "Creating…" text and the "Couldn't create the segmentation" message, so that making a segmentation starts only from the rail.

### The region box

30. As a grader, I want "In a region box…" to make row 2 say "Drag a box, or click two corners · Esc cancels" as an instruction, with a crosshair pointer, so that I know the next step.
31. As a grader, I want to draw the box by dragging, as today, so that the quick way stays.
32. As a grader who can't drag, I want to draw the box with two clicks, one corner then the opposite corner, with the dashed box following the pointer between them, so that I can start a segmentation in a region box without dragging (review decision 3).
33. As a grader, I want today's New segmentation dialog to open when the box is done, with Placement on Region box and the box's size, so that I confirm the type and the feature there.
34. As a grader, I want the dialog's "Redraw on image" to go back to the same step, taking a drag or two clicks, so that redrawing works the same way.
35. As a grader, I want Esc to cancel the waiting box, before or between its clicks, so that I can back out at any point.
36. As a grader, I want strokes refused while the box is waiting, so that a stray drag doesn't paint into the old target.
37. As a grader, I want a box smaller than 2 image pixels each way ignored, as today, so that a slip doesn't open the dialog.

### Methods and settings

38. As a grader, I want the method as an icon switch (Brush, Polygon, Enhance) in row 1, with each name and key in its tooltip and accessible name, so that I switch methods in one click.
39. As a grader, I want Enhance shown but aria-disabled, with its reason in the tooltip ("Enhance works on probability segmentations only"), unless the target is a probability segmentation, so that I learn why it can't be used.
40. As a grader pressing E on a target that isn't a probability segmentation, I want row 2 to warn with the same reason, so that the key isn't silently ignored.
41. As a grader using Brush, I want, after the method: Paint / Erase as an icon switch, Questionable beside it, a short Size slider, then Dilate / Erode, so that what a stroke writes comes first.
42. As a grader using Polygon, I want Paint / Erase, Questionable and Dilate / Erode, with no Size, as today.
43. As a grader using Enhance, I want Increase / Decrease as an icon switch, then Size, Hardness and Pressure, as today's settings.
44. As a grader, I want X to switch Paint and Erase (Increase and Decrease for Enhance) whatever the method, as today, so that one key flips what a stroke does.
45. As a grader, I want [ and ], or Alt + wheel, to change the size, and holding Space to paint at the pointer, as today.
46. As a grader, I want Questionable and Dilate / Erode to turn off when the target changes or a tool other than Segment is armed, as today, so that a setting for one segmentation doesn't carry into another.

### What a stroke writes stays in sight

47. As a grader, I want Paint / Erase and Questionable never to fold into More, so that what my next stroke writes is always visible (review decision 6).
48. As a grader, I want, when row 1 is full, the target to cut first, down to 120 px, and only then Dilate / Erode and then Size to fold into More, so that the settings that change a stroke's meaning are the last to go.
49. As a grader, I want the method switch and the viewport number never to fold, as part 1 says.
50. As a grader, I want Enhance's Increase / Decrease never to fold, and its Pressure, Hardness and Size to fold in that order, so that Enhance follows the same rule.
51. As a grader, I want row 2's tip to follow the mode ("Drag to paint", "Drag to erase"; for Polygon "Drag round an area to fill it", "… to erase it"), so that row 2 agrees with the switch.

### Class ▾

52. As a grader painting into a multi-class segmentation, I want "Class ▾" right after the target, listing its classes with their colours, so that I pick the class where I pick the target.
53. As a grader painting into a multi-label segmentation, I want "Class ▾" to hold checkboxes, so that a stroke can write several labels, as today.
54. As a grader, I want "Class ▾" never to fold, and its name to cut with … like the target's, so that the class a stroke writes stays in sight.
55. As a grader, I want the Selected pane to keep each class's eye and the "Other classes" slider, so that showing classes stays a per-item option.
56. As a grader, I want the pane's class radios, class checkboxes and "Active class" opacity slider gone, the class I paint always drawn at full opacity, so that the class is chosen in one place.

### Row 2 through the flow

57. As a grader, I want row 2 to say, while the list is open, "Pick what to paint into, or type a feature to start one · I picks the one under the pointer" as an instruction, then "Enter or a click picks the feature and starts a new segmentation" once I type.
58. As a grader painting, I want the tip "Drag to paint · X switches Paint and Erase · [ ] or Alt + wheel sizes the brush", naming the B-scan on an OCT ("Drag to paint on B-scan 26 · …"), so that I learn the keys while I work.
59. As a grader whose target is another grader's, I want row 2 to warn "M. de Vries's segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy", and for a model's "This model segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy", so that I know where the fix is.
60. As a grader whose target is read-only, I want the field to show its owner and name with a lock, so that the bar shows why before I try.
61. As a grader, I want Duplicate to stay only in the Selected pane (no Duplicate in the list or on row 2), so that there is one Duplicate.
62. As a grader in a viewport with no target and the list closed, I want row 2 to warn "Viewport 2 has nothing to paint into. Choose one in the list, or press I over a mask", so that I know how to get one there.
63. As a grader, I want row 2 to wrap rather than cut, as part 1 says, so that the end of a warning ("Pick it again to retry") is never lost.

### Refusals and failures on the image

64. As a grader, I want a stroke refused, on the press, in the three places part 1 gives every refusal (row 2, the viewport's note, the not-allowed pointer), when:
   - the target is read-only;
   - a region box is waiting;
   - the viewport has no target;
   - the create is still running;
   - the viewport's overlays are hidden.
   That way nothing is painted where it can't or shouldn't be.
65. As a grader with Hide overlays pressed in viewport 1, I want row 2 to warn "Overlays are hidden in viewport 1. Show them to paint", so that one click on the toggle is the fix.
66. As a grader holding H, I want the overlays hidden for a peek without refusing or ending my stroke, so that I can check the image under my mask mid-stroke.
67. As a grader whose stroke failed, I want row 2 to warn "Couldn't draw on Geographic atrophy. Try the stroke again" and the viewport's note to say the same, so that I see it where I was looking.
68. As a grader, I want that note to stay, with a close button, until a stroke works or I close it, unlike refusals, which fade, so that a lost stroke isn't missed.
69. As a grader, I want the inline notification across the viewport gone, so that a failed stroke doesn't cover the image.
70. As a grader painting on a B-scan, I want strokes to work as today (no B-scan refusal), so that OCT segmentation isn't blocked.

### Per viewport

71. As a grader, I want each viewport to keep its own target, as today, so that painting in two images doesn't mix them up.
72. As a grader clicking into another viewport with Segment armed, I want row 1 to show that viewport's number and target, or "Choose a segmentation", and the list not to open by itself, so that a click to look doesn't start anything.
73. As a grader, I want the not-allowed pointer over a viewport that has no target, so that I see where I can't paint before I press.

### Undo, save, hide and delete

74. As a grader, I want Ctrl+Z, or Undo in the Selected pane, to take back the last stroke on this image (on an OCT, this B-scan), and Ctrl+Shift+Z or Ctrl+Y, or Redo, to redo it, as today.
75. As a grader whose stroke didn't save, I want the skeleton's toast with Show, and Retry beside "Couldn't save" in the Selected pane, so that I can keep painting and retry when I choose.
76. As a grader, I want to hide a mask with its row's eye, or select it with the Cursor and use Hide on the bar, so that hiding works as for every object.
77. As a grader, I want Delete on the Cursor's bar, in the pane or on the row to open today's danger dialog, opening on Cancel, so that a segmentation never goes by accident.

### Segmentations panel

78. As a grader with no segmentation on this image, I want the empty hint "Use Segment (S) to draw on this image.", hidden while Segment is armed, so that the hint names the tool and never repeats row 2.
79. As a grader, I want other graders' and model segmentations to stay in Segmentations, each read-only with Duplicate in its pane, so that copying one stays a per-item option.

### Hard cases

80. As a grader with 16 images open over two patients, I want the list to keep New on top and scroll "Mine on this image" below it, so that New is one keystroke away however many I have.
81. As a grader with long feature names, I want the target to keep its feature whole down to 120 px before anything folds, so that I can still read what I paint into.
82. As a grader with an OCT beside a fundus, I want each viewport's list to hold only what can be drawn there (B-scan segmentations on the B-scan), so that switching viewports switches the choices.

### Accessibility

83. As a screen-reader user, I want "Paint into" to be an APG editable combobox, with list autocomplete: the Feature box is its input, and its listbox has two groups, New (the features, "In a region box…", "With options…") and "Mine on this image", so that I can type and choose inside the list.
84. As a screen-reader user, I want each entry's second line to be its accessible description, so that the kind is read with the name.
85. As a keyboard user, I want Enter or a click to pick, and Esc to close the list and return focus to the viewport, so that I can paint at once after choosing.
86. As a keyboard user, I want focus to return to the viewport after a pick and after the dialog closes, so that S, X and the size keys work at once.
87. As a screen-reader user, I want the icon switches (method, Paint / Erase, Increase / Decrease) to have accessible names equal to their tooltips, and the selected option to keep `DESIGN.md`'s 1 px `$border-inverse` ring, so that the choice is named and visible.
88. As a screen-reader user, I want Enhance's aria-disabled reason in its accessible description, so that I hear why it can't be used.
89. As a screen-reader user, I want "Class ▾" to be a Carbon Dropdown (multi-class) or a Carbon MultiSelect (multi-label), named "Class", so that the class is reachable like any list.
90. As a screen-reader user, I want row 2's changes (creating, failures, refusals) announced through part 1's polite live region, so that I hear them without moving focus.
91. As a low-vision grader, I want every mask outline drawn on the image to get part 1's 1 px dark halo, so that the outline shows on a bright image.

## Implementation Decisions

### How this part fits

- This part lands on `feature/viewer-layout-build` after the skeleton. It replaces the interim controls the skeleton left for this flow:
  - Brush, Polygon and Enhance in the Make band;
  - "+" in Segmentations and its popover.
- It plugs into the skeleton's mechanisms and adds no parallel ones:
  - the per-tool "can't act" reason;
  - row 2's three kinds;
  - the refusal note;
  - the Esc ladder;
  - the selection row;
  - the one Selected pane shape;
  - the toast;
  - the hidden-overlays refusal.
- The region tickets win over the Segment storyboard where they differ. In particular, Delete on the Cursor's bar is part 1's selection row (Hide, Delete, Options), not the storyboard's two buttons.

### Modules

- **Tool list (registry, keymap, `Workspace`):**
  - one tool id for Segment replaces the three Draw ids, and the Draw group and its last-pick slot go;
  - the `Workspace` holds Segment's method (Brush, Polygon, Enhance), kept for the session;
  - B, L and E arm Segment and set the method; S arms it with the method kept;
  - X, [ ], Alt + wheel and hold Space keep today's meaning, read from the method;
  - Help lists the method keys under Segment;
  - the paint settings (Paint / Erase, Questionable, Dilate / Erode, the sizes) stay in the `Workspace` as today. The reset rule reads "a tool other than Segment" in place of "a tool outside Draw".
- **Segment's "can't act" reason (today's draw binding):** one pure function, the seam its refusals plug into. In order:
  - no target: "Viewport n has nothing to paint into…";
  - a create running;
  - a region box waiting;
  - a model's target;
  - another grader's target;
  - Enhance on a target that isn't a probability segmentation.
  Part 1's hidden-overlays refusal applies on top. Each read-only wording points to Duplicate in the Selected pane.
- **Segment's options bar content (ToolOptionsBar):**
  - **Row 1, in this order:** name, viewport number, "Paint into", Class ▾ (multi-class and multi-label only), method switch, the method's settings, More, Keys.
  - **Brush:** Paint / Erase icon switch, Questionable, short Size slider, Dilate / Erode.
  - **Polygon:** the same without Size.
  - **Enhance:** Increase / Decrease icon switch, Size, Hardness, Pressure.
  - **Folding, by measuring:**
    - the target cuts to 120 px before anything folds;
    - then Dilate / Erode, then Size, fold into More (Enhance: Pressure, Hardness, Size);
    - never folded: the viewport number, "Paint into", Class ▾, the method, Paint / Erase, Increase / Decrease and Questionable.
  - **Row 2:** carries the tip, instruction or warning from the reason function and the flow's state (list open, typing, creating, region box, create failed, stroke failed).
- **The "Paint into" list (new, in the options bar), on bits-ui's Combobox as the existing `ui/combo-box` is:**
  - **What it adds:** that combo box is a 40 px Carbon ComboBox with flat, one-line items. This list adds groups and descriptions.
  - **Closed:** it looks like row 1's other lists, a 24 px Carbon default dropdown field.
  - **Input and groups:** an APG editable combobox with list autocomplete. The Feature box is its input. The listbox has two groups: New, then "Mine on this image".
  - **Entries:** the New group holds the filtered features, then "In a region box…" and "With options…". Mine are two-line entries with the kind as the description.
  - **What it reads:** the global feature list, and the selected viewport's segmentations filtered as today (own only, and B-scan ones on a B-scan viewport).
  - **When it opens:** at arm time when the viewport has no target, taking focus.
  - **A feature pick** creates the segmentation through today's quick-create helper, moved here from the Segmentations popover.
  - **"With options…"** opens today's create dialog.
  - **"In a region box…"** starts the region box step.
  - **Create state per viewport:** busy and failed. Today's segmentation context holds it, and only the bar shows it.
- **Region box (today's region tool):**
  - It takes a drag, as today, or two clicks. A press and release without movement sets the first corner, the dashed box follows the pointer, and the next click sets the opposite corner.
  - Esc cancels at either stage.
  - The 2 px minimum stays.
  - The create dialog's "Draw on image" / "Redraw on image" enters the same step.
  - Part 1's hidden-overlays rule covers the box too (ASSUMPTION).
- **Failed stroke:** today's draw-failed message per viewport feeds row 2's warning and the viewport's note in a sticky form: it has a close button and stays until a stroke works or it is closed. The skeleton's note, which fades and has no close button, is used for refusals. The inline notification across the viewport goes.
- **Class ▾:** the active-class control leaves the Selected pane's multi-feature selector for Segment's row 1. It is a Carbon Dropdown with colour chips for multi-class, and a MultiSelect with checkboxes for multi-label, and it writes today's active indices. The pane keeps each class's eye and "Other classes", and the "Active class" opacity goes.
- **Segmentations panel:**
  - the New popover and its header slot go, with "Creating…" and "Couldn't create the segmentation";
  - the empty hint names Segment (S) and hides while it is armed (part 1's rule);
  - creating still shows the new segmentation alone (today's behaviour on create).
- **Rail (ToolPalette):** Segment S sits in the Make band with `WatsonHealthContourDraw`. The Make band's other tools come with their own specs.
- **`client/DESIGN.md`:**
  - rewrite "Combo box" and "New segmentation popover focus": New lives in Segment's "Paint into" list, which opens at arm time and takes focus, and a pick still creates;
  - extend "Two-line entries" to Segment's list, noting that menu items are taller than the 24 px field (Carbon Dropdown, Specifications: field and option heights match);
  - "Content switcher": Segment's method and Paint / Erase are icon switchers with names in their tooltips;
  - "Notification (inline)": a failed stroke's note stays with a close button, while refusals fade.

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from the map's decisions (ticket 23's Answer, ticket 13's amendments, review decisions 3 and 6), not from the code. At RED, each new assertion must fail against the skeleton's build, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers.** Today's create helper is mocked at its module, as its own tests do. It covers:
  - S, B, L and E arming Segment with the right method, and S keeping the last one;
  - the list opening at arm time with focus in the Feature box, and not opening when a target exists;
  - New first with 20 of mine, and the two groups' roles;
  - typing filtering the features;
  - a pick showing "Creating…", then the new target;
  - a failed create giving row 2's warning and "Choose a segmentation", and the second pick retrying;
  - a read-only target showing the lock and its warning;
  - Enhance's aria-disabled reason;
  - Class ▾ appearing only for multi-class and multi-label targets, and leaving the pane;
  - row 1's order, and at `mockWidth` widths the target cutting before Size and Dilate / Erode fold, with Paint / Erase and Questionable never folding;
  - row 2's tip following Paint / Erase;
  - each viewport keeping its own target;
  - "+" gone from Segmentations and the empty hint hidden while Segment is armed;
  - an axe pass with the list open and with Class ▾ open.
  Prior art: `ToolOptionsBar.test.ts`, `ToolPalette.test.ts`, `keymap.test.ts`, `SegmentationsSection.test.ts`, `SegmentationPane.test.ts`, `MultiFeatureSelector.test.ts`, `createSegmentationHelpers.test.ts`.
- **Seam 2, `viewerOf()`.** It covers:
  - the region box by drag and by two clicks, each opening the dialog with the box;
  - Esc between the clicks cancelling;
  - a stroke refused while the box waits, with overlays hidden, on a read-only target and with no target, writing nothing;
  - holding H not refusing a stroke;
  - a failed stroke setting the viewport's message, kept until the next stroke works;
  - a stroke on a B-scan writing that B-scan.
  Prior art: `bindDrawTool.test.ts`, `cursorDrawing.test.ts`, `viewTools.test.ts`.
- **The reason function** keeps its own unit tests (prior art `drawBinding.test.ts`), because its order decides which refusal a grader sees.
- **Checked by hand on the dev build**, against the Segment storyboard and the decision 6 sheet: the bar's fit at 1440 and 900 px, the dashed box following the pointer, the sticky note's look, the halo on mask outlines.

## Out of Scope

- **The skeleton's mechanisms:** they are part 1 and used here as they are.
- **The other flows, each in its own spec:** ETDRS grid, Registration, Blend and Grading.
- **The narrow window, in part 7:** below 672 px, More going icon only, the tool's name leaving row 1, and the bar at 600 px.
- **Options the map didn't take:**
  - other graders' and model segmentations in the list, read only;
  - the target following the feature into another viewport;
  - a toast for a failed create;
  - a Duplicate item in the list or on row 2;
  - "Show only this";
  - painting while overlays are hidden.
- **A B-scan refusal:** none exists, because painting on a B-scan works.
- **Server changes:** none. Create, draw, save and duplicate use today's endpoints.
- **Number fields for the region box's position:** review decision 2 takes delete and place again, and decision 3 takes two clicks.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 23 "Segment flow, end to end" (Answer and working notes: Q1 A, Q2 A with New on top, Q3 A, Q4 A, Q5 C, three rail icons);
  - ticket 08's Q2 and its amendments Q5 (Advanced… and Region box… move into New, and "+" leaves);
  - ticket 13's Answer and its 2026-12-10 and 2026-12-11 amendments;
  - ticket 18's Q2 B (Class ▾) and Q6 D;
  - the control placement table (TC-08, TC-13, TC-16, TC-30, OB-13 to OB-23, SG-01 to SG-05, SG-27, SG-29 to SG-31, VH-13, KY-14);
  - the reversals page (rows on Segment, the class picker, "+", the failed create and painting unseen);
  - the storyboard `assets/23-segment-flow/` (viewer23);
  - the full-set review: decision 3 (region box by two clicks), decision 6 B′ (sheet `q6-bar/`), Carbon finding 5 (two-line entries), a11y finding 8 (editable combobox), the "Record, don't change" item on the stroke-failure note, and the "Words" items ("Mine"; the empty hint hidden while armed).
- **Review decisions in this spec:** 3 (the region box takes two clicks) and 6 B′ (Paint / Erase as an icon switch, Questionable beside it, a shorter Size, the target cutting before any setting folds).
- **ASSUMPTIONs:**
  - **Wording:** the row 2 wording, including the no-target warning and the Enhance tip; the group heading "Mine on this image" (the storyboard says "yours", and the review asks for "Mine" everywhere).
  - **Folding:**
    - Class ▾ and Increase / Decrease never fold (decision 6's reason applied to them);
    - Enhance folds Pressure, then Hardness, then Size.
  - **The method:** S keeps the last method for the session.
  - **Refusals:**
    - strokes are refused while a create runs;
    - the region box is refused while overlays are hidden;
    - holding H during a stroke peeks and does not end or refuse the stroke (ticket 23), while a press made with H held is refused like the toggle.
  - **Class:** the class you paint is drawn at full opacity once "Active class" goes (ticket 18 Q2 B).
- **Code facts at the baseline (development `72b2c97a`):**
  - **The target:** it is the viewport's selected segmentation (one selection per viewport). The armed Draw tool is mounted in every viewport, each with its own target, and is not-allowed where it has none.
  - **Failures:**
    - a failed create sets a message at the top of Segmentations;
    - a failed stroke sets the viewport's draw-failed message, shown as an inline notification;
    - the region tool ignores boxes under 2 px and opens the dialog on release.
  - **Today's refusal strings** sit in the draw binding: "Select a segmentation to draw", model, another grader's, Enhance.
