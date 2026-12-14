# Viewer layout, part 4: the Registration flow

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)
Part 4 of 7. Part 1 builds what this flow plugs into:
- the options bar's two rows;
- the refusal in three places;
- the Esc ladder ("cancel what's half done", then "go back to the Cursor", then "leave the registration view");
- aria-disabled rail tools with their reason;
- the header;
- the Images panel and strip gestures;
- Overlays rows;
- the selection row and the Selected pane;
- the danger dialog;
- the toast;
- nothing placed while overlays are hidden.

## Problem Statement

Registering two images of one eye today runs through Display, the Point tool and the strip, and the grader has to know the order.

- **Starting happens on the right.** "+" in Display › Registration makes a registration on the selected viewport's image, puts it in use and arms Point (P), without opening the view.
- **Opening is a separate step.** The row's › opens the registration view, and Moving is a guess or empty ("Pick an image in the strip"). Which strip pick fills Fixed or Moving depends on "Strip picks load into" in Display.
- **A new Moving pairs the wrong spots, silently.** A click fills the first empty point number on its image. A new Moving against a Fixed that already has points therefore pairs the wrong spots, and nothing says so.
- **The controls are scattered.** The view's controls (‹ back, the blend mode, both looks) live in Display, which may be closed. Point stays armed after ‹, and Page Down also leaves the view.
- **The view doesn't look different.** Nothing in the header or the bar says which view is open, though more special views will come.
- **Registrations are hard to tell apart.** The rows name only the registration, so a grader can't tell which images a registration links.
- **"Use for OD/OS" is misleading.** It quietly changes which registration's points draw and which registration a blend lines up with. Its toggle sits in a pane where it changes nothing on that viewport.
- **Another grader's registration opens empty.** If it has no points on the selected image, nothing can be done in the view.
- **The Blend cell draws the points** over the alignment it is meant to show.

## Solution

One Registration tool (R) on the rail, and one flow:

1. **R arms Registration.** Its list "Choose a registration" opens in row 1, headed "This eye · OD":
   - this eye's registrations, each with a second line naming every linked image and its pairs;
   - then New registration, which is disabled with its reason when only one image of the eye is open.
2. **Picking one opens the registration view.**
   - The header reads "EyeNED / Registration view", and the view's bar starts with the tool's icon and "Registration view" and ends with Back to grid.
   - Fixed is the selected viewport's image. If the registration has no points there, the view opens on its own best pair among the open images.
3. **Moving:** select the Moving cell, then pick an image in Images or the strip. Images that can't be Moving keep readable text and say why.
4. **A click fills the pair the stepper is on.** The stepper walks pairs, and Delete pair removes both points. A pair saves when both its points are placed, and Esc drops a half-placed point. The Blend cell opens with Hide overlays pressed and refuses clicks.
5. **The view's bar** holds the pair, the blend modes as an icon switch, one Appearance button for both images, and Back to grid.
6. **R's list in the view** switches the registration and keeps Fixed.
7. **Back to grid, or Esc twice,** closes the view and arms the Cursor, with the registration selected and its Overlays row's eye open.
8. **Another grader's registration** opens the same way, read only.

Display's Registration section, "Use for OD/OS", the "In use" tag, Point (P) and "Strip picks load into" go. Registrations become Overlays rows ("Registrations · OD") with an eye.

## User Stories

### Arming R

1. As a grader, I want a Registration tool (R) in the rail's Make band with the `ShapeJoin` icon and the tooltip "Registration  R · Opens the registration view", so that registering starts from the rail like every other creation.
2. As a grader, I want Point (P) gone from the rail, so that registration points are placed only by R in the registration view.
3. As a grader arming R, I want its list to open at once in row 1, after the selected viewport's number, with focus in it, so that my first action is choosing a registration.
4. As a grader, I want the list's field to read "Choose a registration" and its heading "This eye · OD", so that I know the list follows the selected viewport's eye.
5. As a grader, I want row 2 to say "Pick a registration of OD to open it in the registration view, or start a new one" (or "Start a new registration · Fixed is viewport 1's image" when the eye has none), so that I know a pick changes the layout (WCAG 3.2.2).

### R's list

6. As a grader, I want each registration in the list to show its name, then a second line naming every image it links to this one with its pairs with this image ("CF F2 2021 (5), IR (3), FAF (4), UWF (3)"), so that I can tell registrations apart.
7. As a grader, I want the date shown in that line only where a modality repeats, and a long line to end with … and show whole on hover and in its accessible description, so that the line stays short.
8. As a grader, I want another grader's registration to say its owner and "read only" in the same words as the Selected pane's kind line, so that I know before opening it.
9. As a grader, I want New registration as the last entry, so that existing work comes first.
10. As a grader with only one image of this eye open, I want New registration aria-disabled with the reason "Open a second image of this eye to register", and row 2 to warn the same, so that I know what to do.
11. As a grader with two patients open, I want the list to follow the selected viewport's patient and eye, so that I never register images of different eyes.
12. As a screen-reader user, I want the list to be a Carbon Dropdown whose options carry their second line as an accessible description, so that the links are read with each name.

### Opening the view

13. As a grader, I want picking a registration to replace the grid with the registration view: Fixed and Moving above, Blend below, so that I can place pairs side by side.
14. As a grader, I want Fixed to be the selected viewport's image, and Moving the image with the most pairs with Fixed (today's rule), so that reopening lands where my points are.
15. As a grader opening a registration with no points on the selected viewport's image, I want it opened on its own best pair among the open images (the pair of images with the most pairs), so that I never get an empty view I can't use.
16. As a grader picking New registration, I want the registration created with Fixed = the selected viewport's image, and the view opened with Moving empty and the Moving cell selected, so that the next step is picking Moving.
17. As a grader, I want the header to read "EyeNED / Registration view" while the view is open (on the grading route, after the set), so that I always know I'm in a special view.
18. As a grader, I want the view's bar to start with the Registration icon and "Registration view", so that the view names itself where I'm looking.
19. As a keyboard user, I want focus to move to the view's bar when the view opens, so that I can reach its controls at once.
20. As a grader, I want Distance, ETDRS circle, Segment and ETDRS grid greyed on the rail in the view, focusable, with "Not available in the registration view" in their tooltips, and their keys showing that note at the cell's top left (part 1's rule), so that I know why they're off.

### Picking Moving (and Fixed)

21. As a grader, I want the selected cell (Fixed or Moving) to be where an image from Images or the strip goes, so that "Strip picks load into" isn't needed.
22. As a grader, I want an Images row's "Show in Moving" (naming the selected cell), a double-click, Enter or a drag on a row or a strip tile to load that image into the selected cell, so that picking works as everywhere else.
23. As a grader, I want row 2 to say "Pick an image of OD in Images or the strip to make it Moving" while Moving is empty, so that the next step is said.
24. As a grader in the view, I want each Images row's end slot to show only "Fixed", "Moving" or its pairs with Fixed in this registration ("3 pairs"), with no viewport badges or "Not in view", so that I see where points already exist.
25. As a low-vision grader, I want a row that can't be Moving to dim only its thumbnail, keep its text at full contrast, and give the reason in its end slot ("Other eye", "Other patient", "Fixed"), so that I can read why (review a11y 7).
26. As a screen-reader user, I want that reason in the row's accessible description, so that I hear it before I try.
27. As a grader, I want a pick on a row or tile that can't be Moving refused in part 1's three places, with the reason, so that nothing silent happens.
28. As a grader, I want strip tiles that can't be Moving dimmed (picture only) in the view, with the reason in their tooltip and accessible name, so that the strip agrees with Images.
29. As a grader, I want no viewport badges on strip tiles in the view, because the cells' titles say Fixed and Moving.
30. As a grader, I want to change Fixed the same way (select the Fixed cell, pick an image), so that both cells work alike.

### Placing pairs

31. As a grader with R armed in the view, I want row 2 to count toward 3 pairs, "1 of 3 pairs · click a spot in Fixed, then the same spot in Moving", as an instruction, so that I know when the registration lines up.
32. As a grader, I want a click in Fixed or Moving to fill that image's side of the pair the stepper is on, so that a point always pairs with the one I mean.
33. As a grader, I want a click in Fixed when the stepper's pair is full to start a new pair and move the stepper to it, so that adding pairs flows.
34. As a grader picking a new Moving against a Fixed that has points, I want the stepper to start at the first pair missing its Moving point ("Pair 1 of 5 · Moving missing"), so that the existing Fixed points are reused and paired correctly.
35. As a grader with half a pair placed, I want row 2 to say "Click the same spot in Moving to finish pair 2 · Esc takes the point back", so that I know what finishes it.
36. As a grader, I want a pair saved only when both its points are placed, so that nothing half done is saved.
37. As a grader, I want Esc with half a pair placed to drop that point, the next Esc to arm the Cursor and stay in the view, and the one after to leave the view (part 1's ladder), so that each Esc takes back one thing.
38. As a grader, I want ⌘/Ctrl-click to place a point on top of an existing marker, as today, listed under Keys and in Help, so that close points can still be placed.
39. As a grader, I want a drag on a point, with R or the Cursor, to move it, saved on release, so that fixing a point is one drag.
40. As a grader, I want row 2 to become a tip once there are 3 pairs ("4 pairs · click Fixed, then the same spot in Moving, to add a pair · drag a point to move it"), and the Blend cell to line Moving up over Fixed, so that I see the result.

### The stepper and Delete pair

41. As a grader, I want row 1 to hold the registration's name once ("Registration 12 · OD ▾", the same list), then "‹ Pair 3 of 4 ›", then Delete pair, so that the pair I'm on is always named.
42. As a grader, I want ‹ and › to step pairs and centre both cells on the pair, so that I can check each pair.
43. As a grader, I want the stepper's pair to be the view's one selection, and Delete pair (or Del) to remove both its points, so that a bad pair goes in one action.
44. As a grader, I want Ctrl+Z, or Undo in the Selected pane, to take back the last edit to the registration (a point placed, moved or a pair deleted), and Redo to bring it back, so that deleting a pair is safe.
45. As a grader, I want the stepper and Delete pair never to fold, so that they're always in reach.

### The Blend cell

46. As a grader, I want the Blend cell to open with its view bar's Hide overlays pressed, so that the points don't hide the alignment; one click shows them.
47. As a grader, I want a click in the Blend cell with R armed refused in the three places, row 2 warning "Registration places points in Fixed and Moving, not in Blend", so that nothing lands in the wrong cell.
48. As a grader, I want Fixed and Moving to draw their points, and each cell to keep an ordinary view bar (render mode, W/L), so that each image can be adjusted.

### The view's bar

49. As a grader, I want one bar across the top of the view, left to right with dividers:
   - the view's name;
   - the pair: patient and eye once in bold ("P-000417 · OD"), then "Fixed  CF F2 · 2024-03-12" over "Moving  IR · 2024-03-12";
   - the blend modes;
   - Appearance;
   - Back to grid at the end.
   That way the view's controls are beside its images.
50. As a grader, I want the blend modes Overlay, Checker and Flicker as an icon-only content switcher (Opacity, Grid, Flash), with their names in tooltips and accessible names, labelled "Blend", so that the bar stays short (review decision 7).
51. As a grader, I want Play and Swap to join the blend group as tertiary buttons while Flicker is on, as today, so that flicker can be paused and swapped.
52. As a grader, I want one Appearance button opening a popover with a Fixed section and a Moving section, each headed with its image and "in every blend with this image", holding Tint, Tint colour, Opacity, Invert and a Reset, so that both images' looks are in one place.
53. As a grader, I want "Fixed look" and "Moving look" gone, and the word "look" gone from the UI, so that the button can't be read as picking Fixed or Moving.
54. As a grader, I want Back to grid as a tertiary button (label, then the Return icon) that never folds or shortens, so that the way out is always visible.
55. As a grader, I want the bar, when it is full, to fold by measuring: first the pair text (the cells' titles say it), then the name's word (the icon stays; the header names the view), so that nothing runs off the window.
56. As a keyboard user, I want the Appearance popover to be a non-modal dialog (focus moves in, Esc closes it, focus returns to the button), so that it follows part 1's popover rule.

### Switching in the view

57. As a grader, I want R's list in the view to switch the registration, keeping Fixed and loading its points, with Moving as the image with the most pairs with Fixed or empty, so that another registration of the same image is two clicks.
58. As a grader, I want New registration in that list to start a new registration from this Fixed with Moving empty, so that I don't have to leave the view.
59. As a grader, I want row 2 to say "Pick a registration to show it here with the same Fixed, or start a new one from this Fixed" while that list is open.

### Leaving

60. As a grader, I want Back to grid to close the view and arm the Cursor, so that both ways out end in the same state.
61. As a grader, I want Page Down not to leave the view, so that a paging key doesn't close my work.
62. As a grader, I want the grid to come back with the registration just worked on selected, its Overlays row's eye open so that the Fixed viewport shows its points, and the Cursor's bar naming it ("Registration 12 · OD") with Hide, Delete and Options, so that I see the result and can act on it at once.
63. As a keyboard user, I want focus on the Fixed image's viewport after leaving, so that keys act on the image.

### Registrations in Overlays

64. As a grader, I want this eye's registrations as rows under "Registrations · OD" in Overlays, each with an eye and Delete, so that registrations are listed like every other overlay.
65. As a grader, I want a registration row's eye to show its points on that viewport, rows starting with the eye closed except the one just worked on, so that points appear only when I ask.
66. As a grader, I want the empty hint "Use Registration (R) to add one." (or "Open another image of this eye to add one." with one image), hidden while R is armed, so that the hint names the tool.
67. As a grader, I want "Use for OD/OS", the "In use · OD" tag, "+" and "›" gone, so that nothing eye-wide is left on the right and nothing starts there.
68. As a grader, I want the cross-hair and the grids "Linked from registered images" to keep using every saved registration of the eye, as today, so that this change doesn't move them.
69. As a grader with a blend on before the Blend part lands, I want it lined up by the newest registration with points on both images, so that removing "Use for" leaves blends working.

### The Selected pane and saving

70. As a grader, I want a registration's pane in part 1's shape: name; "Registration · owner · save state" with Retry beside "Couldn't save"; Undo, Redo … Delete; then its points per image, so that it reads like every pane.
71. As a grader, I want "Edit with › Point" gone from the pane, because R in the view edits points.
72. As a grader whose pair didn't save, I want part 1's toast with Show, Show opening Overlays with the registration selected and Retry beside "Couldn't save", and placing to go on meanwhile, so that a failed save never stops me.
73. As a grader, I want deleting a registration (Cursor's bar, pane or row) to open today's danger dialog, opening on Cancel.

### Read-only registrations

74. As a grader opening another grader's registration, I want row 2 to warn "Read only: A. Jansen's registration. Step through its pairs; placing is off", so that I know I can only look.
75. As a grader, I want the stepper to walk its pairs, Delete pair absent, and a click in Fixed or Moving refused in the three places, so that it can't be changed by accident.
76. As a grader, I want its points not to move on a drag (a drag pans), as part 1 says for read-only objects.

### Hard cases

77. As a grader with five images of OD open, I want the Images panel in the view to list them with pairs and dimmed others, so that choosing Moving among many is clear.
78. As a grader with 16 images over two patients, I want R in viewport 5 (the second patient's OD) to list only that patient's OD registrations and offer New with their OD images, so that patients never mix.
79. As a grader, I want long image names in R's list and the bar's pair text to end with … and show whole on hover, so that long names never push Back to grid off.

### Accessibility

80. As a screen-reader user, I want the stepper's buttons named "Previous pair" and "Next pair" and its text a live status ("Pair 3 of 4"), so that I hear where I am.
81. As a screen-reader user, I want row 2's changes (pair counts, half pairs, refusals, read-only) announced through part 1's polite live region.
82. As a keyboard user, I want the view's bar reachable as one group of Tab stops in reading order, ending with Back to grid, so that the way out is predictable.
83. As a low-vision grader, I want registration point markers to keep part 1's 1 px dark halo and 24 px hit area, with each pair numbered on both images, so that pairs are told by number, not colour alone.

## Implementation Decisions

### How this part fits

- This part lands on `feature/viewer-layout-build` after the skeleton. It replaces the interim controls the skeleton left for this flow:
  - Point (P) in the Make band;
  - Display's Registration section, with "Use for OD/OS", "+", "›" and the registration view's controls.
- Display is deleted by whichever of this part and the Blend part lands last. If this part lands first, Display keeps only its Blend section.
- The region tickets win over the Registration storyboard where they differ.
- Review decision 8 gives the registration part 1's selection row (name, Hide, Delete, Options). The storyboard draws the name only.

### Modules

- **Tool list (registry, keymap, `Workspace`):**
  - Point (P) is replaced by Registration (R, `ShapeJoin`);
  - Help lists R's keys (click, drag, ⌘/Ctrl-click, ‹ ›, Del for Delete pair, Esc);
  - the registration view's state stays in the `Workspace`.
- **Registration view state (`Workspace`):**
  - **Opening:** it no longer arms a tool by itself. R is armed when the view opens from its list, and the view stays open when the Cursor is armed, until Back to grid or the ladder's last Esc.
  - **Leaving:** it arms the Cursor and selects the registration on the Fixed viewport, with its row's eye open.
  - **Picks:** "Strip picks load into" goes. The selected cell is the target, and a strip or Images pick loads into it.
  - **Page Down** no longer leaves.
  - **Opening rule:** the registration's points on the selected viewport's image, else its best pair among the open images.
- **R's list (options bar):** a Carbon Dropdown of this eye's registrations with two-line options (the linked images and pairs as each option's description), then New registration (aria-disabled with its reason). The same component switches the registration inside the view. Building the second line is a pure function over a registration's form data and the open images. It is a seam with its own unit tests: dates only where a modality repeats, and the pair counts.
- **R's "can't act" reason:** a pure function, the seam its refusals plug into:
  - in the grid: one image of the eye;
  - in the view: the Blend cell, read only, and a pick that can't be Moving or Fixed;
  - part 1's hidden-overlays refusal on top.
- **Pairing (today's registration point tool and point placing):**
  - the view holds a current pair index (the stepper), which is its one selection;
  - a click fills that pair's side on the clicked image, and a click in Fixed with the pair full appends a new pair and moves the stepper;
  - on a new Moving, the stepper starts at the first pair missing its Moving point;
  - nothing saves until both points of a pair exist, and Esc drops a half pair;
  - Delete pair removes both points as one edit, at once (ASSUMPTION: no dialog, undoable);
  - every edit goes into part 1's per-object undo history for the registration.
  This replaces today's "fill the first empty number on its image".
- **View bar (new, replacing the registration view panel in Display):**
  - **Order:** name, pair text, blend icon switch, with Play and Swap while Flicker is on, Appearance, Back to grid.
  - **Folding, by measuring:** first the pair text, then the name's word. Back to grid never folds.
  - **Appearance:** one popover with Fixed and Moving sections, today's look settings and a Reset per section.
- **Header (WorkspaceHeader):** while the view is open, the header shows the view's name after the product name. On the grading route the name follows the set.
- **Images panel and strip, while the view is open:**
  - **Images rows:** each end slot shows only Fixed, Moving or the pairs with Fixed. A row that can't be the selected cell's image dims its thumbnail only, with the reason in the end slot and in its accessible description.
  - **Strip tiles:** they dim the same way, with the reason in the tooltip, and show no badges.
  - **Picks:** a refused pick goes through the refusal.
- **Blend cell:** opens with Hide overlays pressed, the only cell or viewport that opens with a view-bar state set. A click with R armed is refused.
- **Overlays (today's registration section moves here):**
  - **Rows:** "Registrations · OD" rows with an eye and Delete.
  - **Eye:** the eye is per viewport and draws that registration's points there. It replaces "Use for": a viewport draws only the registrations whose eye is open there.
  - **What goes:** the "In use" state for points, "+", "›" and the tag.
  - **Blends:** until the Blend part adds "Lined up by", a blend lines up by the newest registration with points on both images. The cross-hair and linked grids keep using every registration.
- **Selected pane (today's pointset pane):** part 1's shape, with Use for and Edit with removed. Its points stay listed per image.
- **`client/DESIGN.md`:**
  - add or extend "Two-line entries" for R's list (Carbon Dropdown option text is "brief, accurate, and not descriptive");
  - rewrite "Content switcher" to say the blend modes are icon only, names in tooltips;
  - a row for the view's name in the header (Carbon Global header, Sense of place).

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from ticket 22's Answer and working notes, ticket 15's Q5 B with its amendments, and review decision 7 F, not from the code. At RED, each new assertion must fail against the skeleton's build, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers.** It covers:
  - R opening its list with focus, the heading, the two-line options, and New aria-disabled with one image;
  - a pick opening the view with the header and the bar naming it;
  - focus on the bar;
  - the bar's order, the icon switch's names, Play and Swap only with Flicker, one Appearance popover with two sections, and Back to grid never folding at `mockWidth` widths;
  - Images rows' end slots and dimmed thumbnails with their reasons in the view;
  - a refused pick;
  - the strip without badges;
  - R's list in the view keeping Fixed;
  - Back to grid and Esc twice both ending with the Cursor armed and the registration selected, its row's eye open;
  - Page Down not leaving;
  - Overlays rows with eyes, and "+", "›", "In use" and "Use for" gone;
  - the empty hint hidden while R is armed;
  - the read-only warning;
  - an axe pass on the view, the list and the popover.
  Prior art: `WorkspaceFrame.test.ts`, `WorkspaceHeader.test.ts`, `ImagesPanel.test.ts`, `ThumbnailStrip.test.ts`, `LayersPanel.test.ts`, `ToolOptionsBar.test.ts`, `workspace.test.ts`.
- **Seam 2, `viewerOf()` with two viewers for Fixed and Moving.** It covers:
  - a click filling the stepper's pair on its image;
  - a click in Fixed with the pair full starting a new pair;
  - a new Moving starting at the first pair missing its Moving point;
  - nothing saved for a half pair, and Esc dropping it;
  - Delete pair removing both points, and Undo bringing them back;
  - ⌘/Ctrl-click placing on top of a marker;
  - a click in the Blend cell refused;
  - a read-only registration refusing clicks and drags;
  - a click refused with overlays hidden.
  Prior art: `PointTool.test.ts`, `bindRegistrationPointTool.test.ts`, `pointsets.test.ts`.
- **Pure functions with their own unit tests:**
  - the list's second line (pairs per linked image, dates only where a modality repeats);
  - the opening rule (best pair);
  - the stepper's start on a new Moving.
  Their order and counting can be wrong in ways review would miss.
- **Checked by hand on the dev build**, against the Registration storyboard and the decision 7 sheet: the bar at 1440 px with and without a side panel, and at 900 px; the Blend cell's alignment; the dimmed thumbnails; the halo on markers.

## Out of Scope

- **The skeleton's mechanisms**, used as they are.
- **The other flows**, each in its own spec: Segment, ETDRS grid, Blend and Grading. The Blend part adds the blend's "Lined up by" and the viewport blend from the rail.
- **The narrow window, in part 7:** below 672 px, the view's bar at 600 px, and the tool's name leaving row 1.
- **Linking and alignment:** linking viewports, and choosing which registration lines up the cross-hair and linked grids (GitHub issue 377).
- **Options the map didn't take:**
  - "New registration ▸" listing Moving images;
  - R staying armed in the grid with an "Open view" button;
  - Esc leaving at once;
  - a coloured view bar;
  - Fixed always the selected viewport's image;
  - points drawn in the Blend cell;
  - "Fixed look" and "Moving look" buttons;
  - a "Looks ▾" menu.
- **Imported and computed registrations:** DICOM, Heidelberg and photo-locator registrations load as today. They aren't Registration rows today (the rows list point-pair registrations only) and don't become rows here, and they keep feeding the cross-hair and linked grids.
- **Server changes:** none. The pointset form annotation and its saver stay.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 22 "Registration flow, end to end": Answer, working notes and the design review `assets/22-registration-flow/review-2026-12-10.md`, with its amendments from tickets 24 (Esc drops half a pair), 26 (Blend lists the registration's other image first after Back to grid) and 29 (⌘/Ctrl-click stays);
  - ticket 05 Q13 and Q15 (R takes over P for registrations);
  - ticket 08's amendment Q4 (R's picker with New);
  - ticket 11's 2026-12-11 amendment (the view's name in the header);
  - ticket 12 (R, `ShapeJoin`, aria-disabled tools in the view);
  - ticket 13's Registration row and amendments;
  - ticket 15's Q5 B with its amendments;
  - ticket 17 (registrations as Overlays rows);
  - ticket 18's Q4 C (Use for OD/OS goes);
  - ticket 27 (one gesture, the arrow);
  - the control placement table (TP-16, OB-24 to OB-26, TC-18 to TC-23, GS-10, GS-11, DP-01 to DP-08, DP-31 to DP-43, LP-02, KY-18);
  - the reversals page;
  - the storyboard `assets/22-registration-flow/` (viewer22);
  - the full-set review: decision 7 F (sheet `q7-regbar/`), decision 8 (the selection row), a11y 7 (dim only the thumbnail; reason in the end slot), Carbon 5 (two-line entries), UX 7 ("Mine" and owner wording).
- **Review decisions in this spec:**
  - 7 F (blend modes icon only; one Appearance button; fold the pair text, then the name's word; Back to grid never folds). The Blend part applies the same rule to its own bar and pane.
  - 8, for registrations.
- **ASSUMPTIONs:**
  - **Wording:** the row 2 and list wording.
  - **The list's second line:** the date shows only where a modality repeats.
  - **Opening:** "best pair" means the most pairs among the open images.
  - **Pairing:** a click in Moving with the stepper's pair full also starts a new pair. The ticket states the rule for Fixed only.
  - **Delete pair:** it acts at once, with no dialog, and is undoable.
  - **Overlays rows:** registration rows start with the eye closed, except the one just worked on.
  - **Blends before the Blend part:** a blend lines up by the newest registration with points on both images (ticket 18 Q4).
  - **Appearance:** each of its sections has its own Reset.
  - **Strip tiles:** a tile that can't be the cell's image carries its reason in its tooltip.
- **Code facts at the baseline (development `72b2c97a`):**
  - **Starting and opening:** New registration in Display creates the pointset on the selected viewport's image, puts it in use and arms P without opening the view. "›" opens the view, with Moving set by `defaultMoving` (the image with the most pairs with Fixed) or empty.
  - **Pairing:** pairs match by order (point n with point n, `pairCount`), and a click fills the first empty number on its image.
  - **Leaving:** closing the view keeps the armed tool.
  - **"Use for OD/OS":** it sets the eye's current registration in memory. Two things read it: the points drawn on a viewport with no registration selected, and which registration an Overlay, Checker or Flicker blend lines up with. The cross-hair, linked grids and the Series blend use every registration, the last loaded winning.
  - **Save failures:** a failed save shows only in the pane header (save status with Retry).
