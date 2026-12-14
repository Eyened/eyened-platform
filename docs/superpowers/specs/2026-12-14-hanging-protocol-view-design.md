# Hanging protocol view from task config — Design

**Date:** 2026-12-14
**Status:** Approved
**Branch:** `feature/378-hanging-protocol-view`
**Issue:** [#378](https://github.com/Eyened/eyened-platform/issues/378)
**Scope:** Client (`client/`), a shared config model in `orm/` and its use in the task importer. No database schema change.

## Context

Opening a subtask from the task list goes to `/tasks/{taskId}/set/{n}`: the general grading workspace. It has free layout presets, drag and drop, a tool rail with every tool, and side panels. That suits open-ended grading. It slows down tasks that repeat one narrow action on every set, such as drawing several features on OCT B-scans.

`TaskDefinition.TaskConfig` is a free-form JSON column. The client reads a few keys from it (`form_schema_name`, `layout`, `point_marker`, `task_panel`) through `mergeClientConfig` and `parseTaskPanelConfig`. No key selects a view or declares a layout.

## Goal

A task definition can declare one or more **protocols**. A protocol is a fixed, task-specific view of a subtask, described entirely in `TaskConfig`:

- the grid of viewports,
- which subtask image goes in which viewport,
- the type of each viewport and its options,
- which segmentation targets exist,
- which tools and toggles appear.

The code supplies a small set of reusable viewport types and the state they share. It hard-codes no modality, feature, tool list or layout.

The first protocol configuration is OCT fluid segmentation. An optional SLO and the OCT projection sit in the top row, next to one B-scan tile per fluid type (IRF, SRF, PED). Below them is one large B-scan viewer for drawing.

## Non-goals

- Replacing or changing the `set` route or the general `Workspace`.
- Editing protocols in a UI. Protocols are authored in `TaskConfig` JSON.
- Free layout changes inside a protocol view (no drag and drop, presets, paging or resizing).
- Showing other graders' or model segmentations as references.
- Persisting toggle state across visits or in the URL.
- A server write endpoint for task definitions.

---

## Concepts

| Term | Meaning |
|---|---|
| Protocol | One entry under `TaskConfig.protocols`, keyed by a short id. One link per protocol in the subtask row. |
| Source | A named image slot, filled from the subtask's images by match rules, or derived from another source (an OCT projection). |
| Target | A segmentation target: a feature, its data representation and, for MultiClass or MultiLabel, one subfeature index. |
| Viewport type | A component that renders one grid cell. Chosen by `type`, parameterised by the cell's config. |
| Shared view state | State all viewports in one protocol view read and write: the slice per volume source, the active target, and the projection toggles. |

## Route and entry point

- Route: `/tasks/{taskId}/protocol/{key}/{n}`. `n` is the 1-based set number, as in `/set/{n}`.
- `SubTaskRow` keeps its set link. For every protocol in the task's config, it adds a link labelled with the protocol's `label`. The link opens in a new tab, like the set link.
- An unknown `key` shows an error page that names the protocols the task defines.
- The page loads data as the set route does (`fetchTask`, `fetchSubTaskByIndex(..., { with_images: true })`). It then renders `ProtocolView` instead of `TaskMain`.

## Config schema

```json
{
  "protocols": {
    "<key>": {
      "label": "string, shown on the subtask row link",
      "header": ["set_nav", "status"],
      "sources": {
        "<sourceName>": { "match": { "<field>": "<value or list>" }, "required": true },
        "<derivedName>": { "projection_of": "<sourceName>" }
      },
      "targets": [
        {
          "key": "string",
          "label": "optional, defaults to the feature (or subfeature) name",
          "feature_id": 0,
          "data_representation": "Binary | DualBitMask | MultiClass | MultiLabel",
          "subfeature": 0,
          "color": "optional CSS colour",
          "projection": true
        }
      ],
      "grid": [[1, 2], [3, 3]],
      "viewports": {
        "1": { "type": "<viewport type>", "...": "type-specific options" }
      }
    }
  }
}
```

Rules:

- `header`: an ordered list of header items. An empty or missing list means no header. Items: `set_nav` (set title plus previous and next set, staying on the same protocol) and `status` (the subtask status buttons). Both reuse the existing task panel parts.
- `sources`:
  - `match` compares fields of the instance: `modality`, `dicom_modality`, `etdrs_field`, `laterality`, `anatomic_region`, and `dimension` (`"2D"` or `"3D"`). A list value matches any of its entries. Images are tried in subtask order, and the first image that matches all fields fills the source. An image fills at most one matched source.
  - `required` defaults to `false`.
  - `projection_of` names a 3D source. It yields that volume's en-face projection.
- `targets`:
  - `subfeature` is required for MultiClass and MultiLabel and not allowed otherwise.
  - Targets that share a `feature_id` and `data_representation` share one segmentation.
  - `projection` sets the default of the projection toggle; it defaults to `true`.
  - `color` falls back to the existing segmentation palette.
- `grid` is a matrix of viewport numbers. Equal numbers form one cell, and each number's cells must form a rectangle. Rows are equal height and columns equal width unless `row_sizes` / `col_sizes` (relative weights) are given.
- `viewports` has exactly one entry per number used in `grid`.

### Viewport types (first set)

**`image`** shows one source, read-only.

| Option | Values | Default |
|---|---|---|
| `source` | source name | required |
| `overlays` | any of `target_projection`, `slice_line` | `[]` |
| `click` | `none`, `jump_to_slice` | `none` |

- `target_projection` paints every target whose projection toggle is on, using the existing en-face projection path. Where the path can't map the volume onto this image (no registration), the overlay is absent, and the viewport footer says why.
- `slice_line` draws the current slice's position (the existing locator lines, current slice only).
- `jump_to_slice` sets the shared slice of the linked volume to the slice nearest the click.

**`target-selector`** shows one target on a volume source at the shared slice.

| Option | Values | Default |
|---|---|---|
| `source` | 3D source name | required |
| `target` | target key | required |
| `toggles` | any of `active`, `projection` | `["active", "projection"]` |

- It shows only this target's mask, in the target's colour, and follows the shared slice. It does not draw, scroll, zoom or pan.
- The `active` toggle makes this target the drawing target. Only one target is active at a time.
- The `projection` toggle shows or hides this target on `image` viewports that have `target_projection`.
- The label shows the target label. Next to it is a mark when the target's segmentation doesn't exist yet.

**`editor`** shows a volume source at the shared slice and draws on the active target.

| Option | Values | Default |
|---|---|---|
| `source` | 3D source name | required |
| `tools` | ordered list from `brush`, `polygon`, `enhance`, `zoom`, `pan`, `undo`, `redo` | `["brush", "undo", "redo"]` |
| `tool_options` | any of `paint_erase`, `brush_size`, `questionable` | `[]` |
| `show_targets` | `active`, `all` | `active` |

- Only the listed tools appear, as icons in a thin bar on the editor. The first modal tool is armed on open.
- The wheel and the arrow keys change the shared slice. The existing undo and redo shortcuts work when the editor has focus.
- `show_targets` decides whether the editor paints only the active target or all targets.
- With no active target, drawing is blocked, and the bar says so.

New viewport types are added by writing a component and registering it under a type name. Parser, schema model and docs gain the type's options at the same time.

## Behaviour

### Sources

- Sources resolve once on load.
- A missing required source shows an error in place of the protocol view. The error names the source and its match rule.
- A missing optional source leaves its viewports empty, each with a "No matching image" note.
- In this first version, every `target-selector` and `editor` viewport in one protocol must use the same 3D source. The parser rejects a config that mixes volumes. This keeps one shared slice and one set of targets per view.

### Shared slice

- One slice index per 3D source. It starts at the middle B-scan.
- The editor (wheel, keys), `jump_to_slice` clicks, and set navigation change it. Target selectors follow it.
- It reuses `Registration`, so the slice line on image viewports stays in sync.

### Targets and segmentations

- On load, each target looks up an existing segmentation that matches all of: the target volume's image, the target's `feature_id`, the current user as creator, and this subtask's `subtask_id`. Segmentations from other subtasks, or with no subtask, are never used. If several match, the most recently modified wins. If the match has a different data representation from the target's, the view shows an error for that target instead of drawing on it.
- A target without a segmentation is created on its first stroke: the current user as creator, `subtask_id` set, and the volume's dimensions and sparse axis. Targets that share a segmentation create it once.
- Drawing on a MultiClass or MultiLabel target edits only that target's subfeature index.
- Undo and redo act on the active target's segmentation at the current slice, using the existing per-slice history. Saving uses the existing debounced save.

### Toggles

- `active` is exclusive. On open, the target of the first `target-selector` that has the `active` toggle is active. Turning on another target's toggle moves the active state; the active toggle can't be turned off directly.
- `projection` toggles are independent. Their defaults come from each target's `projection` value.
- No toggle state survives a reload.

### Header and navigation

- `set_nav` moves between sets with the same protocol key, as `navigateSubtaskIndex` does for the set route.
- `status` shows and changes the subtask status, as the task panel does.

## Validation

- **Client**: `parseProtocolConfig(config, key)` returns either a typed protocol or a list of errors, each with a JSON path. The route shows the errors instead of the view. The subtask row shows a link for every key under `protocols`, so a broken protocol still reaches its error page.
- **Server**: the Pydantic model `ProtocolsConfig` lives in `orm/eyened_orm` and applies the same structural rules. The task importer validates `task_definition_config.protocols` with it and rejects the row on error. It also checks that every `feature_id` exists and that `subfeature` is a valid index for MultiClass and MultiLabel features.
- The client and server rules come from the same written schema (this document, and later the public docs page). Tests on both sides cover the same fixture configs.

## Architecture

```mermaid
flowchart LR
  SubTaskRow -->|"protocol link"| ProtocolRoute
  ProtocolRoute --> LoadTaskAndSubtask
  ProtocolRoute --> ParseProtocolConfig
  LoadTaskAndSubtask --> ResolveSources
  ParseProtocolConfig --> ResolveSources
  ResolveSources --> ProtocolView
  ProtocolView --> ProtocolHeader
  ProtocolView --> ProtocolGrid
  ProtocolGrid --> ViewportRegistry
  ViewportRegistry --> ImageViewport
  ViewportRegistry --> TargetSelectorViewport
  ViewportRegistry --> EditorViewport
  ProtocolState["ProtocolState: slice, targets, active, projection toggles"] --- ImageViewport
  ProtocolState --- TargetSelectorViewport
  ProtocolState --- EditorViewport
```

New units, under `client/src/lib/protocol/`:

| Unit | Responsibility | Depends on |
|---|---|---|
| `protocolConfig.ts` | Types and `parseProtocolConfig`; grid area computation | nothing |
| `resolveSources.ts` | Match subtask images to sources; derive projections | instance metadata |
| `protocolState.svelte.ts` | Shared state: slice, targets (segmentation lookup and lazy create), active target, projection toggles | `ViewerWindowContext`, segmentation API |
| `ProtocolView.svelte` | Builds `ViewerWindowContext` and `ProtocolState`; renders header and grid | the above |
| `ProtocolGrid.svelte` | CSS grid from `grid`; one cell per viewport | `viewportRegistry` |
| `viewportRegistry.ts` | Maps `type` to component | viewport components |
| `viewports/ImageViewport.svelte`, `TargetSelectorViewport.svelte`, `EditorViewport.svelte` | One viewport type each | `Viewer`, `ViewerContext`, `bindDrawTool`, `EnfaceProjectionManager`, locator overlay |

Route: `client/src/routes/tasks/[taskid]/protocol/[key]/[n]/+page.svelte`.

Server side: `orm/eyened_orm/task_protocols.py` (Pydantic model), called from the importer's task-definition mapping.

Reuse rules:

- Viewports reuse `Viewer` and `ViewerContext` for rendering, and the existing tool classes for drawing. They don't mount `MainViewer` or `WorkspaceFrame`, which carry the general workspace's chrome.
- Where a piece of `MainViewer` (projection source resolution, draw binding, mask repaint) is needed but tied to `MainViewer`, move it out into a function that both use. Don't copy it.

## Worked example: fluid segmentation

One feature `Fluid` (here id `201`) with subfeatures IRF (1), SRF (2) and PED (3), stored as one MultiClass segmentation, so each pixel holds at most one fluid type. The SLO is optional. Without it, cell 1 shows the "No matching image" note and the rest works unchanged.

Top row: SLO, OCT en-face projection, IRF B-scan, SRF B-scan, PED B-scan. Below: the main B-scan editor.

```json
{
  "protocols": {
    "fluid": {
      "label": "Fluid",
      "header": ["set_nav", "status"],
      "sources": {
        "oct": { "match": { "modality": "OCT", "dimension": "3D" }, "required": true },
        "slo": { "match": { "modality": ["InfraredReflectance", "BlueReflectance", "GreenReflectance"], "dimension": "2D" } },
        "proj": { "projection_of": "oct" }
      },
      "targets": [
        { "key": "irf", "feature_id": 201, "data_representation": "MultiClass", "subfeature": 1 },
        { "key": "srf", "feature_id": 201, "data_representation": "MultiClass", "subfeature": 2 },
        { "key": "ped", "feature_id": 201, "data_representation": "MultiClass", "subfeature": 3 }
      ],
      "grid": [[1, 2, 3, 4, 5], [6, 6, 6, 6, 6]],
      "row_sizes": [1, 3],
      "viewports": {
        "1": { "type": "image", "source": "slo", "overlays": ["target_projection", "slice_line"], "click": "jump_to_slice" },
        "2": { "type": "image", "source": "proj", "overlays": ["target_projection", "slice_line"], "click": "jump_to_slice" },
        "3": { "type": "target-selector", "source": "oct", "target": "irf" },
        "4": { "type": "target-selector", "source": "oct", "target": "srf" },
        "5": { "type": "target-selector", "source": "oct", "target": "ped" },
        "6": { "type": "editor", "source": "oct", "tools": ["brush", "polygon", "undo", "redo"], "tool_options": ["paint_erase", "brush_size"] }
      }
    }
  }
}
```

The three targets share one segmentation (same `feature_id` and `data_representation`), created on the first stroke on any of them. Activating the SRF tile makes the editor paint class 2. Undo and redo act on that shared segmentation at the current B-scan. Target labels default to the subfeature names, so the tiles read "IRF", "SRF" and "PED". If fluid types should be able to overlap, set `data_representation` to `MultiLabel` in all three targets. Nothing else changes.

## Testing

- **Unit (client, Vitest)**:
  - the config parser: valid fixtures, and each error rule with its JSON path;
  - grid area computation, including non-rectangle rejection;
  - source resolution: order, multi-value match, required versus optional, one image per source, projection derivation;
  - target lookup and creation choice;
  - toggle rules.
- **Component (client)**: the registry renders the right component per type; the editor shows only the configured tools; a target selector's toggles drive `ProtocolState`; error states render.
- **Fixtures**: the fluid configuration is a valid fixture on both sides.
- **Server (pytest)**: `ProtocolsConfig` accepts the same fixtures and rejects the same invalid ones; the importer rejects an invalid protocol and an unknown `feature_id`.
- **Manual**: the fluid configuration, on a subtask with one OCT and one SLO, and on one without an SLO. Draw on each target, undo and redo, toggle projections, jump by clicking the SLO or projection, and move between sets.
- CI gates: the client and server gates in the PR CI rule, with diff coverage at 80% or more.

## Open points

None blocking. The following are deferred:

- protocols with more than one volume;
- reference segmentations;
- persisted toggles;
- more viewport types (for example a form panel).

---

## Requirements

Each requirement is testable. "Generic" requirements hold for any protocol. "Fluid" requirements are met by the worked configuration above, without code specific to it.

### Generic

- **R1** A task definition may declare zero or more protocols under `TaskConfig.protocols`, keyed by id.
- **R2** For each protocol, the subtask row shows a link labelled with the protocol's `label`, next to the existing set link. The link opens `/tasks/{taskId}/protocol/{key}/{n}` in a new tab.
- **R3** The protocol route loads the task and the subtask with its images, as the set route does. An unknown key shows an error that lists the task's protocol keys.
- **R4** The client parses a protocol with `parseProtocolConfig`. An invalid protocol shows its errors, each with a JSON path, instead of the view.
- **R5** The grid renders as specified: equal numbers merge into one rectangular cell, and optional `row_sizes` / `col_sizes` set relative sizes. Non-rectangular areas, missing viewport entries and unused entries are errors.
- **R6** Sources resolve by match rules over `modality`, `dicom_modality`, `etdrs_field`, `laterality`, `anatomic_region` and `dimension`:
  - images are tried in subtask order, and the first match wins;
  - each image fills at most one source;
  - list values match any entry.
- **R7** A missing required source shows an error that names the source. A missing optional source leaves its viewports empty with a "No matching image" note.
- **R8** A `projection_of` source shows the en-face projection of the named 3D source.
- **R9** Each viewport renders the component registered for its `type`. An unknown type is a parse error.
- **R10** The `image` viewport shows its source read-only, with only the configured overlays (`target_projection`, `slice_line`) and click action (`none`, `jump_to_slice`).
- **R11** The `target-selector` viewport shows only its target's mask at the shared slice, in the target's colour, with only the configured toggles (`active`, `projection`).
- **R12** The `editor` viewport shows its source at the shared slice. It shows only the configured tools and tool options, in the configured order. The first modal tool is armed on open.
- **R13** The editor draws on the active target only. With no active target, drawing is blocked and the editor says so.
- **R14** Exactly one target is active at a time. On open, it is the target of the first `target-selector` with an `active` toggle.
- **R15** Projection toggles are independent, start at each target's `projection` value (default `true`), and decide which targets `target_projection` overlays paint.
- **R16** All `target-selector` and `editor` viewports of one protocol must share one 3D source (parse error otherwise). They share one slice index, which starts at the middle slice. The slice changes by the editor wheel and keys, by `jump_to_slice`, and by set navigation.
- **R17** A target uses the existing segmentation that matches its image, its feature, the current user as creator, and this subtask. Segmentations of other subtasks, or with no subtask, are ignored. If several match, the most recently modified wins. A match with a different data representation from the target's shows an error for that target.
- **R18** A target without a segmentation creates one on its first stroke, with the current user as creator and `subtask_id` set. Targets that share a feature and data representation share one segmentation and create it once.
- **R19** Drawing on a MultiClass or MultiLabel target changes only its subfeature index.
- **R20** Undo and redo (buttons, when configured, and the existing shortcuts) act on the active target at the current slice.
- **R21** `header` renders only the listed items. `set_nav` moves to the previous or next set within the same protocol. `status` changes the subtask status. An empty or missing header renders no header.
- **R22** A target's `color` overrides the palette colour in every viewport.
- **R23** `ProtocolsConfig` in `orm/eyened_orm` validates the same structure as the client parser. The task importer rejects a task definition with an invalid protocol, an unknown `feature_id`, or an invalid `subfeature`.
- **R24** The `set` route and the general workspace behave as before.

### Fluid (worked example)

- **R25** With the fluid configuration, a subtask with one OCT and one SLO shows a top row of SLO, OCT projection, and IRF, SRF and PED B-scan tiles, with the editor below.
- **R26** Without an SLO, the SLO cell shows "No matching image" and every other cell works.
- **R27** Each B-scan tile shows its subfeature at the editor's B-scan, with an active toggle and a projection toggle.
- **R28** The editor shows brush, polygon, paint/erase, brush size, undo and redo. It shows no other tool.
- **R29** Clicking the SLO or the projection moves all B-scan views to the nearest B-scan, and the B-scan line follows.
- **R30** Projected masks of targets with their projection toggle on appear on the projection. They also appear on the SLO when the volume is registered to it.
- **R31** The three fluid targets share one MultiClass segmentation, created once on the first stroke. Drawing with a target active writes only that target's class.
