import type { PointMarkerStyle } from "$lib/config/clientDefaults";
import {
    getPointsForImage,
    setPointsForImage,
    type PointList,
    type PointSchemaAnalysis,
} from "$lib/forms/pointSchema";

/**
 * Form PointField arming — while armed, `fieldValue` is the live source of
 * truth shared by PointTool(s) and PointField. Form `value` / server are
 * updated via `persist()` (pointerup, PointField edits), and on disarm when changed.
 */
export class FormPointSession {
    readonly key: string;
    /** The form, whose images are the only ones that take its points. */
    readonly formId: number | undefined;
    readonly canEdit: boolean;
    readonly pointStyle: PointMarkerStyle;
    readonly radius: number;
    readonly color: string;
    readonly label: string | undefined;
    /** The form, e.g. "AMD lesion points #9101", for the tool bar. */
    readonly form: string;
    readonly analysis: PointSchemaAnalysis;
    private readonly setFieldValue: (next: unknown) => void;
    /** The value last written into the form. */
    private saved: unknown;

    /** Live field JSON while armed (bare list or by-image map). */
    fieldValue = $state<unknown>(undefined);

    constructor(args: {
        key: string;
        formId: number | undefined;
        canEdit: boolean;
        pointStyle: PointMarkerStyle;
        radius: number;
        color: string;
        label?: string;
        form: string;
        analysis: PointSchemaAnalysis;
        initialValue: unknown;
        setFieldValue: (next: unknown) => void;
    }) {
        this.key = args.key;
        this.formId = args.formId;
        this.canEdit = args.canEdit;
        this.pointStyle = args.pointStyle;
        this.radius = args.radius;
        this.color = args.color;
        this.label = args.label;
        this.form = args.form;
        this.analysis = args.analysis;
        this.setFieldValue = args.setFieldValue;
        this.fieldValue = args.initialValue;
        this.saved = this.fieldValue;
    }

    getPoints(publicId: string): PointList {
        return getPointsForImage(this.fieldValue, publicId, this.analysis);
    }

    setPoints(publicId: string, points: PointList) {
        this.fieldValue = setPointsForImage(
            this.fieldValue,
            publicId,
            points,
            this.analysis,
        );
    }

    /** Write live value into the form (triggers debounced server save). */
    persist() {
        this.saved = this.fieldValue;
        this.setFieldValue(this.fieldValue);
    }

    /** Saves only a change that isn't saved yet, such as a drag cut short. */
    persistChanges() {
        if (this.fieldValue !== this.saved) this.persist();
    }
}

class PointArming {
    /** The question that is placing: the only one that takes clicks and keys. */
    session: FormPointSession | null = $state(null);
    /** A one-point question whose point is placed: only drawn, and its answer is saved already. */
    placed: FormPointSession | null = $state(null);

    /** The question whose points the viewports draw. */
    get drawn(): FormPointSession | null {
        return this.session ?? this.placed;
    }

    arm(session: FormPointSession) {
        this.session?.persistChanges();
        this.session = session;
        this.placed = null;
    }

    /** Placing ends with the point saved; it stays drawn. */
    finish() {
        this.placed = this.session;
        this.session = null;
    }

    /** Ends placing, and takes a placed point off the images. */
    disarm(key?: string) {
        if (key && this.drawn?.key !== key) return;
        this.session?.persistChanges();
        this.session = null;
        this.placed = null;
    }

    isArmed(key: string) {
        return this.session?.key === key;
    }
}

export const pointArming = new PointArming();
