import createClient from "openapi-fetch";
import type { paths } from "../../types/openapi";
import { isPublicPath } from "../publicPaths";

let redirecting = false;

/** Go to the login page, with this page as the way back. */
function redirectToLogin() {
    if (redirecting || isPublicPath(window.location.pathname)) return;
    // Several requests can fail together. The pause ends, so a user who stays
    // on the page ("Leave site?") is sent again by a later request.
    redirecting = true;
    setTimeout(() => (redirecting = false), 1000);
    const currentUrl = encodeURIComponent(window.location.href);
    window.location.href = `/users/login?next=${currentUrl}`;
}

function withCredentials(init?: RequestInit): RequestInit {
    return {
        ...init,
        credentials: "include",
    };
}

// A 401 means the login session has ended.
async function fetchWithLoginRedirect(
    input: RequestInfo | URL,
    init?: RequestInit,
): Promise<Response> {
    const response = await fetch(input, withCredentials(init));
    if (isUnauthorizedStatus(response.status)) {
        redirectToLogin();
    }
    return response;
}

export class ApiError extends Error {
    readonly status: number;
    readonly detail: unknown;

    constructor(status: number, message: string, detail?: unknown) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.detail = detail;
    }

    /** The machine-readable tag a structured FastAPI `detail` carries. */
    get code(): string | undefined {
        if (
            this.detail &&
            typeof this.detail === "object" &&
            !Array.isArray(this.detail) &&
            "code" in this.detail
        ) {
            const code = (this.detail as { code?: unknown }).code;
            return typeof code === "string" ? code : undefined;
        }
        return undefined;
    }
}

/** The 409 body when an image's project is not among those its task declares. */
export interface OutOfDeclarationDetail {
    code: "image_outside_task_declaration";
    message: string;
    image_projects: number[];
    declared_projects: number[];
}

/**
 * Narrow an ApiError to the declaration refusal.
 *
 * The `error is` return type is what lets a caller read `e.detail.message` and
 * `e.detail.image_projects` without an `as any`: `detail` is `unknown`. Only
 * `code` is checked -- it is a runtime tag from a server this client already
 * trusts, and validating the rest would be a schema validator.
 */
export function isOutOfDeclaration(
    error: ApiError,
): error is ApiError & { detail: OutOfDeclarationDetail } {
    return error.code === "image_outside_task_declaration";
}

/** Pull a human message and structured detail out of a FastAPI error body. */
export function messageFromApiErrorBody(
    error: unknown,
    fallback: string,
): { message: string; detail: unknown } {
    const detail =
        error &&
        typeof error === "object" &&
        error !== null &&
        "detail" in error
            ? (error as { detail: unknown }).detail
            : error;
    if (typeof detail === "string" && detail.trim()) {
        return { message: detail, detail };
    }
    if (
        detail &&
        typeof detail === "object" &&
        !Array.isArray(detail) &&
        "message" in detail &&
        typeof (detail as { message: unknown }).message === "string"
    ) {
        const message = (detail as { message: string }).message.trim();
        if (message) return { message, detail };
    }
    return { message: fallback, detail };
}

/** Build an ApiError from a FastAPI error response (`detail` may be a string or dict). */
export async function apiErrorFromResponse(
    response: Response,
): Promise<ApiError> {
    let body: unknown;
    try {
        body = await response.json();
    } catch {
        return new ApiError(response.status, response.statusText);
    }
    const { message, detail } = messageFromApiErrorBody(
        body,
        response.statusText || `Request failed: ${response.status}`,
    );
    return new ApiError(response.status, message, detail);
}

// 401 only: the API answers every auth failure with 401, and 403 means a
// valid session was refused the action.
export function isUnauthorizedStatus(status: number): boolean {
    return status === 401;
}

export const api = createClient<paths>({
    baseUrl: "/api",
    fetch: fetchWithLoginRedirect,
});

type QueryRecordValue = string | number | boolean | null | undefined;

type QueryRecord = Record<string, QueryRecordValue | Array<QueryRecordValue>>;

export interface FetchApiOptions extends RequestInit {
    query?: URLSearchParams | QueryRecord;
    /** Leave a 401 to the caller instead of going to the login page. */
    skipLoginRedirect?: boolean;
}

function buildQueryString(query?: URLSearchParams | QueryRecord): string {
    if (!query) {
        return "";
    }

    const params =
        query instanceof URLSearchParams ? query : new URLSearchParams();

    if (!(query instanceof URLSearchParams)) {
        for (const [key, value] of Object.entries(query)) {
            if (value == null) {
                continue;
            }

            if (Array.isArray(value)) {
                for (const item of value) {
                    if (item == null) continue;
                    params.append(key, String(item));
                }
            } else {
                params.set(key, String(value));
            }
        }
    }

    const qs = params.toString();
    return qs ? `?${qs}` : "";
}

function normalizePath(path: string): string {
    if (/^https?:\/\//i.test(path)) {
        return path;
    }

    if (path.startsWith("/api/")) {
        return path;
    }

    if (path.startsWith("/")) {
        return `/api${path}`;
    }

    return `/api/${path}`;
}

export async function fetchApi(
    path: string,
    options: FetchApiOptions = {},
): Promise<Response> {
    const { query, skipLoginRedirect, ...init } = options;
    const basePath = normalizePath(path);
    const queryString = buildQueryString(query);
    const url = `${basePath}${queryString}`;

    return skipLoginRedirect
        ? fetch(url, withCredentials(init))
        : fetchWithLoginRedirect(url, init);
}
