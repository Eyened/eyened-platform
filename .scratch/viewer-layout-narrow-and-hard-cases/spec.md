# Viewer layout, part 7: the narrow window and hard cases

Label: status/ready-for-agent
Type: type/feature
Blocked by: viewer-layout-skeleton (`.scratch/viewer-layout-skeleton/spec.md`)

Part 7 of 7. Part 1 builds every region from 672 px up. Parts 2 to 6 build the five flows. This part makes the same layout work below 672 px (42rem), and checks the hard cases across every region and flow: many images, several patients, long names, an OCT beside a fundus, and a 600 px window.

The checks of a flow at 600 px apply to each flow spec that has landed. All seven specs land on `feature/viewer-layout-build` before it merges, so the last of them runs every check.

## Problem Statement

Below 672 px today's viewer turns into a different product.

- **Both rails go.** The left rail becomes a ☰ overlay with Images, Info and Help tabs. The right rail becomes an overlay opened from a header button. Arming a tool takes three taps.
- **The set moves to a footer.** The holder, status and set move sit in a Grading footer under the images. On a narrow page load, Grading opens by itself with focus in that footer.
- **Failures hide.** The only sign of a failed save in the narrow header is a red dot on the right overlay's button.
- **The options bar loses its tool cell.** With no rail beside it, the bar has no tool cell and wraps.

The decided layout keeps both rails and moves controls instead of dropping them. Nothing yet says how each region behaves at 600 px, or checks that the hard cases still read: two patients on one page, 16 images, long segmentation, form and patient names, and an OCT beside a fundus.

## Solution

Below 672 px the layout keeps its regions, and the images take the squeeze (about 504 px of width at 600 px).

1. **Both rails stay.** A tool is one tap, as at every width.
2. **Panels open over the images,** below the options bar, as modal panels:
   - a left panel from the left rail, a right panel from the right rail;
   - focus inside, Esc or the rail button closes, and focus goes back to the rail button;
   - showing an image from Images closes the left panel.
3. **The header:**
   - **Left:** a ☰ at the start holds only the set (label, status tag, holder, Claim or Give back, Task overview), then "12 of 240" and ‹ ›.
   - **Right:** the Comment icon, Mark ready and next ▾, the divider, "2 pts", the save icon with its count, then Layout ▾. The strip's toggle moves into the Layout popover.
   - **/view** has no ☰.
4. **The options bar:**
   - The tool's name leaves row 1; the tool cell shows the tool and names it for assistive technology.
   - More and Keys go icon only.
   - Row 2 never folds; it wraps.
5. **What goes:** the Grading footer, the right-overlay button, the ☰ overlay with its tabs, and Grading opening by itself.
6. **As today:**
   - the strip starts off below 672 px;
   - the pager hides its page list;
   - the Magnifier floats from the bottom-left corner at the size picked;
   - the form window is a pop-up.
7. **The hard cases** are checked in every region and flow, at 1440 px and at 600 px, against the signed-off set's frames.

## User Stories

### Rails and panels

1. As a grader in a narrow window, I want both rails to stay, so that arming a tool takes one tap, as in a wide window.
2. As a grader in a narrow window, I want the images to take the squeeze instead of the rails, so that no control leaves the screen.
3. As a grader in a narrow window, I want a left panel (Images, Info, Help) to open from its rail button over the images, below the options bar, so that the tool's message stays in sight.
4. As a grader in a narrow window, I want a right panel (Segmentations, Overlays, Grading or Forms) to open from its rail button over the images, below the options bar, so that it works as the left one does.
5. As a keyboard user, I want a panel opened over the images to keep focus inside it, so that Tab doesn't wander under it.
6. As a keyboard user, I want Esc or the rail button to close a panel opened over the images, with focus back on that rail button, so that I return where I started.
7. As a grader, I want opening a panel on one side to close an open panel on the other, so that only one panel covers the images.
8. As a grader, I want "Show in n", a double-click or Enter on an Images row to close the left panel once the image shows, so that I see it without another tap.
9. As a grader, I want the Selected pane, opened by Options on the Cursor's bar, to open with its right panel over the images, so that the selection's settings are one tap away.
10. As a grader, I want the left panel at 288 px and the right panel at its minimum width when they open over the images, so that their rows read as in a wide window.
11. As a grader, I want a panel's title to keep its reach ("Segmentations · Viewport 5") with the image in its tooltip and accessible name, so that I know what it follows while it covers the title bars.
12. As a grader, I want crossing 672 px to close a panel open over the images, with the wide side reading my stored panel choices again, so that resizing never leaves a panel stuck.
13. As a grader, I want the rail's bands to fold into their flyouts when the window is short, as part 1 builds them, so that a short and narrow window keeps every tool.

### Header

14. As a grader on the grading route in a narrow window, I want a ☰ at the header's start that holds only the set (its label, status tag, holder, Claim or Give back, Task overview), so that the set's details are one tap away.
15. As a grader, I want ☰ to work in every holder state, including a set someone else holds, so that I can always see who holds it.
16. As a grader, I want "12 of 240" and ‹ › beside ☰, so that moving between sets stays one tap.
17. As a grader, I want Mark ready and next ▾ to stay in the header, before the divider, so that the set's main move never takes an extra tap.
18. As a grader, I want the Comment button as an icon beside Mark ready, with its dot, not inside ☰, so that the set's comment stays one tap away.
19. As a grader with two patients open, I want the count with a short word ("2 pts") and the full text in the tooltip, so that it doesn't read as two warnings.
20. As a grader, I want the save state as its icon with a count of failed saves, so that a failure has a visible control at every width.
21. As a grader, I want Layout ▾ to hold the strip's toggle below 672 px, so that the strip can still be turned on.
22. As a grader on /view, I want no ☰, because there is no set to hold, so that /view's header stays simple.
23. As a keyboard user, I want ☰ to be a button with aria-expanded, opening a non-modal panel under the header that Esc closes with focus back on ☰, so that it behaves as the other header popovers do.
24. As a screen-reader user, I want the ☰ and Comment icons named by their tooltip text ("Set 12", "Comment, has a comment"), so that what I hear matches what others see.
25. As a grader, I want Claim and Give back in ☰ to act and close the menu, as in the wide header, so that each still costs two taps.
26. As a grader, I want the status tag and holder to show in ☰ with the same words as in the wide header, so that one set reads the same at every width.

### Options bar

27. As a grader in a narrow window, I want the tool's name to leave row 1 while the tool cell shows the tool, so that row 1 keeps room for the target and settings.
28. As a screen-reader user, I want the tool cell and row 1 to still name the armed tool in text, so that I know which tool is armed when its name isn't shown.
29. As a grader, I want More and Keys icon only below 672 px, named by their tooltips, so that row 1 keeps room.
30. As a grader, I want row 2 never to fold and to wrap when its text doesn't fit, so that a step, an instruction or a refusal is never cut.
31. As a grader in Segment at 600 px, I want Paint / Erase and Questionable still in sight (review decision 6 B′), so that I always see what a stroke writes.
32. As a grader in the registration view at 600 px, I want Back to grid in sight, with the pair text then the name's word folding first (review decision 7 F), so that I can always leave the view.
33. As a grader with G armed at 600 px, I want G's step circle and Radius fraction's fold to follow part 3, so that I can place a grid in a narrow window.
34. As a grader placing form points at 600 px, I want the stepper and Keys never to fold, the question and form cutting first, so that I can step through points.
35. As a grader with the Cursor and a selection at 600 px, I want the selection row's name to cut before its actions, so that Hide, Delete and Options stay one tap.

### Viewports

36. As a grader with four viewports at 600 px (cells about 250 px), I want each title to keep the number, the eye and the patient ID's last 4 characters whole, the modality cutting first, so that I can tell eyes and patients apart.
37. As a grader, I want View ▾ to shrink to its icon (tooltip "View") when its word doesn't fit, and never go, so that render mode and W/L stay reachable.
38. As a grader, I want the view bar's states (Hide overlays, the B-scan field, Lock, a blend's Series position or Flicker buttons) to keep their place at 600 px, so that no state hides itself.
39. As a grader, I want the pager under the grid to hide its page list below 672 px and keep "Images 1–4 of 16" and ‹ ›, as today, so that I can still turn pages.
40. As a grader, I want the strip to start off below 672 px, as today, with Images as the list, so that the images get the room.
41. As a grader, I want the Magnifier as today in a narrow window (from the bottom-left corner, at the size I picked, remembered per browser, with the gripper's next-corner click), so that it works as I know it.
42. As a grader, I want the save-failure toast above the bottom view bar and pager at 600 px too, so that it never hides a focused control.
43. As a grader, I want the refusal note at a viewport's top left to wrap within the cell at 600 px, so that a refusal is readable in a small cell.
44. As a grader, I want the "held by another" notice to keep part 1's place over the bottom of the canvas at 600 px, so that it stays unmissable.

### What goes

45. As a grader, I want the Grading footer gone, because the set lives in the header and ☰, so that the set's controls sit in one place at every width.
46. As a grader, I want the right-overlay header button gone, because the right rail stays, so that there is one way to open a right panel.
47. As a grader, I want today's ☰ overlay with Images, Info and Help tabs gone, because the left rail stays, so that there is one way to open a left panel.
48. As a grader, I want Grading not to open by itself on a narrow page load, so that the images show first.

### Flows at 600 px

49. As a grader segmenting at 600 px, I want the Paint into list to open with focus and its two-line entries readable, so that I can pick a target in a narrow window.
50. As a grader in the registration view at 600 px, I want the two cells side by side with their titles naming Fixed and Moving, so that pairing works in a narrow window.
51. As a grader blending at 600 px, I want the "With ▾" list to open with focus, and the blend's pane to open over the images from Options (review decision 9 accepts this cost), so that I can blend in a narrow window.
52. As a grader grading at 600 px beside the form window, I want Grade, placing and Mark ready and next to work as in a wide window, so that grading on a small screen works.

### Hard cases

53. As a grader with 16 images over two patients, I want the pager, the Images panel's patient groups, the title IDs and "2 pts" to keep the patients apart at 1440 px and at 600 px, so that I never grade the wrong patient.
54. As a grader with two OD images of one patient on one page at 600 px, I want their titles still told apart (by number, and by the modality where it fits), with the full title in the tooltip, so that I can tell which is which.
55. As a grader with long segmentation names, I want Paint into's target to cut to its 120 px minimum with its feature whole, and the full name in the tooltip, so that a long name never pushes controls away.
56. As a grader with long form, question and schema names, I want the Grading panel's schema name to wrap and the Form points bar's question to cut first, so that the controls stay in place.
57. As a grader with long patient IDs, I want them cut from the front, keeping the last digits, so that two IDs that differ at the end stay apart.
58. As a grader with an OCT beside a fundus, I want the B-scan field, Lock and the slice scrollbar on the OCT's cell only, and G and form points refused on the B-scan with their reason, so that mixed modalities behave.
59. As a grader with many segmentations and overlays, I want Segmentations' and Overlays' groups to fold and scroll within their panel, so that long lists don't push the panel off.
60. As a grader with many registrations of one eye, I want R's list to scroll with its two-line options readable, so that I can pick one among many.

### Accessibility

61. As a low-vision grader zoomed to 400 %, I want the viewer at 320 CSS px wide to keep the narrow layout's controls reachable, so that zoom doesn't hide controls (the build checks what this gives; see Further Notes).
62. As a keyboard user, I want every control moved for a narrow window to keep its place in the Tab order (☰ first in the header, Comment before Mark ready), so that the order matches what I see.
63. As a voice-control user, I want each icon-only control in a narrow window to keep a name that starts with its tooltip text, so that I can say what I see.
64. As a screen-reader user, I want a panel opened over the images exposed as a modal dialog named by its title, so that I know I'm in it.

## Implementation Decisions

- **One breakpoint:** 42rem (672 px), the one today's code uses (`md`). Part 1's wider widths (1584, 1312, 1056 px) are unchanged.
- **WorkspaceFrame below 42rem:**
  - Both rails keep their width. The narrow state (`overlay: "menu" | "right"`), the footer, the "start on Grading" path and the two header buttons go.
  - The left and right panels render over the viewport area, below the options bar, through one modal-panel wrapper: focus trap, Esc closes, focus returns to the rail button that opened it, named by the panel's title.
  - Opening one side closes the other.
  - Crossing 42rem closes the open panel and reads the stored panel choices again on the wide side, as today.
  - Showing an image from Images closes the left panel.
- **WorkspaceHeader below 42rem (grading route):**
  - left: ☰, "12 of 240", ‹ ›;
  - right: Comment (icon), Mark ready and next ▾, the divider, the patient count's short word, the save icon with count, Layout ▾.
  - ☰ is a button with aria-expanded that opens a non-modal panel under the header holding HolderControl, the status tag, Claim or Give back, and Task overview: the same components as the wide header, laid out in a column.
  - /view has no ☰.
  - The strip toggle renders inside the Layout popover (as today's rule, HD-11 and LY-03).
- **ToolOptionsBar below 42rem:**
  - The tool cell stays, because the rail stays. Row 1 drops the tool's visible name and keeps it as the bar's accessible name.
  - More and Keys render icon only.
  - Row 2 wraps (part 1).
  - Each flow's fold order is its own spec's; this part only checks them at 600 px.
- **Unchanged below 42rem, by decision:**
  - the strip's narrow default (`workspacePrefs`);
  - the pager hiding its page list;
  - the Magnifier;
  - the toast's place (part 1);
  - the held-by notice (part 1);
  - the form window.
- **Hard-case fixtures:** one shared test fixture builds the hard cases for both seams:
  - 16 images over two patients;
  - two OD images of one patient (CF F1, CF F2);
  - a long segmentation name, a long form, question and schema name, and long patient IDs differing only at the end;
  - an OCT beside a fundus;
  - many registrations of one eye.
  
  It extends today's workspace test utilities, not a new harness.
- **Server changes:** none.

## Testing Decisions

- **A good test** follows part 1's rule: drive the viewer as a grader does and check what the grader sees or reaches. Expected values come from the tickets' narrow rules (05 Q12, 06 finding 3, 11 Q1 and Q3, 13 Q6 and Q12, 14, 15, 16 and 29 Q8 and Q9), the review's decisions 6, 7 and 9, its UX 9, and a11y's "Spec must state", not from the code. At RED, each new assertion must fail against the build before this part, one test at a time.
- **Seam 1, `WorkspaceFrame` with stand-in viewers, at a mocked 600 px width (`mockWidth`).** It covers:
  - both rails present, and a tool armed in one tap;
  - a left and a right panel opening over the images, modal: focus inside, Esc and the rail button closing, focus back on the rail button, one side at a time;
  - Images closing the left panel on show;
  - crossing 42rem closing the panel;
  - the header's ☰ contents and its absence on /view;
  - Comment as an icon with its name and dot;
  - "2 pts" with the full tooltip;
  - the save icon's count;
  - the strip toggle in Layout;
  - the options bar's tool name hidden but named, and More and Keys icon only with names;
  - no footer, no overlay buttons, and Grading not opening by itself;
  - an axe pass on the narrow header, ☰ and a panel open over the images.
  
  Prior art: `WorkspaceFrame.test.ts`, `WorkspaceHeader.test.ts`, `ToolOptionsBar.test.ts`, `PatientsOpen.test.ts`, `workspacePrefs.test.ts` (each already mocks the width).
- **The hard cases in seam 1,** at 1440 and 600 px, with the shared fixture. They cover:
  - two patients told apart in titles, Images and the header;
  - the long names cutting where their specs say;
  - the OCT's controls on its cell only;
  - G's and form points' refusals on the B-scan.
- **Not tested automatically:** pixel fits that jsdom can't measure. These are:
  - Segment's bar and the registration view's bar at 600 px;
  - the title cuts by cell width;
  - View ▾ shrinking;
  - the toast's offset;
  - the Magnifier's coverage;
  - the 320 px reflow.
  
  They are checked by hand on the dev build, against the signed-off set's At rest, flow and Details frames at 600 px. Resizing the Chrome window has no effect on the dev host, so the checks use a same-origin iframe of exact width. There is no Playwright seam.

## Out of Scope

- **Every rule from 672 px up:** parts 1 to 6.
- **The flows' own fold orders:** they are defined in parts 2 to 6. This part only checks them at 600 px.
- **Options the map didn't take:**
  - a header that scrolls sideways;
  - Claim in Mark ready's ▾ below 672 px;
  - the selected viewport moved aside beside a panel;
  - the Magnifier shrinking by itself or opening Small when narrow;
  - a minimum cell width with fewer viewports per page;
  - a blend mode dropdown on the view bar (review decision 9).
- **Touch and pen gestures** beyond what today's pointer events give (no ticket covers them).
- **A design for widths below 600 px:** this part only checks what 320 px gives.
- **Server changes:** none.

## Further Notes

- **Sources of the decisions:** the viewer layout map in the `wayfinder-roadmap` worktree, `docs/roadmap/viewer-layout/`, on the local branch `wayfinder/roadmap-2026`, which is not pushed:
  - ticket 05 Q12 (both rails stay; panels over the images);
  - ticket 06 and its review, finding 3 A (modal panels below the options bar);
  - ticket 11 Q1 B (☰ holds only the set), Q3 A (the strip toggle into Layout), and its 2026-12-14 amendment (the Comment icon beside Mark ready, an ASSUMPTION);
  - ticket 13 Q6 and Q12 (the tool name leaves row 1, More and Keys icon only);
  - ticket 14 (left panel over the images, closed by a load);
  - ticket 15 (the pager's list hides);
  - ticket 16 and ticket 29 Q8 A (the narrow title, View ▾ as an icon);
  - ticket 17 (right panels over the images);
  - ticket 27 (the strip starts off, Images the only list);
  - ticket 29 Q9 A (the Magnifier as today);
  - the control placement table (HD-03, HD-04, HD-11, HD-13, HD-14, GR-17);
  - the reversals page (the narrow header and footer row);
  - the full-set review: decisions 4 (row 2 wraps), 6 B′ and 7 F (at 600 px), 9 A (the pane over the images), UX 9 ("2 pts"), and a11y's "Spec must state" (icon-only names, the tool named for assistive technology below 42rem, ☰ and Comment named).
- **Review decisions checked here:** 4, 6, 7 and 9 at 600 px. They are built in parts 1, 2, 4 and 5.
- **A risk for the build:** UX review 4 found that with 16 images, two OD CF images of one patient (F1, F2) can get the same narrow title once the modality cuts ("OD · CF… · …0417"). Ticket 29 Q8 keeps the modality cutting first. The viewport number and the tooltip still tell them apart. The hard-case check records whether that is enough, and if not, raises it with Kaustav rather than changing the rule here.
- **The 320 × 256 reflow case** (WCAG 1.4.10 at 400 % zoom) was left to the build by the 06 review. This part checks what the narrow layout gives at 320 px, and reports it. It doesn't design for it.
- **ASSUMPTIONs:**
  - **One panel at a time:** opening a panel on one side closes the other.
  - **☰'s panel:** it is a non-modal panel under the header, named "Set 12".
  - **The Comment icon:** it stays beside Mark ready, not in ☰ (ticket 11's amendment).
  - **"2 pts":** part 1's short word.
  - **The patient ID's last 4 characters** tell IDs apart. The build checks this against the ID formats in use.
- **Code facts at the baseline (development `72b2c97a`):**
  - **WorkspaceFrame below 42rem:** both rails have width 0. A narrow `overlay` state opens either a ☰ menu (Images, Info and Help tabs) or the right column, from two header buttons, never stored. A Grading footer holds the set's tag, holder and status. A narrow page load on the grading route opens Grading with focus on the footer's button. Crossing 42rem closes the overlay.
  - **ToolOptionsBar below 42rem:** it has no tool cell and may wrap.
  - **workspacePrefs:** the strip starts off below 42rem.
  - **The header's widths:** `lg` (66rem), `xlg` (82rem) and 99rem.
  - **The test utilities' `mockWidth`** answers the 42rem query, so seam 1 can render the narrow layout.
