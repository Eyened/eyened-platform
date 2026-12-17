import { resolve } from "$app/paths";
import type { ResolvedPathname } from "$app/types";
import { UserManager } from "$lib/usermanager.svelte";
import { authClient } from "../../auth";

import type {
    FormAnnotationGET,
    ModelSegmentationGET,
    SearchCondition,
    SegmentationGET,
    StudySearchCondition,
} from "../../types/openapi_types";

export class GlobalContext {
    public userManager: UserManager;
    public passwordEnabled: boolean = $state(false);

    public config: any = $state({
        showOtherAnnotationsHuman: true,
        showOtherAnnotationsMachine: true,
    });

    constructor() {
        this.userManager = new UserManager();
    }

    async init(pathname: string) {
        // Public endpoint: fetch it logged out too, since a login does not rerun init.
        authClient
            .options()
            .then((options) => {
                this.passwordEnabled = options.password_enabled;
            })
            .catch((error) =>
                console.error("Failed to fetch auth options:", error),
            );

        await this.userManager.init(pathname);
    }

    get user() {
        return this.userManager.user;
    }

    canEdit(
        annotation: SegmentationGET | FormAnnotationGET | ModelSegmentationGET,
    ) {
        if (annotation.annotation_type == "model_segmentation") {
            return false;
        }
        return annotation.creator.id == this.userManager.user.id;
    }

    updateConfig(config: any) {
        this.config = { ...this.config, ...config };
    }

    /**
     * Build a Browser URL for a studies query using a single StudySearchCondition.
     */
    makeStudiesBrowserURL(condition: StudySearchCondition): ResolvedPathname {
        const params = new URLSearchParams();
        params.set("page", "0");
        params.set("limit", "10");
        params.set("conditions", this._encodeSingleCondition(condition));
        params.set("order_by", "Study Date");
        params.set("order", "DESC");
        params.set("queryMode", "studies");
        params.set("displayMode", "study");
        return resolve(`/?${params.toString()}`);
    }

    /**
     * Build a Browser URL for an instances query using a single SearchCondition.
     */
    makeInstancesBrowserURL(condition: SearchCondition): ResolvedPathname {
        const params = new URLSearchParams();
        params.set("page", "0");
        params.set("limit", "100");
        params.set(
            "conditions",
            this._encodeSingleConditionExtended(condition as any),
        );
        params.set("order_by", "Study Date");
        params.set("order", "DESC");
        params.set("queryMode", "instances");
        params.set("displayMode", "instance");
        return resolve(`/?${params.toString()}`);
    }

    // Private helper, compatible with both condition types
    private _encodeSingleCondition(condition: {
        variable: string;
        operator: string;
        value: string | number | string[] | null;
    }): string {
        const serializeValue = (v: string | number | string[] | null) =>
            JSON.stringify(v);
        const encodedVariable = encodeURIComponent(condition.variable);
        const encodedOperator = encodeURIComponent(condition.operator);
        const encodedValue = encodeURIComponent(
            serializeValue(condition.value ?? null),
        );
        return `${encodedVariable}:${encodedOperator}:${encodedValue}`;
    }

    private _encodeSingleConditionExtended(condition: {
        variable: string;
        operator: string;
        value: string | number | string[] | null;
        type?: "default" | "attribute";
        model?: string;
        feature?: string;
    }): string {
        const serializeValue = (v: string | number | string[] | null) =>
            JSON.stringify(v);
        const encodedVariable = encodeURIComponent(condition.variable);
        const encodedOperator = encodeURIComponent(condition.operator);
        const encodedValue = encodeURIComponent(
            serializeValue(condition.value ?? null),
        );
        const encodedType = encodeURIComponent(condition.type ?? "default");
        const encodedModel = encodeURIComponent(
            condition.type === "attribute" ? (condition.model ?? "") : "",
        );
        const encodedFeature = encodeURIComponent(
            condition.type === "attribute" ? (condition.feature ?? "") : "",
        );
        return `${encodedVariable}:${encodedOperator}:${encodedValue}:${encodedType}:${encodedModel}:${encodedFeature}`;
    }
}
