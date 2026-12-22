<!--
@component
The tool options bar: the armed tool's icon, then two rows. Row 1 holds every control: the tool's name (from 42rem), its target (the viewport number, then what it writes into), its options, More, then Undo and Redo for the selected viewport's image (in the registration view, for the view) and Keys, which lists the keys without a button. Row 2 is one line of text that wraps, with room for two lines below 42rem: why the tool can't act, what it waits for, or a tip. When row 1 is short, the target cuts with … to 120 px, then options move into More one at a time, last first, then the row wraps. Controls of one kind sit together: pick, switch, settings, step, act, open more; a thin line sits between kinds. What acts or opens more is an icon. With Segment Class cuts to 96 px after the target, then only Dilate / Erode, Pressure, Hardness and Size fold. The viewport number, Scale, the ETDRS grid's two steps, Undo, Redo and Keys always show. Row 1 is a toolbar with one Tab stop. A form's armed point field takes the bar instead of the armed tool: its question and form cut, and its stepper and Delete never fold. R's and Blend's lists sit in the target's place.
-->
<script lang="ts">
    import { getContext, tick, untrack } from "svelte";
    import { MediaQuery } from "svelte/reactivity";
    import { pointArming } from "$lib/forms/pointArming.svelte";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import OverflowMenuHorizontal from "carbon-icons-svelte/lib/OverflowMenuHorizontal.svelte";
    import Redo from "carbon-icons-svelte/lib/Redo.svelte";
    import Undo from "carbon-icons-svelte/lib/Undo.svelte";
    import Location from "carbon-icons-svelte/lib/Location.svelte";
    import { rovingIndex } from "../rovingIndex";
    import BarGroup, { markLineStarts } from "./BarGroup.svelte";
    import BarMessage from "./BarMessage.svelte";
    import BarPopover from "./BarPopover.svelte";
    import BlendImageList from "./BlendImageList.svelte";
    import GridSteps from "./GridSteps.svelte";
    import KeysPopover from "./KeysPopover.svelte";
    import PaintInto from "./PaintInto.svelte";
    import RegistrationList from "./RegistrationList.svelte";
    import { eyeRegistrations } from "$lib/layers/pointsets";
    import { eyeLabel } from "../imageMeta";
    import { NO_BAR_KEYS, type Workspace } from "../workspace.svelte";
    import { SIZE_STEP, sizeKey } from "../paint";
    import {
        ANY_TOOL_KEYS,
        FORM_POINT_KEYS,
        KEYBOARD_CURSOR_KEYS,
        METHODS,
        toolById,
        type SegmentMethod,
        type ToolId,
    } from "./registry";
    import ToolOption, {
        type ObjectActions,
        type OptionId,
    } from "./ToolOption.svelte";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import DeleteSelected from "$lib/layers/DeleteSelected.svelte";
    import type { Selected } from "$lib/layers/layerSelection.svelte";
    import { canStep, stepHistory } from "$lib/layers/objectHistory";
    import type { Way } from "$lib/webgl/imageHistory.svelte";
    import type { ViewportTitle } from "../imageMeta";
    import {
        canEditSelected,
        isSelectedShown,
        selectedName,
        toggleSelectedShown,
    } from "$lib/layers/selectedObject";

    let {
        onoptions = () => {},
        titleFor = () => null,
    }: {
        /** Opens the Selected pane on the Cursor's selected object. */
        onoptions?: (selected: Selected) => void;
        /** Names the registration view's eye. */
        titleFor?: (imageId: string) => ViewportTitle | null;
    } = $props();
    const uid = $props.id();
    const globalContext = getContext<GlobalContext>("globalContext");
    const workspace = getContext<Workspace>("workspace");
    // Below 42rem the tool's name leaves row 1: the tool cell shows the tool.
    const md = new MediaQuery("min-width: 42rem");
    const tool = $derived(toolById(workspace.armedTool));
    const viewport = $derived(workspace.selectedViewport);
    const layers = $derived(viewport?.layers ?? null);
    // An armed form point field takes the bar: its field and form.
    // ASSUMPTION: the form session wins over a palette tool armed at the same time.
    const formSession = $derived(pointArming.session);
    /** The viewport the options act on: the selected one, but a form's stepper and Delete go to the first that takes the click when the selected one doesn't. */
    const optionsViewport = $derived.by(() => {
        if (!formSession) return viewport;
        const position = workspace.selectedOrFirst(
            workspace.armedPlaces?.positions ?? [],
        );
        return position === undefined ? null : workspace.handleAt(position);
    });
    const ShownIcon = $derived(formSession ? Location : tool.icon);
    const shownName = $derived(formSession ? "Form points" : tool.name);
    // R edits the registration view's registration.
    const point = $derived(
        tool.id === "registration" ? (layers?.pointTarget ?? null) : null,
    );
    // R's list is for the selected viewport's image, or the view's Fixed; the grid stays mounted under the view.
    const gridLayers = $derived(
        workspace.handleAt(workspace.selected)?.layers ?? null,
    );
    const regWin = $derived(
        gridLayers?.viewerContext.viewerWindowContext ?? null,
    );
    const regHere = $derived.by(() => {
        if (tool.id !== "registration" || formSession || !regWin) return null;
        const view = workspace.registrationView;
        return view
            ? (regWin.images.get(view.fixed) ?? null)
            : gridLayers!.viewerContext.image;
    });
    /** What Blend's list offers for the selected viewport, and how many images it leaves out. */
    const blendWith = $derived(
        tool.id === "blend" && !formSession && layers
            ? layers.blend.withList(
                  layers.selection.pointsetId() ?? null,
                  globalContext.user.id,
              )
            : null,
    );
    const blendEye = $derived.by(() => {
        const eye =
            blendWith &&
            eyeLabel(layers!.viewerContext.image.instance.laterality);
        return eye ? ` of ${eye}` : "";
    });
    const cantBlend = $derived(
        blendWith?.entries.every((e) => e.registrationId === null)
            ? `No image${blendEye} in the strip is lined up with this one. Registration (R) makes one${layers!.blend.canWalk ? ". Series can still start" : ""}`
            : null,
    );
    // Segment names the selected viewport's current segmentation, unless
    // a form's point field is armed, which names itself.
    const draw = $derived(
        tool.id === "segment" && !formSession
            ? (layers?.drawTarget ?? null)
            : null,
    );
    // G makes a new grid, so it names its step in place of a target.
    const gridStep = $derived(
        tool.id === "etdrs" && !formSession
            ? (layers?.gridDraft.step ?? 1)
            : null,
    );
    // The Cursor names the selected viewport's selection and acts on it, a line only on its own B-scan, as in Overlays.
    const object = $derived.by(() => {
        if (tool.id !== "cursor" || formSession || !layers) return null;
        const s = layers.selection.value;
        if (s?.kind === "line" && s.line.index !== layers.viewerContext.index)
            return null;
        return s;
    });
    let deleter: DeleteSelected | undefined = $state();
    const objectActions = $derived.by((): ObjectActions | null => {
        const s = object;
        const at = layers;
        if (!s || !at) return null;
        return {
            shown: isSelectedShown(s, at),
            toggleShown: () => toggleSelectedShown(s, at),
            // The bar's buttons go with the object, so focus goes to the image.
            remove: () => deleter?.ask(s, at, () => at.viewerContext.focus()),
            options: () => onoptions(s),
        };
    });
    // In the registration view Undo and Redo act on the view's own history.
    const historyPlace = $derived(
        workspace.registrationView
            ? "the registration view"
            : workspace.showTarget.place,
    );
    const canUndo = $derived(layers !== null && canStep(layers, "undo"));
    const canRedo = $derived(layers !== null && canStep(layers, "redo"));
    // After a mouse click the keys go back to the image; keyboard users stay on the button.
    function step(way: Way) {
        if (!layers) return;
        stepHistory(layers, way);
        layers.viewerContext.returnFocus();
    }
    const reason = $derived(workspace.cantActReason());
    // Cross-hair, and the Cursor with nothing selected, have no options for the selected viewport, so they name none.
    const place = $derived.by(() => {
        if (
            !formSession &&
            ((tool.id === "cursor" && !object) || tool.id === "crosshair")
        )
            return null;
        const view = workspace.registrationView;
        if (view) return view.target === "fixed" ? "Fixed" : "Moving";
        return workspace.selected + 1;
    });
    /** What row 1 and row 2 say while a "Paint into" pick creates its segmentation in the selected viewport. */
    const creatingText = $derived.by(() => {
        const creating =
            draw && layers?.mainViewerContext.segmentationContext.creating;
        return creating ? `Creating ${creating}…` : null;
    });
    const cursorOn = $derived(layers?.viewerContext.keyboardCursor.on ?? false);
    // The one action the next press has to be, when there is one.
    const instruction = $derived.by(() => {
        const places = workspace.armedPlaces;
        if (places) {
            // The keyboard cursor's own text shows as the tip. With no viewport to click in, the warning says which image to open.
            if (cursorOn || places.positions.length === 0) return null;
            return `Click on ${places.where} · Esc stops placing`;
        }
        const view = workspace.registrationView;
        if (view) {
            // What an action just did, until the next one; then the open list, as row 2 describes it.
            if (workspace.notice) return workspace.notice;
            if (regHere && workspace.registrationList)
                return "Pick a registration to show it here with the same Fixed, or start a new one from this Fixed";
            if (!view.moving) {
                const eye = titleFor(view.fixed)?.eye;
                return `Pick an image${eye ? ` of ${eye}` : ""} in Images or the strip to make it Moving`;
            }
        }
        if (!layers) return null;
        if (layers.mainViewerContext.segmentationContext.regionToolActive)
            return "Drag a box, or click two corners · Esc cancels";
        if (creatingText) return creatingText;
        if (blendWith) {
            const n = blendWith.unregistered;
            const left = `${n} other ${n === 1 ? "image isn't" : "images aren't"} registered with this one`;
            return `Pick the image${blendEye} to draw into viewport ${workspace.selected + 1}${n ? ` · ${left}` : ""}`;
        }
        if (workspace.paintInto)
            return workspace.paintInto.choosing
                ? "Enter or a click picks the highlighted entry"
                : "Pick what to paint into, or type a feature to start one";
        if (tool.id === "distance" && layers.distance.drawing)
            return "Click where the line ends · Esc cancels";
        if (gridStep === 1)
            return cursorOn
                ? "1 of 2 · Arrows move, Space places the fovea"
                : "1 of 2 · Click the fovea";
        if (gridStep === 2 && layers.gridDraft.saving)
            return "Saving the grid…";
        if (gridStep === 2)
            return cursorOn
                ? "2 of 2 · Arrows move, Space places the disc edge · Esc cancels the grid"
                : "2 of 2 · Click the disc edge · Esc cancels the grid";
        // What an action just did, until the next one.
        if (workspace.notice) return workspace.notice;
        // R in the view: what finishes the half pair, or how far to 3 pairs.
        const pairs = layers.pairs;
        if (view && pairs && point?.canEdit) {
            const { half, complete, missing } = pairs;
            const count = `${complete < 3 ? `${complete} of 3` : complete} pairs`;
            const other = half?.role === "fixed" ? "Moving" : "Fixed";
            // With the keyboard cursor, Tab takes it from the half point's cell to the other one.
            if (half && cursorOn)
                return `${count} · ${
                    view.target === half.role
                        ? `Tab to ${other}, then Space places the same spot`
                        : "Arrows move, Space places the same spot"
                }`;
            if (half)
                return `Click the same spot in ${other} to finish pair ${pairs.indices.indexOf(half.index) + 1} · Esc takes the point back`;
            // A click in the other cell would start a new pair, so only the missing point is asked for.
            if (missing) {
                const number = pairs.indices.indexOf(pairs.current!) + 1;
                return cursorOn
                    ? `${count} · Arrows move, Space in ${missing} finishes pair ${number}`
                    : `${count} · click the same spot in ${missing} to finish pair ${number}`;
            }
            if (complete < 3)
                return cursorOn
                    ? `${count} · Arrows move, Space places the point in ${place}`
                    : `${count} · click a spot in Fixed, then the same spot in Moving`;
        }
        // R in the grid: a pick in its list changes the layout, so row 2 says so first (WCAG 3.2.2).
        if (regHere && !view) {
            const eye = eyeLabel(regHere.instance.laterality);
            return eyeRegistrations(regHere.instance).length > 0
                ? `Pick a registration${eye ? ` of ${eye}` : ""} to open it in the registration view, or start a new one`
                : `Start a new registration · Fixed is viewport ${workspace.selected + 1}'s image`;
        }
        return null;
    });
    // In the registration view what it waits for comes before a standing reason, such as read only or why not under the pointer. A form's points give their reason first.
    const warning = $derived(
        workspace.registrationView && instruction && !formSession
            ? workspace.urgent
            : (workspace.warning ?? cantBlend),
    );
    /** The failure row 2 has announced. When it comes back after a refusal it shows outside the live region, so it isn't read twice. */
    let announced: string | null = $state(null);
    $effect(() => {
        const failure = workspace.failure;
        if (failure === null || warning !== failure) return;
        return () => (announced = failure);
    });
    $effect(() => {
        if (workspace.failure !== announced) announced = null;
    });
    const known = $derived(warning !== null && warning === announced);
    const tip = $derived.by(() => {
        if (cursorOn) return "Arrows move · Space clicks · Esc leaves";
        // R can't place on this registration, so its tip would be wrong.
        if (point && !point.canEdit) return null;
        // A drag inside a grid the grader can change moves it, where the Cursor's tip says it pans.
        if (
            layers &&
            object?.kind === "grid" &&
            canEditSelected(object, layers, globalContext)
        )
            return "Drag the grid to move it, or its fovea or disc edge to reshape it · drag beside it to pan";
        // R in the view from 3 pairs, when row 2 no longer counts toward them.
        const pairs = layers?.pairs;
        if (workspace.registrationView && pairs && point?.canEdit)
            return `${pairs.complete} pairs · click Fixed, then the same spot in Moving, to add a pair · drag a point to move it`;
        return tool.id === "segment" ? segmentTip() : tool.tip;
    });
    /** What a drag does now, on which B-scan of an OCT, then the method's keys. */
    function segmentTip(): string {
        const { drag, tip } = METHODS.find(
            ({ id }) => id === workspace.method,
        )!;
        const viewer = layers?.viewerContext;
        const on =
            viewer?.image?.is3D && viewer.image.orientation === "axial"
                ? ` on B-scan ${Math.round(viewer.index) + 1}`
                : "";
        return `${workspace.remove ? drag.remove : drag.add}${on} · ${tip}`;
    }
    // On a read-only registration R only steps through its pairs, with ‹ › and [ ], so it lists no keys.
    const shownKeys = $derived(
        formSession
            ? FORM_POINT_KEYS
            : point?.id != null && !point.canEdit
              ? []
              : tool.keys,
    );
    // The armed tool's keys, or the keyboard cursor's while it is on, then those that work with any tool.
    const keyLists = $derived([
        ...(cursorOn
            ? [{ title: "Keyboard cursor", rows: KEYBOARD_CURSOR_KEYS }]
            : shownKeys.length > 0
              ? [
                    {
                        title: shownName,
                        rows: shownKeys,
                    },
                ]
              : []),
        { title: "With any tool", rows: ANY_TOOL_KEYS },
    ]);

    /** Segment's settings with each method, left to right: what a stroke writes comes first. */
    const METHOD_SETTINGS: Record<SegmentMethod, OptionId[]> = {
        brush: ["paintErase", "questionable", "size", "dilateErode"],
        polygon: ["paintErase", "questionable", "dilateErode"],
        enhance: ["increaseDecrease", "size", "hardness", "pressure"],
    };
    /** What Segment paints and how: the class, if the target has classes, then the method. They stay while it can't act. */
    const chooseOptions = $derived<OptionId[]>(
        draw?.representation === "MultiClass" ||
            draw?.representation === "MultiLabel"
            ? ["class", "method"]
            : ["method"],
    );
    /** Each tool's options, left to right. */
    function optionsFor(id: ToolId): OptionId[] {
        switch (id) {
            case "cursor":
                if (!object || !layers) return [];
                if (object.kind === "blend")
                    return ["hide", "remove", "options"];
                return canEditSelected(object, layers, globalContext)
                    ? ["hide", "delete", "options"]
                    : ["hide", "options"];
            case "zoom":
                return ["zoom"];
            case "segment":
                return [...chooseOptions, ...METHOD_SETTINGS[workspace.method]];
            case "distance":
                return ["scale"];
            case "circle":
                return ["circleSize", "scale", "radiusFraction"];
            case "etdrs":
                return ["radiusFraction"];
            case "registration": {
                // Delete pair goes with the stepper; a New registration has nothing to delete until it is stored.
                const step: OptionId[] = layers?.pairs?.text
                    ? ["pairStep"]
                    : [];
                if (point?.id == null) return step;
                return point.canEdit && step.length
                    ? [...step, "deletePair"]
                    : step;
            }
            default:
                return [];
        }
    }
    // A reason replaces the options, but the circle keeps its scale, the ETDRS grid its fraction and Segment its class and method, so they can be set here, and R its stepper, so a read-only registration can be walked. A form's stepper and Delete stay as well. Size shows nothing without an image, so it is left out.
    const options = $derived<OptionId[]>(
        formSession
            ? formSession.canEdit
                ? ["pointStep", "delete"]
                : ["pointStep"]
            : reason
              ? tool.id === "circle"
                  ? ["scale"]
                  : tool.id === "etdrs"
                    ? ["radiusFraction"]
                    : tool.id === "segment"
                      ? chooseOptions
                      : tool.id === "registration"
                        ? optionsFor("registration")
                        : []
              : optionsFor(tool.id).filter(
                    (id) => id !== "size" || layers?.viewerContext.image,
                ),
    );

    // Del and [ ] press the bar's Delete or Remove and ‹ › (or size), also while folded into More.
    $effect(() => {
        const at = optionsViewport?.layers;
        const points = formSession ? at?.formPointTool : at?.pointTool;
        const image = at?.viewerContext.image;
        const has = (id: OptionId) => options.includes(id);
        const remove = objectActions?.remove ?? (() => points?.deleteCurrent());
        workspace.barKeys = {
            remove: has("deletePair")
                ? () => at!.pairs!.remove()
                : has("delete") || has("remove")
                  ? remove
                  : null,
            step:
                has("pairStep") && at?.pairs
                    ? (delta) => at.pairs!.step(delta)
                    : has("pointStep") && points && at
                      ? (delta) => points.step(delta, at.viewerContext)
                      : has("circleSize")
                        ? (delta) => workspace.stepCircle(delta)
                        : has("size") && image
                          ? (delta) => {
                                const size = workspace.paint[sizeKey(image)];
                                workspace.setSize(
                                    image,
                                    delta > 0
                                        ? size * SIZE_STEP
                                        : size / SIZE_STEP,
                                );
                            }
                          : null,
        };
        return () => (workspace.barKeys = NO_BAR_KEYS);
    });

    /** The target's text that cuts with … when the row is full. */
    const targetText = $derived.by(() => {
        if (formSession)
            return [formSession.label, formSession.form]
                .filter(Boolean)
                .join(" · ");
        if (object && layers)
            return selectedName(object, layers, globalContext.user.id);
        if (creatingText) return creatingText;
        if (draw?.name) return draw.name;
        return null;
    });

    const hasTarget = $derived(
        draw !== null ||
            (regHere !== null && regWin !== null) ||
            blendWith !== null ||
            gridStep !== null ||
            targetText !== null,
    );

    /** Below 42rem row 2 has room for two lines (50 px) at all times, so the images don't move when its text changes. */
    const TWO_LINES = "max-md:min-h-12.5";

    let bar: HTMLElement | undefined = $state();
    let row: HTMLElement | undefined = $state();
    let targetEl: HTMLElement | undefined = $state();

    /** One way to make row 1 narrower: cut the target or the class, or fold an option into More. */
    type FitStep = "cutTarget" | "cutClass" | OptionId;
    /** Segment's steps, in order. An option that isn't listed never folds: what a stroke writes has to stay in sight. */
    const SEGMENT_STEPS: FitStep[] = [
        "cutTarget",
        "cutClass",
        "dilateErode",
        "pressure",
        "hardness",
        "size",
    ];
    // With every other tool the target cuts, then the options fold, last first. The scale, R's pair and Delete pair have to stay in sight, so they never fold.
    const optionIds = $derived(options.join());
    const steps = $derived.by((): FitStep[] => {
        if (formSession) return ["cutTarget"];
        if (tool.id === "segment")
            return SEGMENT_STEPS.filter(
                (step) =>
                    step === "cutTarget" ||
                    options.includes(step === "cutClass" ? "class" : step),
            );
        const foldable = options.filter(
            (id) => id !== "scale" && id !== "pairStep" && id !== "deletePair",
        );
        return ["cutTarget", ...foldable.reverse()];
    });
    /** How many steps row 1 has taken to fit. */
    let taken = $state(0);
    /** The width in px the target may cut to; null while it stays whole. */
    let targetMin: number | null = $state(null);
    /** The same for the Class field. */
    let classMin: number | null = $state(null);
    /** Whether row 1 wraps because it is still too wide. */
    let wraps = $state(false);
    let moreOpen = $state(false);
    const folded = $derived(
        options.filter((id) => steps.slice(0, taken).includes(id)),
    );
    const shown = $derived(options.filter((id) => !folded.includes(id)));

    /** Each kind's space between its controls. */
    const GAPS = {
        pick: "gap-3",
        switch: "gap-2",
        setting: "",
        step: "gap-1",
        act: "gap-1",
        more: "gap-1",
    };
    /** What kind of control each option is; the others are settings. */
    const KINDS: Partial<Record<OptionId, keyof typeof GAPS>> = {
        circleSize: "pick",
        scale: "pick",
        method: "switch",
        paintErase: "switch",
        increaseDecrease: "switch",
        hide: "act",
        delete: "act",
        remove: "act",
        deletePair: "act",
        zoom: "step",
        pointStep: "step",
        pairStep: "step",
        options: "more",
    };
    /** The row's options, those of one kind together. Each setting is a group of its own, so it can wrap by itself. Class sits with the target. */
    const groups = $derived.by(() => {
        const out: { kind: keyof typeof GAPS; ids: OptionId[] }[] = [];
        for (const id of shown) {
            if (id === "class") continue;
            const kind = KINDS[id] ?? "setting";
            const last = out.at(-1);
            if (kind !== "setting" && last?.kind === kind) last.ids.push(id);
            else out.push({ kind, ids: [id] });
        }
        return out;
    });

    /** Row 1's controls in order, without those inside its popovers and listboxes; an open Paint into list's Feature box is included. */
    function controls(): HTMLElement[] {
        if (!row) return [];
        return [
            ...row.querySelectorAll<HTMLElement>(
                ':is(button:enabled, input, [role="slider"])',
            ),
        ].filter((el) => !el.closest('[role="dialog"], [role="listbox"]'));
    }

    const stopName = (el: Element) =>
        el.closest<HTMLElement>("[data-stop]")?.dataset.stop ?? "";

    /** Names a control by its option (or More or Keys) and its place there, since folding replaces its element. A control inside a popover is named as the popover's button. */
    function keyOf(el: Element): string {
        const name = stopName(el);
        const i = controls()
            .filter((c) => stopName(c) === name)
            .indexOf(el as HTMLElement);
        return `${name}:${Math.max(i, 0)}`;
    }

    /** The control a key names now: itself, More when it has folded away, else the first in the row. */
    function controlFor(key: string): HTMLElement | undefined {
        const all = controls();
        const [name, i] = key.split(":");
        return (
            all.filter((c) => stopName(c) === name)[Number(i)] ??
            (folded.includes(name as OptionId)
                ? all.find((c) => stopName(c) === "more")
                : undefined) ??
            all[0]
        );
    }

    // Row 1 is one Tab stop. The controls set their own tabindex, so it is set here after every change in the row.
    let tabStop = "";
    function setTabStop() {
        const stop = controlFor(tabStop);
        for (const el of controls()) {
            const tabIndex = el === stop ? 0 : -1;
            if (el.tabIndex !== tabIndex) el.tabIndex = tabIndex;
        }
    }
    $effect(() => {
        if (!row) return;
        setTabStop();
        const observer = new MutationObserver(setTabStop);
        observer.observe(row, {
            childList: true,
            subtree: true,
            attributeFilter: ["tabindex", "disabled"],
        });
        return () => observer.disconnect();
    });

    function onfocusin(e: FocusEvent) {
        const el = e.target as HTMLElement;
        if (!controls().includes(el)) return;
        tabStop = keyOf(el);
        setTabStop();
    }

    // Before the control sees the key: sliders, number fields and toggle groups have their own use for ←/→, Home and End.
    function onkeydowncapture(e: KeyboardEvent) {
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
        const el = e.target as HTMLElement;
        // An open list keeps its keys; focus stays on its field meanwhile.
        if (el.matches('[aria-haspopup="listbox"][aria-expanded="true"]'))
            return;
        const all = controls();
        const i = all.indexOf(el);
        if (i < 0) return;
        const next = rovingIndex(e.key, i, all.length, {
            prev: ["ArrowLeft"],
            next: ["ArrowRight"],
        });
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        all[next].focus();
    }

    /** The control that had focus when the row began to change. */
    let held: string | null = null;
    function holdFocus() {
        const el = document.activeElement;
        if (el && row?.contains(el)) held ??= keyOf(el);
    }
    function restoreFocus() {
        if (held !== null && document.activeElement === document.body)
            controlFor(held)?.focus();
        held = null;
    }

    let fitting = 0;
    let fitAfterMore = false;
    /** Starts with the target whole and nothing folded, then takes one step at a time until the row fits; with none left, the row wraps. */
    async function fit() {
        const el = bar;
        if (!el) return;
        // A newer fit replaces this one.
        const run = ++fitting;
        holdFocus();
        // Unfolding would take the controls out of an open More, so that waits until it closes.
        fitAfterMore = moreOpen;
        if (!moreOpen) {
            taken = 0;
            targetMin = null;
            classMin = null;
            wraps = false;
            await tick();
        }
        while (run === fitting && el.scrollWidth > el.clientWidth) {
            if (taken < steps.length) {
                if (steps[taken] === "cutTarget" && targetEl)
                    targetMin = Math.min(
                        120,
                        Math.ceil(targetEl.getBoundingClientRect().width),
                    );
                const classEl = row?.querySelector('[data-option="class"]');
                // ASSUMPTION: 96 px still tells the classes apart.
                if (steps[taken] === "cutClass" && classEl)
                    classMin = Math.min(
                        96,
                        Math.ceil(classEl.getBoundingClientRect().width),
                    );
                taken += 1;
            } else if (!wraps) wraps = true;
            else break;
            await tick();
        }
        if (run !== fitting) return;
        if (row) markLineStarts(row);
        restoreFocus();
    }

    // Other options: More closes, and the focused control is noted before it goes.
    $effect.pre(() => {
        void optionIds;
        untrack(() => {
            holdFocus();
            moreOpen = false;
        });
    });

    // Fits again when the bar's width or what it shows changes.
    $effect(() => {
        void optionIds;
        void targetText;
        // The class or labels Segment's bar names.
        void (
            draw && layers?.mainViewerContext.segmentationContext.activeIndices
        );
        void layers?.scale;
        void place;
        if (!bar) return;
        untrack(() => void fit());
        const el = bar;
        let width = el.clientWidth;
        // Wrapping changes the height, so fitting on that too would never end.
        const observer = new ResizeObserver(() => {
            if (el.clientWidth === width) return;
            width = el.clientWidth;
            void fit();
        });
        observer.observe(el);
        return () => observer.disconnect();
    });
    $effect(() => {
        if (!moreOpen && fitAfterMore) untrack(() => void fit());
    });
    const onBarButton = (e: Event) =>
        e.target instanceof Element &&
        !!bar?.contains(e.target.closest("button"));
</script>

{#snippet option(id: OptionId)}
    <span
        data-option={id}
        data-stop={id}
        class={["flex items-center", !wraps && "shrink-0"]}
        ><ToolOption
            {id}
            viewport={optionsViewport}
            object={objectActions}
        /></span
    >
{/snippet}

<!-- Before anything else sees them, so a press or key that is refused itself sets the new refusal after this. A bar button's press ends it at its click, so row 2 doesn't speak the old text in between. -->
<svelte:window
    onpointerdowncapture={(e) => {
        if (!onBarButton(e)) workspace.endRefusal();
    }}
    onkeydowncapture={(e) => {
        const presses = e.key === " " || e.key === "Enter";
        if (!e.repeat && !(presses && onBarButton(e))) workspace.endRefusal();
    }}
    onclickcapture={(e) => {
        if (onBarButton(e)) workspace.endRefusal();
    }}
/>

<DeleteSelected bind:this={deleter} />
<div bind:this={bar} data-slot="tool-options" class="flex h-full min-w-0">
    <!-- The armed tool's icon under the rail, in its armed look; from 42rem the name follows as text. -->
    <span
        aria-hidden="true"
        class="flex w-12 shrink-0 justify-center border-e border-border-subtle-01"
    >
        <span class="flex w-10 items-center justify-center selected-look"
            ><ShownIcon /></span
        >
    </span>
    <div class="min-w-0 flex-1">
        <div
            bind:this={row}
            role="toolbar"
            aria-label="Tool options"
            class="flex min-h-8 items-center gap-x-4.25 gap-y-2 ps-4 pe-2 whitespace-nowrap"
            style:flex-wrap={wraps ? "wrap" : undefined}
            {onfocusin}
            {onkeydowncapture}
        >
            <span class="sr-only">Armed tool: {shownName}</span>
            {#if md.current}
                <span
                    aria-hidden="true"
                    class="shrink-0 text-heading-compact-01 text-text-primary"
                    >{shownName}</span
                >
            {/if}
            {#if place !== null}
                <!-- Where the row wraps the target stays together; elsewhere its parts shrink with the row. -->
                <span
                    class={wraps
                        ? "flex min-w-0 items-center gap-2"
                        : "contents"}
                >
                    <!-- What belongs together is 8 px apart, not the row's 17. Without the name it is the row's first, so no line stands before it. -->
                    <BarGroup
                        line={md.current}
                        class={[
                            "shrink-0 text-body-compact-01 text-text-primary",
                            hasTarget && !wraps && "-me-2.25",
                        ]}
                    >
                        {#if typeof place === "number"}
                            <span aria-hidden="true">{place}</span>
                            <span class="sr-only">Viewport {place}</span>
                        {:else}{place}{/if}
                    </BarGroup>
                    {#if draw && layers}
                        <span data-stop="target" class="contents">
                            <PaintInto
                                {layers}
                                target={draw}
                                minWidth={targetMin}
                                shrink={classMin === null ? undefined : 9999}
                                class={targetMin === null
                                    ? "shrink-0"
                                    : undefined}
                                bind:field={targetEl}
                            />
                        </span>
                    {:else if regHere && regWin}
                        <span data-stop="target" class="contents">
                            <RegistrationList
                                here={regHere}
                                win={regWin}
                                describedBy="{uid}-row2"
                            />
                        </span>
                    {:else if blendWith && layers}
                        <span data-stop="target" class="contents">
                            <BlendImageList
                                {layers}
                                entries={blendWith.entries}
                                describedBy="{uid}-row2"
                            />
                        </span>
                    {:else if gridStep !== null}
                        <GridSteps current={gridStep} />
                    {:else if targetText}
                        <span
                            bind:this={targetEl}
                            data-slot="target"
                            class={[
                                "truncate text-body-compact-01 text-text-primary",
                                targetMin === null && "shrink-0",
                            ]}
                            style:min-width={targetMin === null
                                ? undefined
                                : `${targetMin}px`}
                            title={targetText}>{targetText}</span
                        >
                    {/if}
                </span>
            {/if}
            {#if shown.includes("class")}
                <span
                    data-option="class"
                    data-stop="class"
                    class={[
                        "flex items-center",
                        wraps || classMin !== null ? "min-w-0" : "shrink-0",
                        !wraps && "-ms-2.25",
                    ]}
                    style:min-width={classMin === null
                        ? undefined
                        : `${classMin}px`}
                    ><ToolOption
                        id="class"
                        {viewport}
                        object={objectActions}
                    /></span
                >
            {/if}
            <!-- Not keyed by a group's first option: that changes when Size folds or comes back, and would close Scale's popover. -->
            {#each groups as { kind, ids }, i (kind === "setting" ? ids[0] : kind)}
                <!-- When the row wraps, an option too wide for one line can wrap as well. -->
                {@const follows =
                    kind === "setting" && groups[i - 1]?.kind === "setting"}
                <BarGroup
                    line={!follows}
                    class={[
                        GAPS[kind],
                        wraps ? "flex-wrap" : "shrink-0",
                        follows && !wraps && "-ms-1.25",
                    ]}
                >
                    {#each ids as id (id)}{@render option(id)}{/each}
                </BarGroup>
            {/each}
            {#if folded.length}
                <BarGroup data-stop="more" class="shrink-0">
                    <BarPopover
                        label="More"
                        align="end"
                        bind:open={moreOpen}
                        class="flex w-auto flex-col items-start gap-2 whitespace-nowrap"
                    >
                        {#snippet trigger(props)}
                            <IconButton {...props} size="icon-xs" label="More"
                                ><OverflowMenuHorizontal /></IconButton
                            >
                        {/snippet}
                        {#each folded as id (id)}
                            <div data-option={id} class="flex items-center">
                                <ToolOption
                                    {id}
                                    {viewport}
                                    object={objectActions}
                                />
                            </div>
                        {/each}
                    </BarPopover>
                </BarGroup>
            {/if}
            <!-- One item, so they stay together at the right when the row wraps. -->
            <div class="ms-auto flex shrink-0 items-center gap-4.25">
                <!-- aria-disabled, not disabled, so focus stays on the button when the history runs out. -->
                <div data-stop="history" class="flex">
                    <IconButton
                        size="icon-xs"
                        label="Undo in {historyPlace}"
                        shortcut="⌘Z / Ctrl+Z"
                        aria-keyshortcuts="Control+Z Meta+Z"
                        aria-disabled={!canUndo}
                        onclick={() => step("undo")}><Undo /></IconButton
                    >
                    <IconButton
                        size="icon-xs"
                        label="Redo in {historyPlace}"
                        shortcut="⇧⌘Z / Ctrl+Y"
                        aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
                        aria-disabled={!canRedo}
                        onclick={() => step("redo")}><Redo /></IconButton
                    >
                </div>
                <BarGroup data-stop="keys"
                    ><KeysPopover lists={keyLists} /></BarGroup
                >
            </div>
        </div>
        <!-- Always mounted, so screen readers announce a new warning or instruction. A tip stays outside: arming a tool doesn't read it out. -->
        <div role="status" id="{uid}-row2">
            {#if warning}
                {#if !known}<BarMessage
                        kind="warning"
                        text={warning}
                        class={TWO_LINES}
                    />{/if}
            {:else if instruction}
                <BarMessage kind="info" text={instruction} class={TWO_LINES} />
            {/if}
        </div>
        {#if warning && known}
            <BarMessage kind="warning" text={warning} class={TWO_LINES} />
        {:else if !warning && !instruction}
            <p
                class="min-h-8 px-4 py-1.75 text-body-compact-01 whitespace-normal text-text-secondary {TWO_LINES}"
            >
                {tip ?? ""}
            </p>
        {/if}
    </div>
</div>
