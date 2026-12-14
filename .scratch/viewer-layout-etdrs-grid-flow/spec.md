# Viewer layout, part 3: the ETDRS grid flow

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)
Part 3 of 7. Part 1 builds what this flow plugs into:
- the options bar's two rows;
- the refusal in three places;
- the Esc ladder with "cancel what's half done";
- one-shot hand-back to the Cursor;
- the Cursor editing grids (body drag keeps the size, handle drag moves one point);
- undo per object;
- the selection row and the Selected pane;
- the danger dialog;
- nothing placed while overlays are hidden.

## Problem Statement

Placing an ETDRS grid today is a slot model that writes into whatever grid is selected.

- **Starting happens on the right.** A new grid starts from "+" in Overlays › ETDRS grids. It POSTs an empty grid, hides the other grids, selects the new one, sets Fovea and arms G.
- **G with nothing selected starts with a refusal.** It says "Select an ETDRS grid to place", and a click does nothing.
- **The step is the grader's job.** G places whichever point "Point to place" (Fovea | Disc edge) names. The point never moves on by itself, so the grader switches to Disc edge with the bar or ] before the second click.
- **Half a grid is saved.** A grid with only its fovea is saved, and Esc has no grid step. Del over a landmark removes one point.
- **G never ends.** It stays armed after the grid is done, so another click moves the disc edge again.
- **Placing works unseen.** With overlays hidden (the toggle or H held), G still places and drags points.
- **The B-scan refusal is vague.** It reads "Place ETDRS goes on a fundus or en-face image. Select one." and doesn't say which viewport would take the grid.

## Solution

G makes a new grid each time, in two clicks, and hands back to the Cursor:

1. **G arms ETDRS grid.** Nothing needs selecting first.
   - Row 1 holds the viewport number, the steps as text ("1 Fovea › 2 Disc edge", the current step marked) and Radius fraction, tagged "every grid".
   - Row 2: "1 of 2 · Click the fovea".
2. **The first click places the fovea.** The other grids in that viewport hide and stay hidden, and their eyes bring them back. The bar steps on by itself: "2 of 2 · Click the disc edge · Esc cancels the grid". Esc drops the fovea, and nothing is saved.
3. **The second click places the disc edge** and saves the whole grid. The Cursor comes back with the grid selected, and the Cursor's bar names it with Hide, Delete and Options.
4. **The Cursor moves it.** A drag inside the grid moves all of it; a drag on the fovea or the disc edge moves that point (part 1).
5. **Radius fraction** is changed with G, the field, then Esc.
6. **Ctrl+Z or Undo** takes back the last edit, stopping at the grid as placed.
7. **Delete** opens today's danger dialog.
8. **A click is refused**, as every refusal, on a B-scan (row 2 names the viewports that take a grid) and while the viewport's overlays are hidden.

"+" leaves Overlays. Fovea | Disc edge, its [ ] keys, and Del over a landmark go.

## User Stories

### Arming G

1. As a grader, I want G on the rail named "ETDRS grid", in the Make band, with the `Target` icon, so that the tool says what it makes.
2. As a grader, I want G's tooltip to say "ETDRS grid (G): makes a new grid; click the fovea, then the disc edge", so that I learn the two steps from the rail.
3. As a grader, I want G to need nothing selected first, so that a grid is two clicks from the rail.
4. As a grader, I want G to make a new grid every time, never writing into a selected one, so that placing never changes a grid I already have.
5. As a grader, I want G greyed with its reason on hover and focus while the registration view is shown (part 1's aria-disabled rule), so that I know why it can't be used there.

### The bar while placing

6. As a grader, I want row 1 to show the viewport number, then the steps as text, "1 Fovea › 2 Disc edge", with the current step marked, so that I see where I am.
7. As a low-vision grader, I want the current step's number in a filled circle on `#0f62fe` with white text, so that it has enough contrast (review a11y 6).
8. As a grader, I want the steps never to fold or cut, so that the step is always readable.
9. As a grader, I want Radius fraction on G's bar, tagged "every grid" (Carbon tag tokens), as a number field that applies when committed, so that I know it changes every grid in the viewer.
10. As a grader, I want row 2 to say "1 of 2 · Click the fovea" as an instruction, then "2 of 2 · Click the disc edge · Esc cancels the grid", so that the next action and the way out are always said.
11. As a grader, I want the Fovea | Disc edge switch and its [ and ] keys gone, so that I never have to pick the step myself.
12. As a grader with focus in Radius fraction, I want row 2 to tip "Radius fraction applies to every grid · Esc leaves without starting a grid", so that I know G can be left without making anything.

### Placing

13. As a grader, I want the first click to place the fovea and the bar to step to the disc edge by itself, so that placing is two clicks with no switching.
14. As a grader, I want the fovea alone to draw only its mark, with no rings, so that a half grid doesn't look finished.
15. As a grader, I want a press on the fovea's mark at step 2 to drag the fovea, so that I can fix it before placing the disc edge.
16. As a grader, I want the second click to place the disc edge, draw the rings (fovea to disc edge × Radius fraction = 3 mm; rings 1, 3 and 6 mm), and save the grid in one save, so that a grid exists only when it is whole.
17. As a grader, I want holding Space to place the current step's point at the pointer, as today, so that the keyboard way of placing stays.
18. As a grader, I want no grid row to appear in Overlays until the disc edge is placed, so that the list holds only whole grids.
19. As a grader, I want the new grid tagged with this task's subtask on the grading route, as today, so that it counts for the task.

### Other grids while placing

20. As a grader, I want every other grid in the viewport (the AI grid, other graders', my earlier ones, linked ones) to hide at G's first click and stay hidden, so that I place without anchoring on someone else's.
21. As a grader, I want each hidden grid's eye in Overlays to bring it back, so that comparing is one click per grid.
22. As a grader who presses G only to change Radius fraction, I want nothing hidden, because no click was made, so that checking the setting changes nothing on screen.
23. As a grader, I want the selected grid to stay selected if I press G and then Esc without clicking, so that a look at Radius fraction doesn't lose my selection.

### Esc and leaving half way

24. As a grader, I want Esc after the fovea to cancel the grid: the fovea mark goes, nothing is saved, and G stays armed at step 1, so that one Esc takes back one thing (part 1's ladder).
25. As a grader, I want a second Esc at step 1 to go back to the Cursor, so that Esc keeps working down the ladder.
26. As a grader, I want arming another tool after the fovea to cancel the half grid too, so that nothing half done is ever saved.
27. As a grader, I want a click in another viewport after the fovea to cancel the half grid and start the grid there, so that a grid always lies in one image.
28. As a grader, I want Del or Backspace over a landmark to do nothing, so that a grid is removed only whole, with Delete.

### Back to the Cursor

29. As a grader, I want the Cursor to come back with the new grid selected once the disc edge is placed, so that I can check or fix it at once (one-shot, as Distance).
30. As a grader, I want the Cursor's bar to name the grid with its row's name ("Mine · grid 3"), then Hide, Delete and Options, so that I know which grid I made (review UX 7).
31. As a keyboard user, I want focus on the viewport after the hand-back, so that the next key acts on the image.
32. As a grader, I want G again to start another new grid, in the same viewport or another, so that two grids take G, two clicks, G, two clicks.

### Editing with the Cursor

33. As a grader, I want a drag inside a selected grid to move all of it with its size kept, so that I never need Keep grid size.
34. As a grader, I want a drag on the fovea or the disc edge handle to move only that point, the rings following, so that I can resize it.
35. As a grader, I want each move saved on release, so that a move isn't lost.
36. As a grader with several grids on one image, I want a click to pick the grid whose ring or handle is nearest to the pointer, so that overlapping grids can still be told apart.
37. As a grader, I want another grader's grid, the AI grid and linked grids to select but not move, with the row 2 tip "<name>'s grid can't be moved · drag to pan · Esc deselects", so that I can inspect them safely.
38. As a grader who can't drag, I want delete and G's two clicks to be the way to put a grid somewhere else at any size, so that moving a grid never needs a drag (review decision 2).

### Radius fraction

39. As a grader, I want one Radius fraction for the whole viewer (default 0.85, this session only), sizing every grid including the AI's and linked ones, as today, so that every grid reads the same.
40. As a grader, I want Radius fraction on the ETDRS circle's bar too, tagged "every grid" (part 1), and nowhere else, so that the setting lives with the tools whose placing it changes.
41. As a grader changing Radius fraction for grids already placed, I want G, the field, then Esc to be enough, so that changing it starts nothing.

### Undo, save and delete

42. As a grader, I want Ctrl+Z, or Undo in the Selected pane, to take back the last move or reshape of the selected grid, and Redo to bring it back, so that experimenting is safe.
43. As a grader, I want Undo to stop at the grid as placed and never delete it, so that undo can't remove saved work.
44. As a grader, I want a Radius fraction change left alone by Undo, because it is a setting, not an edit of the grid.
45. As a grader whose grid didn't save on the disc edge click, I want row 2 to warn "Couldn't save the grid. Click the disc edge again to retry · Esc cancels", with the grid still drawn, so that I retry with the same action and lose nothing.
46. As a grader whose move didn't save, I want part 1's toast with Show, and Retry beside "Couldn't save" in the pane, so that later failures work as for every object.
47. As a grader, I want Delete on the Cursor's bar, in the pane or on the row to open today's danger dialog ("Deletes the grid with its fovea and disc edge. This can't be undone."), opening on Cancel, so that a grid never goes by accident.
48. As a grader, I want nothing selected after a delete and the bar back to its tip, so that the bar never names a grid that's gone.

### Refusals

49. As a grader clicking on a B-scan with G, I want the click refused in the three places, with row 2 warning "An ETDRS grid goes on a fundus or en-face image, not a B-scan. Click in viewport 1 or 3" (naming the open viewports that take one) and the note "An ETDRS grid goes on a fundus or en-face image", so that I know where to go.
50. As a grader on a B-scan with no viewport that takes a grid, I want row 2 to say only the first sentence, so that it never names a viewport that doesn't exist.
51. As a grader with Hide overlays pressed in the viewport, I want a click with G refused, with row 2 warning "Overlays are hidden in viewport 1. Show them to place a grid", so that I never place unseen.
52. As a grader holding H, I want the overlays hidden for a peek without ending or refusing the placing, while a click made with H held is refused like the toggle, so that peeking stays safe.
53. As a grader, I want the refusals "Select an ETDRS grid to place", "Another grader's grid can't be edited." and "This grid is on another image." gone from G, because G always makes its own grid.

### Overlays panel

54. As a grader, I want "+ New ETDRS grid" gone from Overlays › ETDRS grids, so that grids start only from the rail.
55. As a grader with no grid on this image, I want the empty hint "Use ETDRS grid (G) to place the fovea and disc edge.", hidden while G is armed, so that the hint names the tool.
56. As a grader, I want the grid rows as today (AI grid, mine by number, other graders' by creator, "Linked from registered images"), each with its eye and Delete, and "Mine" for my own (part 1), so that the list stays familiar.

### Hard cases

57. As a grader with a CF of each eye open, I want G in viewport 2 (OS) to place there, with no laterality check, as today, while viewport 1 keeps its own grid and selection.
58. As a grader with 16 images over two patients and long creator names, I want rows to cut with … and show whole on hover, and the Cursor's bar to name the selected grid by its row's name, so that two grids are never confused.

### Accessibility

59. As a screen-reader user, I want the steps text to expose the current step (aria-current="step" on it), so that I hear which step I'm on.
60. As a screen-reader user, I want row 2's step changes, the save failure and the refusals announced through part 1's polite live region, so that I follow the steps without looking.
61. As a keyboard user, I want Radius fraction reachable by Tab from the bar, committing on Enter or blur, with Esc in the field leaving the field first, so that the setting works by keyboard.
62. As a low-vision grader, I want the fovea and disc edge marks and the rings to keep part 1's 1 px dark halo, and each handle a 24 px hit area, so that they show and can be grabbed on a bright image.

## Implementation Decisions

### How this part fits

- This part lands on `feature/viewer-layout-build` after the skeleton. It replaces the interim controls the skeleton left for this flow:
  - Place ETDRS grid in the Make band, with its slot model;
  - "+" on the ETDRS grids type in Overlays.
- **What it reuses from the skeleton:**
  - the Cursor's grid editing, with its pick order;
  - undo per object;
  - the selection row and the Selected pane;
  - the Esc ladder;
  - the hidden-overlays refusal;
  - the one-shot hand-back that Distance already uses.
- The region tickets win over the ETDRS storyboard where they differ.

### Modules

- **Tool list (registry, keymap, `Workspace`):**
  - Place ETDRS grid is renamed "ETDRS grid" (G, `Target`), and its tooltip and Help keys change;
  - the slot state and its [ ] keys go, with the Del-over-landmark key;
  - G joins Distance in the `Workspace`'s one-shot hand-back: when the grid is saved, the Cursor is armed with the grid selected;
  - Radius fraction stays one `Workspace` value for the session.
- **G's "can't act" reason (today's grid binding):** a pure function, the seam its refusals plug into. It is left with one reason of its own:
  - **On a B-scan:** the wording names the open viewports that take a grid, and drops that clause when none do.
  - **Hidden overlays:** part 1's refusal applies on top.
  - **What goes:** "no grid selected", "another grader's" and "another image" go, and the grid binding no longer names a target grid.
- **The placing tool (today's ETDRS tool binding):** today it writes into a selected grid. It becomes a creation tool with a local draft and three steps:
  - **Step 1:** a click places the draft's fovea and hides every other grid in the viewport through today's hide-all (the same call "+" makes today).
  - **Step 2:** a press on the draft's fovea drags it; any other click places the disc edge.
  - **Disc edge placed:** the grid is created in one request with both points. The request is today's create call, carrying `form_data` with fovea and disc edge in place of `{}`, plus the subtask on the grading route. The new grid is shown and selected, and the hand-back runs.
  - **A failed create** keeps the draft drawn, and row 2 shows the warning. The next disc-edge click retries.
  - **Cancelling:** Esc, arming another tool, or a click in another viewport throws the draft away; the click in another viewport starts a new draft there.
  - **Nothing saves before the disc edge.** Keep grid size's code goes.
- **Options bar content (ToolOptionsBar):**
  - **Row 1:** the viewport number; the steps text, which never folds; Radius fraction with its "every grid" tag, which folds into More when the bar is full; More; Keys.
  - **Row 2:** the step instructions, the save warning and the refusals.
- **Cursor picking:** among grids, the nearest ring or handle wins. This goes into part 1's pick order.
- **Overlays panel (ETDRS grids section):**
  - the "+" action and its create function go;
  - the empty hint names G and hides while G is armed (part 1's rule);
  - the rows are as today.
- **`client/DESIGN.md`:**
  - remove Fovea | Disc edge from the "Content switcher" row;
  - the steps text with the current step's circle on `#0f62fe`: check with carbon-mcp, when building, whether it needs a deviation row, and add one if it does.

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from ticket 24's Answer, ticket 13's G row and amendments, and review decision 2, not from the code. At RED, each new assertion must fail against the skeleton's build, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers.** It covers:
  - G armed with nothing selected, showing the steps with step 1 current and row 2's instruction;
  - Radius fraction tagged "every grid";
  - the Fovea | Disc edge switch and [ ] gone;
  - Esc at step 1 going back to the Cursor with the selection kept;
  - "+" gone from ETDRS grids, and the empty hint hidden while G is armed;
  - the B-scan refusal naming the right viewports, and only the first sentence when none take a grid;
  - an axe pass at step 1 and step 2.
  Prior art: `ToolOptionsBar.test.ts`, `ToolPalette.test.ts`, `keymap.test.ts`, `EtdrsSection.test.ts`, `gridLayers.test.ts`.
- **Seam 2, `viewerOf()`.** The create call is mocked at the data module, as `EtdrsSection.test.ts` does. It covers:
  - two clicks creating one grid with both points in one request, then the Cursor armed with it selected;
  - the first click hiding the other grids in that viewport;
  - Esc after the fovea making no request and removing the mark;
  - arming another tool after the fovea making no request;
  - a press on the draft fovea at step 2 dragging it, not placing the disc edge;
  - a failed create keeping the draft, with the next click retrying;
  - a click refused with overlays hidden and on a B-scan, making no request;
  - the nearest-grid pick among overlapping grids;
  - Undo after a move restoring the grid, and Undo not deleting it.
  Prior art: `bindEtdrsTool.test.ts`, `Measure.test.ts` (Distance's hand-back), `PointTool.test.ts`, `ETDRSGridItemOverlay.test.ts`.
- **The reason function** keeps its unit tests (prior art `gridLayers.test.ts` › gridBinding), because its wording names viewports.
- **Checked by hand on the dev build**, against the ETDRS storyboard: the step circle's look, the fovea-only mark, the rings after the disc edge, the other grids hiding, the halo.

## Out of Scope

- **The skeleton's mechanisms**, used as they are: grid editing under the Cursor, undo per object, the selection row, the pane, the Esc ladder, the toast and the hidden-overlays refusal.
- **The other flows**, each in its own spec: Segment, Registration, Blend and Grading.
- **The narrow window, in part 7:** below 672 px, the tool's name leaving row 1 and Radius fraction folding.
- **Options the map didn't take:**
  - G finishing a selected unfinished grid;
  - a "Place disc edge" button;
  - the other grids staying shown, or coming back by themselves;
  - Radius fraction on the Cursor's bar or in the grid's pane;
  - G releasing Hide overlays;
  - placing unseen.
- **New features:**
  - a Radius fraction per grid, or "Save to Defaults";
  - fixed mm presets;
  - a laterality check.
- **Changes to the ETDRS circle:** part 1 has its bar.
- **Server changes:** none. The create call is today's, sent once with both points.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 24 "ETDRS grid flow, end to end" (Answer and working notes: Q1 B, Q2 A, Q3 B, Q4 C), with its 2026-12-14 amendment from ticket 29 (TC-27 goes);
  - ticket 08's Q1 and Q3 (G makes grids, one-shot) and its 2026-12-11 amendment (Esc cancels the fovea);
  - ticket 13's G row and its 2026-12-11 amendment;
  - ticket 18's Q5 C (Keep grid size goes; body and handle drags);
  - the control placement table (TP-17, OB-12, OB-27 to OB-30, TC-24, TC-25, TC-27, KY-11, OV-01 to OV-07, OV-10 to OV-12);
  - the reversals page (rows on G's bar, saving on the disc edge, hiding the others, placing unseen, "+");
  - the storyboard `assets/24-etdrs-grid-flow/` (viewer24);
  - the full-set review: decision 2 (delete and G's two clicks as the single-pointer way), a11y 6 (step circle on `#0f62fe`), UX 7 (the bar names which grid).
- **Review decisions in this spec:** 2, as it applies to grids. The rest of decision 2 is part 1's.
- **ASSUMPTIONs:**
  - **Wording:** the row 2 wording; G's tooltip; the empty hint; the row name "Mine · grid 3" (today "Your grid 3", with part 1's "Mine").
  - **Other grids:** they hide at G's first click, so G pressed only for Radius fraction hides nothing.
  - **Selection and picking:** the selected grid stays selected across G then Esc; among grids, a click picks the nearest ring or handle.
  - **Undo:** Radius fraction is not undone.
  - **Keys:** holding Space places at the pointer, as today.
  - **Leaving half way:** a click in another viewport after the fovea cancels the draft and starts there, and arming another tool cancels it.
  - **A failed create:** it keeps the draft, and the disc-edge click retries. The tickets don't say, so the spec follows 29 Q4's rule that a failure shows where its action started, and Segment's "the same action retries".
  - **Distance, the ETDRS circle and registration points** follow the hidden-overlays rule. That rule is part 1's.
- **Code facts at the baseline (development `72b2c97a`):**
  - **Storage:** a grid is a per-image form annotation ("ETDRS-grid coordinates", `{fovea, disc_edge}`), created today with empty `form_data` by "+", which also hides every other grid, selects the new one, sets Fovea and arms G.
  - **Saving:** today's tool saves on every release through the form annotation saver, and a failure shows "Couldn't save" on the row with Retry in the pane.
  - **Radius fraction:** one `Workspace` value, default 0.85, that also feeds the image scale.
  - **Hidden overlays:** hold H hides grids, but G still places, because its pointer events aren't gated.
