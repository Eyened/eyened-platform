import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, stubFetch, stubLocation } from "../../../vitest-fetch";
import { api, apiErrorFromResponse } from "./client";

describe("a request the server refuses", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("goes to the login page on a 401, with the way back, without trying again", async () => {
        const visits = stubLocation("/view?instances=5");
        const fetch = stubFetch({
            "GET /api/tags": () => json({ detail: "refused" }, 401),
        });

        await api.GET("/tags");

        expect(visits).toEqual([
            "/users/login?next=http%3A%2F%2Flocalhost%2Fview%3Finstances%3D5",
        ]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("asks to leave once for several 401s, and again later if the user stayed", async () => {
        const visits = stubLocation("/view");
        stubFetch({ "GET /api/tags": () => json({ detail: "refused" }, 401) });

        await Promise.all([api.GET("/tags"), api.GET("/tags")]);
        await api.GET("/tags");
        expect(visits).toHaveLength(1);

        vi.runAllTimers();
        await api.GET("/tags");
        expect(visits).toHaveLength(2);
    });

    it("stays on the page on a 403", async () => {
        const visits = stubLocation("/view");
        stubFetch({ "GET /api/tags": () => json({ detail: "refused" }, 403) });

        await api.GET("/tags");

        expect(visits).toEqual([]);
    });
});

describe("apiErrorFromResponse", () => {
    // The raw-fetch auth calls in src/auth.ts are the only callers: they have a
    // Response in hand rather than an openapi-fetch result.
    it("reports the server's own sentence", async () => {
        const response = new Response(
            JSON.stringify({ detail: "OIDC state does not match." }),
            { status: 400 },
        );

        const err = await apiErrorFromResponse(response);

        expect(err.status).toBe(400);
        expect(err.message).toBe("OIDC state does not match.");
        expect(err.detail).toBe("OIDC state does not match.");
    });

    it("falls back to the status when the body is not a FastAPI error", async () => {
        // A gateway between the client and the app answers in its own shape,
        // and `detail` is absent. Without the fallback the message is
        // "undefined".
        const response = new Response(
            JSON.stringify({ error: "bad gateway" }),
            {
                status: 502,
            },
        );

        const err = await apiErrorFromResponse(response);

        expect(err.status).toBe(502);
        expect(err.message).toBe("Request failed: 502");
        // The unrecognised body is still carried rather than dropped, so a
        // caller that knows the gateway's shape can read it.
        expect(err.detail).toEqual({ error: "bad gateway" });
    });
});
