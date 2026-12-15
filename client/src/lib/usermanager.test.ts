import { afterEach, describe, expect, it, vi } from "vitest";
import { json, stubFetch, stubLocation } from "../../vitest-fetch";
import { authClient } from "../auth";
import { UserManager } from "./usermanager.svelte";

const { goto } = vi.hoisted(() => ({ goto: vi.fn() }));
vi.mock("$app/navigation", () => ({ goto }));
vi.mock("$app/paths", () => ({ resolve: (route: string) => route }));

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    goto.mockReset();
    history.replaceState(null, "", "/");
});

describe("UserManager.login", () => {
    it.each([
        { next: "http://eyened-gpu:1700/", expected: "/" },
        { next: `${location.origin}/tasks?page=2`, expected: "/tasks?page=2" },
    ])("redirects next=$next to $expected", async ({ next, expected }) => {
        vi.spyOn(authClient, "login").mockResolvedValue({
            id: 1,
            username: "ada",
            role: null,
            is_admin: false,
            starred_tags: [],
        });
        history.replaceState(
            null,
            "",
            `/users/login?next=${encodeURIComponent(next)}`,
        );

        await new UserManager().login("ada", "secret", false);

        expect(goto).toHaveBeenCalledWith(expected);
    });
});

describe("UserManager.init", () => {
    it.each([
        { search: "?next=%2Ftasks", expected: "/tasks" },
        { search: "", expected: "/" },
    ])(
        "sends a logged-in user on /users/login$search to $expected",
        async ({ search, expected }) => {
            vi.spyOn(authClient, "me").mockResolvedValue({
                id: 1,
                username: "ada",
                role: null,
                is_admin: false,
                starred_tags: [],
            });
            history.replaceState(null, "", `/users/login${search}`);

            await new UserManager().init("/users/login");

            expect(goto).toHaveBeenCalledWith(expected);
        },
    );

    it.each([
        { page: "/users/login", sentTo: [] },
        {
            page: "/tasks?page=2",
            sentTo: [
                ["/users/login?next=http%3A%2F%2Flocalhost%2Ftasks%3Fpage%3D2"],
            ],
        },
    ])(
        "sends a logged-out visitor on $page to $sentTo",
        async ({ page, sentTo }) => {
            const visits = stubLocation(page);
            stubFetch({
                "GET /api/auth/me": () => json({ detail: "refused" }, 401),
            });

            await new UserManager().init(location.pathname);

            expect(goto.mock.calls).toEqual(sentTo);
            expect(visits).toEqual([]);
        },
    );
});

describe("UserManager.signup", () => {
    it("logs the new account in, then navigates", async () => {
        const user = {
            id: 1,
            username: "ada",
            role: null,
            is_admin: false,
            starred_tags: [],
        };
        const register = vi
            .spyOn(authClient, "register")
            .mockResolvedValue(user);
        const login = vi.spyOn(authClient, "login").mockResolvedValue(user);
        history.replaceState(null, "", "/users/signup");

        await new UserManager().signup("ada", "a-long-test-password");

        expect(register).toHaveBeenCalledWith("ada", "a-long-test-password");
        expect(login).toHaveBeenCalledWith(
            "ada",
            "a-long-test-password",
            false,
        );
        expect(goto).toHaveBeenCalledWith("/");
    });
});
