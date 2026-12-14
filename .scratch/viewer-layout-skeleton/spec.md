# Viewer layout, part 1: the skeleton

Label: status/ready-for-agent
Type: type/feature
Blocked by: none
Part 1 of 7. The later parts each have their own spec: Segment flow, ETDRS grid flow, Registration flow, Blend flow and Grading flow (each blocked by this one), then the narrow window and hard cases.

## Problem Statement

Graders find the viewer good-looking but not intuitive (feedback 2026-12-02). They report three problems:

- they can't find a control;
- they can't tell what a control affects: the image, the viewport, the linked viewports or the view;
- too much shows at once.

Feedback of 2026-12-03 adds a fourth: when a tool refuses ("Select a segmentation to draw"), the reason sits as text in the tool options bar, where nobody sees it or recognises it as a message.

Today's screen mixes reaches. The right panels hold image-, eye- and window-wide controls side by side. Display holds settings, starting points and per-item options in one place. Each kind of object has its own pane layout. Lines and grids can be edited only with their tool armed, and only segmentations can be undone. About ten actions exist only as keys or gestures. Esc resets the view and deletes that image's distance lines.

## Solution

The viewer takes TradingView's layout: a skeleton of fixed regions, each with one rule for what belongs in it and one reach.

- **Header:** the set on the left. On the right, Mark ready, a divider, then the window's controls.
- **Left rail:** where every tool is armed, starting with a Cursor tool that replaces Pan.
- **Options bar:** two rows. Row 1 holds the armed tool's controls in one fixed order. Row 2 is one line of text saying what the tool can do, what it waits for, or why it can't act.
- **Left panels:** what's open (Images, Info, Help).
- **Thumbnail strip** and **viewport grid.**
- **Each viewport:** a title bar for which image it shows, and a view bar for how it is drawn.
- **Right rail:** three panels. Segmentations and Overlays follow the selected viewport and say so in their titles. Grading (or Forms on /view) sits below a divider and acts on the set.
- **Selected pane:** one shape for every kind of object, and the only home of an object's options.
- **Save-failure toast:** at the bottom right.

Lines, grids and masks act like TradingView drawings under the Cursor: a drag on empty image pans, a click selects, and a selected object is moved by dragging. Every edit to an editable object can be undone. Each Esc takes back one thing. Every refusal shows in three places: row 2, a short note at the viewport's top left, and a "not allowed" pointer.

This spec builds the skeleton, every control the region decisions placed, and the accessibility rules every later part inherits. Each tool's own flow (Segment, ETDRS grid, Registration, Blend, form points) comes in its own spec.

## User Stories

### The skeleton and reach

1. As a grader, I want every control to sit in the region that matches what it acts on (the window, the selected viewport, one viewport, one object or the set), so that I can guess where to look.
2. As a grader, I want image- and eye-wide controls to sit by their viewport or object and say their reach in words, so that I know how far a change goes.
3. As a grader, I want every action to have a visible control in its region, with any key or gesture named in that control's tooltip, so that I never need to know a hidden shortcut.
4. As a grader, I want the right panels to keep showing their own list when I click an object on the image, so that the panel I chose doesn't jump away.

### Header

5. As a grader on the grading route, I want the header's left half to hold the product name, then the set: its label, status tag, previous and next, holder and Task overview, so that everything about the set is together.
6. As a grader, I want Mark ready and next to sit before a divider, with the window's controls after it (patients open, save state, Thumbnail strip, Layout), so that the set's main move isn't mixed with window settings.
7. As a grader with several patients open, I want the header to say "N patients open" when it fits, and a count with a short word otherwise, so that I don't read it as a count of warnings.
8. As a grader whose save failed, I want the header's save state to stay red, with a count when shown as an icon, until everything is saved, so that a failure never goes unnoticed.
9. As a grader, I want the header to keep "EyeNED" before the set down to 672 px, so that I always know where I am.
10. As a grader, I want the Layout popover to hold the presets, Arrange, Thumbnail strip and Crosshair tracking, as today, so that the layout settings I know stay put.
11. As a grader, I want no Undo in the header, because undo belongs to the selected object, so that I never undo something I'm not looking at.

### Left rail

12. As a grader, I want one rail with every tool on both /view and the grading route, so that a tool is never hidden behind Browse, All tools or ⋯.
13. As a grader, I want the rail ordered by band: Cursor (V); Zoom (Z), Cross-hair (J) and Reset view; Distance (D) and ETDRS circle (C); the Make band; a divider and the Magnifier (M); then Images, Info and Help. That way the tools that make things sit together.
14. As a grader, I want exactly one rail button with the blue bar, the armed tool, so that the bar always means "this is what a click does".
15. As a grader, I want the Magnifier to look like a toggle (a fill when on, no blue bar), so that I don't mistake it for an armed tool.
16. As a grader, I want the panel buttons (Images, Info, Help, and the right rail's) to look like Carbon header actions, the open one joined to its panel, so that opening a panel looks different from arming a tool.
17. As a grader on a short window (below about 660 px tall), I want View and Measure to fold into split buttons opened by their chevron, while the Make band never folds, so that everything stays reachable.
18. As a grader, I want Reset view to stay a one-click rail button acting on the selected viewport, resetting zoom and pan only and keeping my lines, so that resetting never deletes work.
19. As a grader, I want tooltips that name the tool, its key and what it does ("Cursor V · Drag to pan, click an object to select it"), so that I learn the keys by using the rail.
20. As a keyboard user, I want tools that can't be used now to stay focusable, with the reason in their tooltip on hover and on focus, so that I can find out why.
21. As a grader, I want the new icons for Cross-hair (CenterSquare) and ETDRS circle (CircleMeasurement), so that they no longer look like the ETDRS grid's and Segment's icons.

### The Cursor and objects on the image

22. As a grader, I want the Cursor to be armed whenever no other tool is, so that there is never a "no tool" state.
23. As a grader, I want a drag on empty image to pan that viewport under the Cursor (Shift+drag pans in any tool), so that I don't need a Pan tool.
24. As a grader, I want a click on a line, grid or point under the Cursor to select it, and a drag on it to select and move it, so that I can fix a placement without switching tools.
25. As a grader, I want a drag on a handle to reshape the object (a line's end, a grid's fovea or disc edge), and a drag inside a selected grid to move the whole grid with its size kept, so that I can correct either part.
26. As a grader, I want a click (no drag) on a mask to select the topmost visible mask, the same rule as the I key, so that I can pick a segmentation from the image.
27. As a grader, I want another grader's object, the AI's and linked grids to select but not move, with the reason as a row 2 warning, so that I can inspect them safely.
28. As a grader, I want one selection per viewport, and a mask I click to become the paint target, so that I always know what my tools will act on.
29. As a grader, I want hover to show an object's handles, so that I can see what I can grab.
30. As a grader with poor eyesight, I want every marker drawn on the image (points, handles, outlines, lines) to have a 1 px dark halo, so that I can see it on any image.
31. As a grader with an unsteady hand, I want every handle and point to have a hit area of at least 24 px, whatever its drawn size, so that I can grab it.
32. As a grader who can't drag, I want to delete an object and place it again with clicks, so that I can still correct a placement (a re-placed object starts a new undo history).

### Zoom, Cross-hair, Distance, ETDRS circle

33. As a grader who can't drag, I want a click with Zoom armed to centre the clicked point, with row 2 saying so, so that I can still move around a zoomed image.
34. As a grader, I want Zoom's bar to show − 100 % +, so that I can zoom about the centre without dragging.
35. As a grader, I want Cross-hair's tip to say "Click or drag to set the cross-hair in every registered viewport", so that I know its reach.
36. As a grader, I want Distance to go back to the Cursor when the line is finished, with the new line selected and named on the bar, so that I can adjust it at once.
37. As a grader, I want Distance's bar to hold Scale, tagged "this image", and no Delete, so that the bar holds only what applies before drawing.
38. As a grader, I want the ETDRS circle's size as a list ("C1 ▾") rather than seven buttons, with Scale and Radius fraction (tagged "every grid"), so that the bar fits.
39. As a grader, I want Scale to keep its popover (Stored resolution, each grid, typed X and Y in µm/px) behind a trigger that looks like the bar's other lists, so that typing a scale stays possible.
40. As a grader, I want the ETDRS circle to warn "This image has no scale. Pick one in Scale." on row 2, so that I know why it doesn't measure.

### Options bar

41. As a grader, I want the options bar to be two 32 px rows beside the tool cell: row 1 for every control, row 2 for one line of text, so that what the tool says always has a place.
42. As a grader, I want row 1 in one order for every tool: the tool's name, the target (viewport number, then the list), the method, the settings, a selection's actions, More, Keys, so that I always know where to look.
43. As a grader, I want one look per kind of control: Carbon default dropdowns for lists; Carbon tertiary xs buttons with the label, then the icon, for actions (Delete as danger tertiary); bordered icon buttons for steppers and zoom; content switchers with equal-width segments for choices; More and Keys bordered with their word. That way the same kind of control always looks the same.
44. As a grader, I want row 2 to say one of three things: a grey tip (what the tool can do any time), a blue instruction (the tool waits for one specific action), or a yellow warning (the tool can't act), so that I can tell them apart at a glance.
45. As a grader, I want row 2 in Carbon's low-contrast notification style (notification background tokens, a support-colour edge and icon), never inverted, so that it informs without shouting.
46. As a low-vision grader at 400 % zoom, I want row 2 to wrap and grow when its text doesn't fit, never cut with "…", so that I never lose the end of a message, which often says what to do.
47. As a grader on a short bar, I want settings to fold into More, last first, then the target to cut to 120 px. The viewport number, the method, Scale and row 2 never fold. That way the controls I need most stay visible.
48. As a grader, I want the Cursor's bar to show Keys and the tip "Drag to pan · click a line, grid, point or mask to select it" when nothing is selected, so that I learn masks can be clicked too.
49. As a grader, I want every selection to get the same row on the Cursor's bar: its name (the row's name, which also tells two grids apart), Hide, Delete and Options (which opens the Selected pane). A read-only object drops only Delete. That way every kind of object works the same.
50. As a grader, I want the options bar to stay grey while something is selected, so that the only blue on screen is the armed tool and the selected viewport.

### Refusals

51. As a grader, I want a tool that can't act to say why in row 2 from the moment I arm it, as a yellow warning, so that I learn the reason before I click.
52. As a grader, I want a "not allowed" pointer over the images while the armed tool can't act, so that my eyes on the image get the cue too.
53. As a grader, I want a refused click or stroke to show a short note at that viewport's top left naming the reason, fading after about 4 s, so that I see it where I'm looking.
54. As a grader, I want row 2 to keep a refusal's text until my next action, so that the reason never exists only in a note that fades.
55. As a grader, I want nothing placed or painted while that viewport's overlays are hidden (the click is refused as above), with holding H still showing them for a moment, so that I never draw unseen.
56. As a grader, I want the three refusals that today show only as a pointer to get words in row 2 too, including "Viewport n shows another image", so that no refusal is silent.

### Esc and undo

57. As a grader, I want each Esc to take back one thing, in this order: close a tooltip or popover, cancel what's half done, leave the keyboard cursor, deselect, go back to the Cursor, leave the registration view. After that it does nothing. That way Esc is always safe.
58. As a grader, I want Esc to cancel anything half done in every tool (a line's first point, for example), with nothing half done saved, so that cancelling is always clean.
59. As a grader, I want Undo and Redo for every edit to every editable object (moving a line or grid, reshaping it, deleting a line), in the Selected pane and by Ctrl+Z on the selected object, so that I can experiment safely.
60. As a grader, I want a deleted line to go at once, its row kept struck through with Undo until something else is selected or the panel closes, so that a mistake costs one click.
61. As a grader, I want deleting a segmentation, a grid or a registration to keep its danger dialog, opening with focus on Cancel, so that saved work never goes by accident.

### Left panels

62. As a grader, I want the left panel 288 px wide, so that Images rows fit their names.
63. As a grader, I want the Images row under my pointer or keyboard focus to show "Show in n" (shows it in the selected viewport n) and − Remove ("Remove from this window"), each its own tab stop, so that showing or closing an image is one click.
64. As a grader, I want Images rows and strip tiles to keep today's gestures (a click focuses; double-click, Enter or a drag shows), with the arrow pointer and a tooltip naming the gesture, so that the pointer doesn't promise a single click.
65. As a grader, I want Add images to only add, with already-open images shown ticked, disabled and tagged "Open", and the button counting what's new ("Add 1 image"), so that I can't close images by unticking.
66. As a grader on the grading route whose task saves the set's images, I want − Remove to also unlink the image from the set, as its tooltip says, so that the set matches what's open.
67. As a grader, I want Info's subtitle to start with the viewport number, so that I know which viewport it describes.
68. As a grader, I want Help's sections to follow the rail's bands (Cursor, View, Measure, Make, then Magnifier and viewport; Images, layout and panels; Keyboard cursor), with the armed tool's band open, so that Help matches the screen.
69. As a grader, I want Help to name every key-only way: Page Up and Page Down (next or previous image of the visit), Enter (keyboard cursor) and the title-bar drag (swap), so that nothing is secret.

### Thumbnail strip and viewport area

70. As a grader, I want strip tiles to be the picture only, 80 px tall, with a badge per viewport that shows the image, so that the grid gets more room and I see at a glance where each image is.
71. As a grader, I want a tile's full title in its tooltip and accessible name, and its public ID and Copy shown on hover and on focus, so that nothing is mouse-only.
72. As a grader, I want Maximise to always hide the other viewports, strip on or off, so that it means one thing.
73. As a grader, I want a drop from the strip or Images to always show the image in that viewport, so that a drop never starts something else.
74. As a grader, I want the pager and splitters as today, and the splitters to follow the APG Window Splitter pattern with a keyboard way to the same sizes, so that resizing doesn't need a drag.

### Each viewport

75. As a grader, I want each title bar to lead with the viewport number, then the eye (bold) and modality, never cut. Then comes the patient ID, cut from the front so its last digits stay. Then the date, sex and age and the device, each dropped whole as the bar narrows. That way I can always tell eyes and patients apart.
76. As a grader, I want the selected viewport's number on Carbon's brand blue (#0f62fe) with white text, so that it is readable (4.5:1).
77. As a grader, I want the title bar's frame actions (Maximise, Close, ⋯ when narrow) as today, and Show form window as a 24 px primary icon button with its words in the tooltip, so that the title has room.
78. As a grader, I want the view bar to hold render mode, W/L and (on B-scans) Stretch, then a divider, then the states: Hide overlays, the B-scan field and Lock. That way how the image is drawn and what is switched on are apart.
79. As a grader, I want a Hide overlays toggle on the view bar (holding H still peeks), so that hiding overlays has a visible control.
80. As a grader on an OCT, I want the B-scan field on the view bar as a combo box ("B-scan [26 ▾] / 49"). Typing a number goes there; the list shows the B-scans with segmentation. The links over the image go. That way jumping to a segmented B-scan works by keyboard.
81. As a grader, I want Lock beside the B-scan field with its word, and a tooltip saying its reach ("Lock this B-scan in every viewport showing this image…"), so that I know what it locks.
82. As a grader, I want only the selected viewport and the one under the pointer to show their view bar's controls, while a state that is on (Hide overlays, Lock, the B-scan) stays visible on every bar, so that the screen is quiet but no state hides itself.
83. As a grader, I want a short view bar to fold Stretch into a popover first, then render, W/L and Stretch into "View ▾", with the states never folding, so that the states stay in sight.
84. As a grader on an OCT, I want the slice scrollbar with its amber ticks to stay on the image's right edge, so that the slice is always at hand.

### Right rail and panels

85. As a grader, I want the right rail to open Segmentations and Overlays, then, below a divider, Grading (grading route) or Forms (/view), so that the set's panel is apart from the image's.
86. As a grader, I want each panel's title to name its reach ("Segmentations · Viewport 5", "Grading · Set 12 of 240"), with the image in its tooltip and accessible name, so that I know what the panel follows.
87. As a grader, I want Opacity and Area to stay at the top of Segmentations as today, as toggles and sliders that apply at once, so that dimming every mask is one drag.
88. As a grader, I want Overlays to hold ETDRS grids, Distance lines, Localizer lines, En-face projection and Angio flow, each under a quiet type header with one row per item, so that everything drawn on the image is in one list.
89. As a grader on an OCT, I want the localizer lines, the en-face projection and the angio flow to be Overlays rows with an eye (O opens and closes the localizer lines' eye), with their mode (Current or All; Mask or Thickness; Angio flow or Flow overlay) in the Selected pane, so that showing and setting them works like every other row.
90. As a grader, I want my own work called "Mine" in every group, row, pane and list, so that I find it in one scan.
91. As a grader, I want an empty type's hint to name the rail tool ("Use Distance (D) to draw one."), and the hint hidden while that tool is armed, so that the hint never contradicts what I'm doing.
92. As a grader, I want a row whose save failed to keep its red "Couldn't save" tag, so that the failure shows in the list.

### Selected pane

93. As a grader, I want one pane shape for every kind: the name; one line "kind · owner · save state", with Retry beside "Couldn't save"; one action row in a fixed order (Undo, Redo, then Duplicate for segmentations, then the kind's own action such as Import, then Delete at the far end); then the kind's fields; Tags and Reference image folded. That way every pane reads the same.
94. As a grader, I want the action row as icon-only ghost buttons, with their names as accessible names and tooltips, and Delete as a ghost icon, so that the row stays one line.
95. As a grader looking at a read-only object, I want the kind line to say "read only" and the actions it can't run to be absent, so that I don't try them.
96. As a grader, I want "Edit with" gone, because the Cursor edits, so that there is one way to edit.
97. As a grader, I want right-click "show only this" on a segmentation's eye gone, so that no hidden gesture is left (Hide overlays hides everything).

### Save failures

98. As a grader, I want a failed save to show a Carbon error toast at the bottom right of the viewport area, left of the right panel, so that it doesn't cover the panel where I fix it.
99. As a keyboard user, I want the toast's bottom edge raised above the bottom viewport's view bar and the pager, so that it never hides the control I have focused.
100. As a grader, I want the toast to stay until closed, take no focus, and offer one action, "Show", which takes me to Retry in the Selected pane, so that I can keep drawing and still fix it.
101. As a grader, I want the "held by another" notice to stay where `DESIGN.md` records it (full width over the bottom of the canvas, above the bottom view bars, high contrast), so that it is unmissable.

### Accessibility

102. As a keyboard user, I want the rail to be one APG Toolbar (one Tab stop, arrow keys). Tools use aria-pressed, one at a time; Reset view is a plain button; the Magnifier uses aria-pressed; panel buttons use aria-expanded with aria-controls. That way I move through the rail quickly.
103. As a keyboard user, I want options bar row 1 to be an APG Toolbar, with More and Keys as buttons that open non-modal popovers (APG Disclosure or Dialog, not role=menu), so that their sliders and checkboxes work.
104. As a screen-reader user, I want every icon-only control's accessible name to start with its tooltip text, and keys in aria-keyshortcuts, so that what I hear matches what others see.
105. As a voice-control user, I want a label that shortens when narrow to keep its visible word at the start of its name ("Show in 5" → "Show in 5, OD CF F1"), so that I can say what I see.
106. As a grader, I want tooltips to show on hover and on focus and stay while hovered, with Esc closing an open tooltip before any other Esc step, so that tooltips never trap me.
107. As a keyboard user, I want single-letter keys (V S G R D C Z J M H O X I B L E, [ ], digits) to act only while focus is in a viewport or a strip tile, so that typing in a field never arms a tool.
108. As a keyboard user, I want the keyboard cursor (Enter, arrows, hold Space plus arrows to drag) to work with the Cursor and every tool, with Help naming it, so that everything a pointer does, I can do.
109. As a screen-reader user, I want row 2 to be one polite live region announcing steps, instructions and warnings (not each tip on arm), and a refusal once, so that I hear what matters without noise.
110. As a screen-reader user, I want other status changes announced politely (Saving, Saved and Couldn't save in the pane; the header's save count), so that I know my work is safe.
111. As a keyboard user, I want focus to go to the viewport when a one-shot tool (Distance) hands back to the Cursor, or after a pick or Esc in a list opened at arm time, never to the page body, so that I keep working.
112. As a keyboard user, I want Scale, Layout and Edit tags to be non-modal dialogs (focus moves in, Esc closes, focus returns to the trigger), and Delete, Import and the other dialogs to follow the APG Modal Dialog pattern, so that focus never gets lost.
113. As a keyboard user, I want the B-scan field to be an APG editable combobox at least 24 px tall, so that it is easy to hit and works by keyboard.
114. As a screen-reader user, I want Segmentations' and Overlays' group headers to be APG Disclosure buttons, and each row's name a button with aria-pressed for the selection, with its eye and Delete as separate buttons (not role=tree or listbox), so that every row action is reachable.
115. As a keyboard user, I want a viewport that isn't selected to keep its hidden view bar controls out of the Tab order until focus selects it, so that I don't tab through invisible controls.
116. As a screen-reader user, I want the selected viewport exposed (aria-current on its cell, or its number in its name), and panel titles to be headings, so that I know what the panels follow.
117. As a low-vision grader, I want the W/L range slider to accept track clicks and arrow keys per thumb, plus number fields, so that I can set it without dragging a 16 px thumb.
118. As a low-vision grader, I want content switchers to keep `DESIGN.md`'s 1 px `$border-inverse` ring on the selected option, and colour dots in Segmentations rows to have a ring with 3:1 contrast against the panel, so that state and colour are visible.
119. As a screen-reader user, I want the tool cell and row 1 to name the armed tool in text for assistive technology even when its visible name is gone, so that I always know what is armed.
120. As a grader, I want the danger tertiary Delete on the bar and every tag drawn with Carbon's tag tokens ("every grid" and "this image" are tags too), so that the look is Carbon's, not hand-coloured.

## Implementation Decisions

### How the parts fit together

- All seven specs land on the feature branch `feature/viewer-layout-build` before it merges. This spec builds every region and the mechanisms the flows plug into. Each flow spec replaces its own tool's bar, target list and steps, and removes its old starting points.
- Until a flow's spec is built, that flow's old controls stay where they are today:
  - the Make band keeps Brush, Polygon and Enhance, Point and Place ETDRS grid as today;
  - the "+" buttons in Segmentations and on the ETDRS grids type stay;
  - Display keeps only its Registration and Blend sections (with "Use for OD/OS" and the registration view's controls).
  Display is deleted by whichever of the Registration and Blend specs lands last. The rail's final Make band (Segment S, ETDRS grid G, Registration R, Blend) comes with those specs.
- The generic mechanisms apply to today's tools as soon as this spec lands: the refusal in three places, nothing placed unseen, the Esc ladder, the selection row and the one Selected pane shape. Today's Brush with no segmentation selected, for example, refuses through row 2, the note and the pointer.
- Where a flow's mockup frame draws a region differently from the region tickets (view bar order, Selected pane shape, Segmentations header, narrow title), the region tickets win.

### Modules

- **Workspace state (the `Workspace` class):**
  - arming becomes "the Cursor whenever nothing else is", and Pan and the Browse / All tools mode go;
  - one-shot hand-back: a finished line returns to the Cursor with the line selected;
  - the Esc ladder as one ordered function over the window's state;
  - Keep grid size goes;
  - the Draw toggles stay as today until the Segment spec.
- **Tool list (registry and keymap):**
  - Cursor (V) is added; Pan (T) is removed;
  - bands are Cursor, View, Measure, Make;
  - the new icons for Cross-hair and ETDRS circle;
  - tooltips carry the name, the key and what the tool does;
  - every tool can declare a "can't act" reason, which the options bar, the pointer and the note all read.
  This one reason source is the seam the flow specs plug their refusals into.
- **Rail (ToolPalette):** one APG Toolbar. The blue bar is only on the armed tool. The Magnifier is a fill toggle behind a divider. The panel buttons take the header-action look. View and Measure fold only below about 660 px of window height, opened by the chevron (no long press). Tools that can't be used are aria-disabled with the reason in their tooltip.
- **Options bar (ToolOptionsBar):**
  - **Row 1:** in the fixed order (name, target, method, settings, actions, More, Keys), folded by measuring: settings into More last first, then the target cut to 120 px. The viewport number, the method and Scale never fold.
  - **Row 2:** one polite live region with three kinds (tip, instruction, warning). It wraps when the text doesn't fit (`whitespace-normal`). It keeps a refusal's text until the next action.
  - **Per-tool content in this spec:** the Cursor (tip, or the selection row), Zoom, Cross-hair, Distance and ETDRS circle (as in the user stories). Today's other tools keep their controls, laid out in row 1's order and looks.
- **Selection row:** one component for every kind: the name (the row's name), Hide, Delete (danger tertiary), Options. Read-only drops Delete. The flow specs give registrations, blends and form points the same row.
- **Refusal note:** one per viewport, at its top left. It copies row 2's refusal, fades after about 4 s, has no close button, and is never the only copy. The pointer is "not allowed" while the armed tool's reason is set and the pointer is over an image.
- **Canvas interaction (viewer tools):**
  - the Cursor's pointer handling has a pick order: handle, then stroke or body of the selected object, then stroke of any line, grid or point, then (on a click without a move) the topmost visible mask, then empty image, which pans and deselects;
  - every handle and point gets a hit area of at least 24 px;
  - every marker drawn on the image gets a 1 px dark halo;
  - a Zoom click centres the clicked point (today's Pan click moves to Zoom);
  - while a viewport's Hide overlays is pressed, any tool that places or paints is refused there; holding H only peeks.
- **Undo per object:** lines and grids gain an undo history like segmentations' (`DrawingHistory`). Moves, reshapes and a line's delete are undoable. Today's undo and redo keys (Ctrl+Z; Ctrl+Shift+Z or Ctrl+Y) act on the selected object, whatever its kind. A grid's move or reshape saves on the drop. A re-placed object is a new object with a new history.
- **Deletes:** a line goes at once, and its row stays struck through with Undo until another selection, a viewport change or the panel closing. Segmentations, grids and registrations keep their danger dialogs, which open on Cancel.
- **Header (WorkspaceHeader):**
  - left: the product name, then the set;
  - right: Mark ready and next ▾, a divider, patients open, save state, strip, Layout ▾;
  - the widths from 672 px up as the Header controls ticket gives them (1312, 1056 and 672 px; "N patients open" from 1584 px, else the count with a short word, ASSUMPTION "2 pts" with the full text in the tooltip);
  - the save state is words, or an icon with a count (Carbon badge with number).
- **Left panels:**
  - **Images:** 288 px. A row shows "Show in n" and − Remove on hover and focus, with the arrow pointer and a tooltip naming the gesture.
  - **Add images:** only adds. On the grading route, Remove also unlinks when the task saves the set's images (ASSUMPTION).
  - **Info:** its subtitle starts with the viewport number.
  - **Help:** sections by rail band, naming the keys-only ways.
- **Thumbnail strip:** tiles are pictures, 80 px tall, with viewport-number badges (grey; the selected viewport's on #0f62fe) and the title in the tooltip and accessible name. Public ID and Copy show on hover and on focus. The tile keeps today's gestures, with the arrow pointer.
- **Viewport grid and frame (ViewportGrid, ViewportFrame, ViewControls):**
  - Maximise always hides the others, and the row of small viewports goes;
  - one drop zone (the Overlay half goes);
  - the title bar order and cuts by cell width (ASSUMPTION: date, sex and age, and device drop below 640, 480 and 360 px of cell width; in a narrow cell the number, the eye and the ID's last 4 characters stay whole and the modality cuts first);
  - Show form window as a 24 px primary icon;
  - the view bar's order, folds and quiet state;
  - the Hide overlays toggle;
  - the B-scan combo box built on the existing `ui/combo-box` (the links over the image go; with no segmentation it stays a plain number field);
  - Lock with its word;
  - the selected cell carries aria-current.
- **Right panels (WorkspaceFrame's right rail, LayersPanel, FormsPanel):**
  - Segmentations, Overlays, then a divider and Grading or Forms; Display keeps only its flow sections until it is deleted;
  - titles carry the reach, with the image in their tooltip and accessible name; the image line under the title goes;
  - localizer lines, en-face projection and angio flow move from Display to Overlays rows with an eye, their modes in the Selected pane; O opens and closes the localizer lines' eye;
  - Opacity and Area stay at the top of Segmentations;
  - group headers are disclosures, row names are aria-pressed buttons, eye and Delete are separate buttons;
  - "Mine" everywhere;
  - empty hints name the rail tool and hide while it is armed;
  - Grading's contents stay as today until the Grading spec.
- **Selected pane (SelectedPane and the pane components):** one shape, replacing the four layouts. Icon-only ghost action row (Undo, Redo | Duplicate | the kind's own … Delete). "Edit with" is removed. Right-click "show only this" is removed. Toggles for settings that apply at once, all in the default toggle's layout (label, then On or Off).
- **Save-failure toast:** a Carbon error toast mounted in the viewport area, not the page's global toaster:
  - bottom right, left of the right panel, its bottom edge above the bottom view bar and the pager (about 64 px plus the gap);
  - 18 rem wide, on the notification tokens;
  - it stays until closed, takes no focus, and has one action, Show, which reveals the item (the existing reveal path) on its Retry.
  The header's save state stays red until every save succeeds.
- **`client/DESIGN.md`:** the build adds these deviation rows:
  - the save-failure toast;
  - options bar row 2;
  - the refusal note;
  - aria-disabled for options that can't be used now;
  - More and Keys with words;
  - the Scale trigger.
  It rewrites these existing rows:
  - Notification (inline);
  - Icon buttons;
  - Layers rows and empty types;
  - Overflow menu;
  - Content switcher;
  - On/off options (Keep grid size);
  - Resizable right panel (cite the 2x Grid slide-in panels);
  - Form window chip;
  - BIR: Display Reset (Esc);
  - BIR 6.3 (title starts with the number and eye);
  - BIR localizer lines;
  - WCAG 2.5.8 for the rail's chevron.
  Each row's wording is in the reversals page's Part 2.

### Accessibility contract

Every later spec inherits this. The full list is "Spec must state" in the review's a11y.md. User stories 102–120 restate it, and stories 30, 31, 46, 53–54, 61, 74, 76 and 99 cover the rest. The items that belong to a flow (Segment's list as an APG editable combobox; the dimmed rows in the registration view; the off "+ IR" tag with an icon; lists opened at arm time taking focus) are written into that flow's spec and follow this contract.

## Testing Decisions

- **A good test** drives the viewer the way a grader does (render, click, press a key, drag on the image) and checks what the grader can see or reach: text, roles, names, focus, state. It never checks internal fields. Expected values come from the map's decisions (the tickets' Answers, the review's decisions), not from the code under test. At RED, each new assertion must fail against today's code, one test at a time.
- **Seam 1, `WorkspaceFrame` rendered with stand-in viewers** (testing-library, jsdom, `mockWidth`, `expectNoAxeViolations`). It covers:
  - what each region holds, including the header at its widths from 672 px up and the right rail's three panels and titles;
  - the rail's order, single blue bar, toolbar roles and aria-disabled reasons;
  - the options bar's row order and fold order, and row 2's three kinds, wrapping and live region;
  - the selection row per kind;
  - the Selected pane's one shape and its read-only form;
  - the line delete with Undo, and the dialogs opening on Cancel;
  - the Esc ladder's order;
  - single-letter keys only from a viewport or a tile;
  - focus after a one-shot hand-back;
  - the toast's presence, action and lack of focus;
  - an axe pass on each region's states.
  Prior art: `WorkspaceFrame.test.ts`, `ToolPalette.test.ts`, `ToolOptionsBar.test.ts`, `WorkspaceHeader.test.ts`, `ImagesPanel.test.ts`, `ThumbnailStrip.test.ts`, `LayersPanel.test.ts`, `LinePane.test.ts`, `SegmentationPane.test.ts`, `workspace.test.ts` (arming rules through the `Workspace` class).
- **Seam 2, `viewerOf()`: a real `ViewerContext` on a synthetic image with a real `Workspace`.** It covers:
  - the Cursor's pick order (handle, body, stroke, topmost visible mask, empty image pans and deselects);
  - read-only objects select but don't move;
  - a grid body drag keeps its size;
  - undo restores a moved line or grid;
  - Distance hands back to the Cursor with the line selected;
  - a Zoom click centres;
  - a click with overlays hidden is refused and places nothing;
  - the 24 px hit area for a small handle;
  - Esc cancels a line's first point and saves nothing.
  Prior art: `viewTools.test.ts`, `Measure.test.ts`, `cursorDrawing.test.ts`, `PointTool.test.ts`.
- **Not tested automatically:** pixel layout that jsdom can't measure (the toast's offset above the view bar, fold widths beyond `mockWidth`, the dark halo, contrast). These are checked by hand on the dev build against the set's frames. There is no Playwright seam.
- **Not tested on their own:** thin wrappers such as tooltips' text and icons are covered through their callers. No test restates a constant (icon names, key letters).

## Out of Scope

- **The five flows, each in its own spec:**
  - Segment: one Segment tool, the "Paint into" list with New, Class ▾, methods, the region box by clicks, the compacted bar;
  - ETDRS grid: G makes grids, steps, other grids hide, refused while overlays are hidden;
  - Registration: the R picker, the registration view's bar with one Appearance button, pairs, Back to grid, the header naming the view, registration rows in Overlays, "Use for OD/OS" going;
  - Blend: the Blend tool, the blend row and pane, mode pane-only, "+ IR";
  - Grading: form points as the one armed tool, refused outside the form's images, the grade picker, the Grading panel's arrangement, the Comment button.
- **The narrow window and hard cases, in their own spec:** below 672 px, which covers ☰ for the set, panels as modal over the images, the strip moving into Layout, More and Keys icon-only, the Grading footer and right overlay going, and the Magnifier as today. Also the check of the hard cases (16 images over two patients, long names, OCT beside a fundus) across every region.
- **New features the map ruled out:**
  - linking viewports and choosing which registration lines up the cross-hair (GitHub issue 377);
  - a cursor readout and a bottom status line;
  - a Form tool on the rail;
  - number fields for moving objects (review decision 2: delete and place again instead).
- Library, Tasks and Admin pages.
- Distance lines saved to the database, and the other points of PR 371's review that the map left out.
- Changes after the team's verdict on the demo.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`:
  - `map.md`;
  - tickets 05–08 and 11–18, 27 and 29 (Answers with their amendments; the later ticket wins);
  - the control placement table (`assets/28-control-placement.md`, every control's region by its inventory ID);
  - the reversals page (`assets/30-what-the-proposal-reverses.md`, Part 2 for `DESIGN.md`);
  - the set (`assets/29-full-set/`, the At rest and Details screens);
  - the full-set review (`assets/review-2026-12-14/README.md`: this spec takes decisions 1, 2, 4, 5 and 8 and the "For the specs" items that touch the skeleton; `a11y.md`'s "Spec must state" in full).
  These live on the local branch `wayfinder/roadmap-2026`, which is not pushed.
- **Review decisions in this spec:**
  - 1: a Zoom click centres;
  - 2: delete and place again is the single-pointer way to move an object;
  - 4: row 2 wraps;
  - 5a: the toast is raised above the bottom view bar and pager;
  - 5b: the held-by notice as `DESIGN.md` records it;
  - 8: one selection row for every kind.
  Decisions 3, 6, 7 and 9 belong to the Segment, Registration and Blend specs.
- **Signed off, waiting on the clinical lead:** the title bar's new order changes `DESIGN.md`'s BIR 6.3 guard ("patient ID first" for several patients). Kaustav signed it off (ticket 32 Q2), and the clinical lead's view comes with the team's verdict.
- **ASSUMPTIONs carried from the map:**
  - the tips' wording;
  - the title bar's drop widths and the view bar's fold widths;
  - Remove also unlinking on the grading route;
  - the panel title's tooltip carrying the image;
  - the narrow count's short word;
  - the struck line row also going when the selected viewport changes.
- **The baseline has moved since the map's mockups.** The map drew on `a16a8ef7`; development at `72b2c97a` contains it plus later merges (OCT angiography's choice in Display, 16-bit DICOM, light theme). The angio flow's Display choice is moved to an Overlays row here, as the map amended.
- **GLOSSARY.md** isn't on development yet. The map's Viewer terms (Cursor, Selected object, Region, Reach, Title bar, View bar, Thumbnail strip, Right panel, Selected pane) are used in this spec as defined there.
