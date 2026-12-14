# Viewer layout, part 6: the Grading flow

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)

Part 6 of 7. Part 1 builds what this flow plugs into:
- the header (the set, holder, Claim, Task overview, Mark ready and next, the divider);
- the options bar's two rows and the one reason source;
- refusals in three places, and nothing placed while overlays are hidden;
- the Esc ladder;
- the selection row and per-object undo;
- the right rail with "Grading · Set 12 of 240" below its divider;
- the title bar's form window icon (24 px, primary);
- the "held by another" notice as `DESIGN.md` records it;
- the 1 px dark halo on every marker.

Part 4 (Registration) removes Point (P). This part doesn't depend on P, so it can land before or after part 4.

## Problem Statement

Grading a set already works as one flow, but four parts of it work against the grader.

- **A point can land on the wrong image, silently.** While a form question places points, every viewport takes the click. A point meant for OD can be placed on OS's image without a word. A question that isn't tied to an image stores the point on whichever image was clicked, where nobody sees it. Correcting it costs three actions: find the point, Clear, place again.
- **Placing sits beside another tool and Esc doesn't stop it.** A rail tool stays armed while a question places points. Placing ends only with Stop placing, P or G, another field, the window closing or a set move. Esc resets the view instead.
- **Form points vanish when placing stops.** They are drawn only while their question places. To check or fix one, the grader has to go back to the form window and press Place again. A placed point's grade is changed only by clicking it to cycle through the grades.
- **The Grading panel puts the wrong things first.**
  - Comments come first, though they act on the set, like Mark ready, which is in the header.
  - The task form, used in every set, is a folding section titled with the schema's name. At 288 px the name is cut and the count wraps, and the section can be folded away.
  - Another grader's forms show open at the start of each set.
  - The panel's fields fill with the panel's own colour (`field-01` on `layer-01`), so the Comments box blends into the panel.

## Solution

Grading keeps its shape: claim, Grade on a task row, answer in the pop-up form window, place points, Mark ready and next, Give back. Four parts change.

1. **Placing is the one armed tool.**
   - Place on a point question arms placing in the viewer and disarms whatever rail tool was armed. The rail shows no blue bar.
   - Row 1 reads "Form points", the viewport's number, the question and its form, then the stepper "‹ Point 2 / 3 ›".
   - Row 2 is an instruction that names the image: "Click the largest drusen on OD · 2024-03-12 (viewport 1) · Esc stops placing".
   - Esc, any rail tool or Stop placing ends placing and arms the Cursor. Today's other ends stay: another field's Place, the window closing, a set move.
2. **Only the form's images take the click.**
   - A click on one of the form's target images places the point, saved on release, as today.
   - Any other viewport refuses on the click, in part 1's three places: "Largest drusen goes on OD · 2024-03-12 (viewport 1), not on this image".
   - A viewport with its overlays hidden refuses, and so does the wrong kind of image (today's refusal).
3. **Form points stay drawn and selectable while the form window holds your form.**
   - Under the Cursor, a click selects a form point and a drag moves it. Del deletes it and Ctrl+Z undoes.
   - The selection row reads: the point's name, Grade ▾ (when the question has grades), Delete, and Show in form. Show in form brings the window forward with the point's row open.
   - There is no Selected pane: the form is its pane.
   - While placing, today's clicks stay: a click on a point cycles its grade, and Ctrl+click stacks a point on a list question.
4. **The Grading panel and the header are rearranged.**
   - **Comments** move to a Comment button just before Mark ready and next. It has a dot when the set has a comment. It opens "Comments on set 12", a text area saved as you type.
   - **The Grading panel, top to bottom:**
     - its two failure notices, as today;
     - the task form block, which never folds: "Task form" and its count on one line, the schema's whole name under it, then the rows;
     - Other forms, folded at the start, with its count in the title;
     - Add form, whose line names the viewport number.
   - Fields in the left and right panels fill with `field-02`, as Carbon gives a field on `layer-01`.

The form window stays a pop-up, opened centred as today. Graders move it to a second screen once, and it stays there for every form and set move. Copy, Add form, Delete, Mark ready and next with its incomplete-forms dialog, Leave set, Give back and the held-by state work as today.

## User Stories

### Starting and the form window

1. As a grader, I want Claim to stay optional, with Grade claiming an unclaimed set as today, so that I can start grading with one click.
2. As a grader, I want Grade on a task row to make the form and open it in the pop-up form window, centred as today, so that the flow I know stays.
3. As a grader with two screens, I want the form window to stay where I moved it for every form and every set move, so that I place it once per session.
4. As a grader, I want the task row to show that its form is in the window (the blue bar, tint and Document icon, as today), so that I know which form I'm answering.
5. As a grader on one screen, I want the title bar's form window icon to bring the window back in one click after a click in the viewer sent it behind, so that I never hunt for it.
6. As a grader, I want answers to stay in the form window, so that the viewer keeps its room for images.
7. As a grader, I want the form window to follow the set on Mark ready and next without taking focus, as today, so that the next set's form is ready when I look.
8. As a grader whose browser blocks pop-ups, I want "Form window blocked" to show at the top of Grading, where I pressed Grade, with Close as today, so that I see why nothing opened.
9. As a grader, I want "Couldn't add …" to show at the top of Grading, with Close as today, so that a failed create is reported where it started.

### Placing points

10. As a grader, I want Place on a point question to arm placing as the one armed tool, disarming any rail tool, so that only one thing answers my clicks.
11. As a grader, I want the rail to show no blue bar while I place, so that the rail doesn't claim a tool that isn't working.
12. As a grader, I want row 1 to read "Form points", the viewport's number, the question and its form, so that I know what my click answers.
13. As a grader with long form and question names, I want the question and form on row 1 to cut before the stepper does, with the whole text in the tooltip, so that the stepper stays usable.
14. As a grader, I want the stepper "‹ Point 2 / 3 ›" on row 1 after the question and its form, never folding, so that I can step through my points without the form window.
15. As a grader, I want [ and ] to step through the question's points while I place, as today, so that the keys I know keep working.
16. As a grader, I want each step to open the point's B-scan, centre the point at 100 % and make it current, as today, so that I see the point I stepped to.
17. As a grader, I want row 2 to give an instruction naming the image the point goes on ("Click the largest drusen on OD · 2024-03-12 (viewport 1) · Esc stops placing"), so that I know where to click before I click.
18. As a grader whose form covers several images (an eye at a visit), I want row 2 to name the eye and visit, and the viewports that show them, so that I know any of them takes the click.
19. As a grader whose form's images aren't open in any viewport, I want row 2 to say so and name the image, so that I know to open it first.
20. As a grader, I want a click on one of the form's images to place the point and save it on release, as today, so that placing costs one click.
21. As a grader, I want a click on a placed point while placing to cycle its grade, as today, so that grading while placing costs one click.
22. As a grader, I want Ctrl+click (⌘+click on a Mac) to stack a point on a list question even over a marker, as today, so that close points can share a spot.
23. As a grader, I want a drag on a placed point while placing to move it, as today, so that I can fix a placement without stopping.
24. As a grader, I want Esc to stop placing and arm the Cursor, so that stopping works like every other tool.
25. As a grader, I want any rail tool to stop placing and arm that tool, so that I never have two tools armed.
26. As a grader, I want Stop placing in the form window to stop placing and arm the Cursor, so that the window's own button still works.
27. As a grader, I want Place on another question, the window closing and a set move to stop placing as today, so that placing never outlives its question.
28. As a grader, I want Esc during a drag to cancel the drag and leave the point where it was, so that part 1's "cancel what's half done" holds while placing.
29. As a keyboard user, I want the keyboard cursor (Enter, arrows, hold Space plus arrows to drag) to place and move form points, so that placing needs no mouse.
30. As a grader, I want Help to list placing's keys and clicks (Esc, [ ], Ctrl+click, the keyboard cursor) in the armed tool's section, so that nothing is secret.

### Refusals

31. As a grader, I want a click on a viewport that doesn't show one of the form's images to be refused, so that a point never lands on the wrong image.
32. As a grader, I want that refusal in part 1's three places, worded "Largest drusen goes on OD · 2024-03-12 (viewport 1), not on this image": row 2, the note at the viewport's top left and the not-allowed pointer, so that every refusal reads the same.
33. As a grader, I want a click on a viewport with its overlays hidden to be refused, with hold H still peeking, so that I never place a point I can't see.
34. As a grader, I want a click on the wrong kind of image (a B-scan for an en-face question, for example) refused as today, now in the three places, so that kind refusals match the rest.
35. As a grader, I want a refusal to name one cause, in a fixed order (overlays hidden, then the wrong kind, then not the form's image), so that the reason I read is the one to fix first.
36. As a grader, I want a refused click to place nothing and save nothing, so that a refusal never leaves a trace.
37. As a grader, I want a viewport showing a blend to take no form points, as today, so that a point never lands on a mixed picture.
38. As a grader, I want a question that isn't tied to an image to take the click only on the form's images too, so that the point is never stored on an image nobody sees.

### Form points under the Cursor

39. As a grader, I want my form's points drawn on its images while the form window holds that form, so that I can check them without pressing Place.
40. As a grader, I want every point question of the form in the window drawn, so that I see the whole form's points at once.
41. As a grader, I want form points hidden once the form window closes or shows another form, so that only the form I'm answering is drawn.
42. As a grader, I want another grader's form points never drawn, so that my images show only my work.
43. As a grader, I want a click on a form point with the Cursor to select it, so that it works like every other object.
44. As a grader, I want a drag on a form point with the Cursor to move it, saved on release, so that fixing a placement takes one drag.
45. As a grader, I want a drag on empty image to pan and deselect the point, as for every object, so that the Cursor stays one tool.
46. As a grader, I want hover to show a form point's handle, so that I know it can be moved.
47. As a grader, I want a selected form point's row to read its name ("Point 2 · Largest drusen"), so that I know which point I hold.
48. As a grader, I want Grade ▾ on the selection row when the question has grades, listing the grades and the current one, so that I pick a grade instead of cycling through them.
49. As a grader, I want Delete on the selection row and the Del key to delete the selected point at once, so that removing a point costs one action.
50. As a grader, I want Ctrl+Z to undo a form point's move, grade change or delete, and Ctrl+Shift+Z or Ctrl+Y to redo, so that I can try things safely.
51. As a grader, I want an undo to save like any other edit, so that the form and the image never disagree.
52. As a grader, I want Show in form to bring the form window forward with the point's row open, so that I can reach its other answers in one click.
53. As a grader, I want no Selected pane for a form point, so that its answers stay in one place, the form.
54. As a grader, I want a form point's row to show no Hide, so that nothing hides a point with no place to show it again; Hide overlays and closing the window still hide all.
55. As a grader who can't drag, I want to delete a form point and place it again with clicks, then pick its grade again, so that I can move a point without dragging.
56. As a grader, I want a form I may not edit to show its points selectable but not movable, with Delete and Grade ▾ off, so that a read-only form reads as one.
57. As a grader, I want each form point marker to keep today's green cross with part 1's 1 px dark halo and a 24 px hit area, so that I can see and hit it on any image.
58. As a grader, I want the points of a list question numbered on the image as today, so that the stepper and the image agree.

### The Comment button

59. As a grader, I want a Comment button (icon `Chat` and the word) just before Mark ready and next, so that the set's comment sits beside the set's main move.
60. As a grader, I want a dot on the Comment button when the set has a comment, so that I see there is one without opening it.
61. As a screen-reader user, I want the Comment button's name to include "has a comment" when the dot shows, and that change announced politely, so that the dot isn't visual only.
62. As a grader, I want the Comment button to open "Comments on set 12" under it, with the text area, so that I write where I mark the set ready.
63. As a grader, I want comments saved as I type (500 ms after typing stops, and on leaving the box), as today, so that I never press Save.
64. As a grader, I want "Couldn't save" with Retry under the text area when a comment fails to save, as today, so that a failed save is never silent.
65. As a grader, I want the comment read only when someone else holds the set, as today, so that I can read it but not change it.
66. As a grader, I want saving a comment to claim an unclaimed set, as today, so that commenting works like the rest.
67. As a keyboard user, I want the comment popover to act as a non-modal dialog: focus moves into the text area, Esc or a click outside closes it, and focus returns to the Comment button, so that I never lose my place.
68. As a grader, I want a comment typed but not yet saved to save when the popover closes, so that closing never loses words.

### The Grading panel

69. As a grader, I want the task form block first in Grading, after its failure notices, so that the rows I use in every set come first.
70. As a grader, I want the task form block never to fold, so that I can't hide the task by accident.
71. As a grader, I want "Task form" and its count ("1 of 2 complete") on one line, with the schema's whole name under it in secondary text, wrapping instead of cutting, so that I can read both at 288 px.
72. As a grader with two patients open, I want the patient headings and their counts in the task form block as today, so that each patient's progress shows.
73. As a grader, I want each task row's Grade, Copy and Delete and its status icon as today, so that the rows keep working.
74. As a grader, I want Other forms folded at the start of every set, with its count in the title ("Other forms 1"), so that another grader's work doesn't take the panel's top.
75. As a grader, I want Other forms to keep the fold I gave it until the set changes, so that it stays open while I need it.
76. As a grader, I want Add form last and unchanged, so that adding an extra form works as today.
77. As a grader, I want Add form's line to name the viewport number ("For OD · CF · 2024-03-12 (viewport 2)"), so that I know which image the new form is for.
78. As a grader, I want a missing task form to show its warning ("This task's form … wasn't found") where the task form block would be, as today, so that I know to ask the task owner.
79. As a grader, I want the fields in the left and right panels filled with `field-02`, as Carbon gives a field on `layer-01`, so that I can see where a field is.

### Moving on and giving back

80. As a grader, I want Mark ready and next to save, warn about incomplete forms in today's dialog, mark the set Ready and open the next set, as today, so that the set's main move doesn't change.
81. As a grader, I want "Leave set n without saving" as today when saves don't finish, so that I'm never stuck.
82. As a grader, I want Give back beside the holder to save and unclaim, as today, so that I can hand a set back in one click.
83. As a grader on a set someone else holds, I want the held-by notice where part 1 puts it, Go to next set only, and my own forms still editable, as today, so that I can finish my own work.

### Accessibility

84. As a screen-reader user, I want row 2's instruction announced once when placing starts, and a refusal announced once, through part 1's polite live region, so that I hear what matters without noise.
85. As a keyboard user, I want the stepper's buttons, Grade ▾, Delete, Show in form and the Comment button to have accessible names that start with their visible text or tooltip, with keys in `aria-keyshortcuts`, so that every control can be found by name.
86. As a keyboard user, I want focus to go to the viewport when placing ends by Esc or a rail tool, never to the page body, so that I keep working.
87. As a keyboard user, I want Grade ▾ to be a Carbon dropdown that opens with Enter or Space and closes with Esc without leaving the selection, so that Esc takes back one thing.

## Implementation Decisions

- **Interim rule:** this spec replaces today's controls for grading as it lands. Until then, Comments stay at the top of Grading and placing works as today. P's removal belongs to part 4. This part only stops the Form points bar from borrowing P's tool entry.
- **Placing as an armed state (the Workspace and the point arming session):**
  - The point arming session stays the data: the live field value, persist on release, the key per form and field.
  - Arming a session becomes an armed state of the Workspace, beside the rail tools and never on the rail. Arming one clears any armed rail tool, and arming a rail tool disarms the session. Disarming a session (Esc, Stop placing, window closing, set move, deleting the form) arms the Cursor.
  - Part 1's Esc ladder treats placing like any armed tool. One Esc cancels a drag in progress; the next goes back to the Cursor.
  - The keymap's [ and ] keep stepping the session's points, as today.
- **The Form points bar (ToolOptionsBar):**
  - Its own row 1 content: the `Location` icon in the tool cell (ASSUMPTION, as today), "Form points", the viewport number, the question, the form ("‹schema› #id"), then the stepper in Options bar Q12's look.
  - Fold order when row 1 is full: the question and form cut first, with the whole text in the tooltip. The stepper and Keys never fold.
  - Row 2: an instruction while the selected viewport takes the click, otherwise the reason from the gate below.
- **The placing gate (one pure function, extending today's `canPlaceOnViewer`):**
  - Inputs: the session's coordinate space, the viewport's image, whether the viewport's overlays are hidden, whether the viewport shows a blend, and the form's target image ids (`FormTarget.imageIds`: an image, every image of an eye at a visit, a visit, an eye or the patient; an OCT volume and its projection count as one).
  - Output: ok, or one reason, in the order overlays hidden, wrong kind, not the form's image.
  - The "not the form's image" reason names the target by its row name and the viewports that show it; when none does, it says the image isn't open.
  - The same function gives the instruction's image name.
  - This gate feeds part 1's one reason source, so the refusal note and pointer come for free.
- **Where the point is mounted (MainViewer):** today's placing tool still mounts in every viewport but the blend. A click in a refused viewport goes through part 1's refusal path and never reaches the tool. A question that isn't tied to an image follows the same gate, so its points are placed only on the form's images.
- **Form points under the Cursor:**
  - While the form window holds a form you may edit or read, and placing is off, each viewport that shows one of its images mounts one display tool per point question, read from the form's saved value.
  - Points take part in part 1's selection model as their own kind: one selection in the window; hover shows the handle; a drag on a point moves it; a drag on empty image pans and deselects.
  - Another grader's form isn't drawn: the window shows it read only, and the viewer mounts nothing.
  - The hit area is 24 px, and the marker keeps the task's `point_marker` (today's green cross) with part 1's dark halo.
- **Undo for form points:**
  - Part 1's per-object undo, with one history per form and question, holding the field's value before and after each move, grade change and delete.
  - An undo or redo writes the value through the form's debounced saver, as any edit does.
  - Placing a new point is not on the history (ASSUMPTION; a placed point is deleted to take it back). The history ends with the set.
- **Selection row for a form point:** part 1's component, with this kind's slots:
  - the name ("Point n · question");
  - Grade ▾ (a Carbon Dropdown over the question's first grade field, only when the question has one);
  - Delete (danger tertiary, at once);
  - Show in form in Options' slot, since a form point has no Selected pane.
  
  Hide is left out (see Further Notes). A form you may not edit drops Delete and disables Grade ▾.
- **Show in form:** raises and focuses the form window, scrolls to the question and opens the point's row (the existing point row editor).
- **The Comment button (WorkspaceHeader, CommentsField):**
  - A ghost button, icon `Chat` and "Comment", placed just before Mark ready and next.
  - A dot when the set's comments aren't empty. The accessible name becomes "Comment, has a comment", and the change is announced politely.
  - It opens a non-modal popover, a Carbon Toggletip-style disclosure (check with carbon-mcp when building), titled "Comments on set n", holding today's CommentsField with its saver, Retry and read-only rule.
  - Closing the popover flushes the saver.
  - The Grading panel no longer renders Comments.
- **The Grading panel (FormsPanel):** the order is:
  - the two inline notices;
  - the task form block;
  - Other forms;
  - Add form.
  
  The task form block is a plain block, not a LayerSection: a heading row with "Task form" and the count, the schema's name under it in `text-secondary`, wrapping, then today's patient headings and rows. Other forms is today's LayerSection, starting folded, with the count in its title. The fold state stays in memory, so each set starts folded after the set move's page load. Add form's helper line appends "(viewport n)". /view's Forms panel keeps Add form first, as today.
- **Fields on layer-01:** add an `in-layer-01` remap for the left and right panels, so that a field's fill is `field-02` there. Today only the Selected pane (`in-layer-02`) and dialogs remap. This applies to every field in both panels. Part 1 didn't list it, so it lands here.
- **Unchanged:**
  - the form window's opening, adoption and set following;
  - Grade, Copy, Add form and Delete, with their server calls;
  - claiming on create, status or comment save;
  - Mark ready and next, the incomplete-forms dialog and Leave set;
  - Give back;
  - the held-by state.
- **Server changes:** none.

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from ticket 25's Answer and its panel decisions, ticket 07 Q7, ticket 29 Q3 and Q4, and the review's words and a11y list, not from the code. At RED, each new assertion must fail against the skeleton's build, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers.** It covers:
  - Place arming placing as the one armed tool: no rail tool pressed, and arming a rail tool ending it;
  - Esc and Stop placing arming the Cursor;
  - row 1's text and stepper;
  - row 2's instruction naming the image and viewport;
  - the three refusals and their order (overlays hidden, kind, not the form's image), with the note and the pointer, and nothing saved;
  - the selection row for a form point: Grade ▾, Delete, Show in form, no Hide, and the read-only form;
  - the Comment button: dot, name, popover title, focus in and back, Esc, read only, save on close;
  - the Grading panel's order, the task form block never folding, the name under the count, Other forms folded with its count, and Add form's viewport number;
  - an axe pass on the bar, the popover and the panel.
  
  Prior art: `WorkspaceFrame.test.ts`, `WorkspaceHeader.test.ts`, `FormsPanel.test.ts`, `CommentsField.test.ts`, `ToolOptionsBar.test.ts`, `PointField.test.ts`, `FormRow.test.ts`.
- **Seam 2, `viewerOf()`.** A real ViewerContext on a synthetic image with a real Workspace. It covers:
  - form points drawn under the Cursor while the window holds the form, and not drawn when it closes;
  - a click selecting, a drag moving and saving on release;
  - Del deleting;
  - Ctrl+Z undoing a move, a grade change and a delete;
  - a drag on empty image panning and deselecting;
  - a refused click placing nothing.
  
  Prior art: `PointTool.test.ts`.
- **The placing gate** gets unit tests as a pure function. They cover:
  - each target scope's images (image, eye at a visit, visit, eye, patient, and an OCT with its projection);
  - the cause order;
  - the reason naming the target and its viewports, or saying it isn't open;
  - a question not tied to an image.
  
  Prior art: `pointSchema.test.ts` (`canPlaceOnViewer`), `formTargets.test.ts`.
- **The point arming session** gets unit tests for its new ends: a rail tool, Esc and the Cursor after a disarm. Prior art: `pointArming.test.ts`, `formWindow.test.ts`.
- **Checked by hand on the dev build**, against the Grading storyboard (viewer25) and the full set's Grading screen:
  - the pop-up on a second screen through a set move;
  - the title bar's icon bringing the window back on one screen;
  - the marker's halo on a fundus;
  - the `field-02` fill in both panels;
  - long form and question names at 900 px.

## Out of Scope

- **The skeleton's mechanisms,** used as they are.
- **The other flows**, each in its own spec: Segment, ETDRS grid, Registration and Blend. P's removal is part 4's.
- **The narrow window and hard cases, in part 7:**
  - below 672 px: ☰ holding Claim and Give back, the Comment button as an icon beside Mark ready (ASSUMPTION), the Grading panel as a modal over the images;
  - the hard cases (16 images over two patients, long names, a 600 px window beside the form window).
- **Options the map didn't take:**
  - a Form tool (F) on the rail, which stays "maybe later";
  - the form inside the Grading panel;
  - opening the window at the screen's right edge;
  - Comments after the rows, or Mark ready at the panel's foot;
  - the task form as a folding section;
  - Other forms open at the start;
  - dropping the stepper.
- **Unchanged as today:**
  - the form window's contents and its own keyboard path;
  - Copy, Add form and Delete's behaviour;
  - Mark ready and next, the incomplete-forms dialog, Leave set and Give back;
  - the held-by notice's place (part 1, review 5b).
- **Whether part 1's save-failure toast also covers form saves** (FW-02, not settled by the map): form saves keep today's reporting.
- **Keys for set moves or the form window:** none, as today.
- **Server changes:** none.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 25 "Grading flow, end to end":
    - the Answer and working notes: Q1 B (only the form's images take the click), Q2 A (pop-up as today), Q3 A (no Form tool);
    - "The Grading panel's arrangement": Q1 B (the Comment button), Q2 B (the task form block), Q3 B (Other forms folded);
    - the note on the Comments fill;
  - ticket 29 Q3 A (the stepper on row 1) and Q4 (GR-01 and GR-02 inline at the top of Grading);
  - ticket 07 Q7 (form points under the Cursor, the grade picker, Show in form);
  - ticket 05 Q15 (one armed tool);
  - ticket 23 Q5 and ticket 24 Q4 (refused while overlays are hidden);
  - ticket 08 Q6 (forms start in Grading);
  - the control placement table (HD-03, HD-08, HD-15, HD-16, GR-01 to GR-17, FW-01 to FW-19);
  - the reversals page (rows on Comments, the Grading panel, form points on any viewport, placing beside a rail tool);
  - the storyboard `assets/25-grading-flow/` (viewer25);
  - the full-set review: "Words" 6 (Add form names the viewport number), decision 2 (delete and place again), decision 5b (the held-by notice), decision 8 (the selection row), and a11y's "Spec must state" (icon names, the Comment dot in the name and announced, Comment as a non-modal dialog, the keyboard cursor with form points).
- **Review decisions in this spec:** 2 and 8 for form points. 5b is part 1's and is only referred to here.
- **Decided 2026-12-14 (Kaustav): no Hide for form points.** Review decision 8 gives every selection the same row: its name, Hide, Delete, Options. A form point has no row in any panel to show it again after Hide, and no Selected pane (ticket 25 step 7, ticket 07 Q7). The shared component is kept with Hide left out for this kind, and Show in form takes Options' slot, because the form is the point's pane. Hide overlays and closing the form window still hide every form point. Not taken: Hide with a "Show form points" toggle in the form window.
- **ASSUMPTIONs:**
  - **Wording:** row 2's instruction and refusal; the Comment button's "has a comment"; the popover's title; form, question and grade names (made up in the storyboard).
  - **The marker:** today's green cross is kept, with part 1's halo.
  - **The bar:** the `Location` icon in the Form points tool cell; the question and form cut before the stepper.
  - **No Selected pane for a form point:** the form is its pane.
  - **The held-by notice:** it stays over the images (part 1).
  - **Refusal order:** overlays hidden, then kind, then not the form's image.
  - **After placing ends:** the Cursor is armed, not the rail tool that was armed before Place.
  - **Placing a point is not undoable;** a placed point is deleted to take it back.
  - **Points of a question not tied to an image:** on a form covering several images (an eye at a visit), they still carry no image id, so they show on each of the form's images, as today. Only the gate is new.
  - **Every point question of the form in the window** is drawn under the Cursor, not only the last one placed.
  - **A read-only form's points** select but don't move.
- **Code facts at the baseline (development `72b2c97a`):**
  - **The session:** placing is a `FormPointSession` in `pointArming`, keyed by form and field. Arming the same key again disarms it. P and G disarm it. The form window disarms on close and on a set move.
  - **The bar:** it borrows P's tool entry while a session is armed. Its only reason is the kind check (`canPlaceOnViewer`). A rail tool stays armed beside the session.
  - **The viewer:** every viewport but the blend mounts a `PointTool` for the session, unmounted when the session ends. So form points aren't drawn when placing is off.
  - **Clicks on a point:** a click on a point cycles its first grade; Ctrl+click or ⌘+click stacks.
  - **Targets:** `FormTarget.imageIds` already lists each target's strip images, with an OCT and its projection as one.
  - **The task row:** it already shows "in window" with a bar, tint and the Document icon.
  - **The Grading panel:** order Comments, the task form as a LayerSection titled with the schema's name, Other forms open, then Add form. Fold state is a `SvelteSet` in memory.
  - **Add form's line:** "For ‹target› (selected)".
  - **Panel fields:** they fill with `field-01` on `layer-01`. Only `in-layer-02` (the Selected pane) and dialogs remap.
