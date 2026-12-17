import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { clearDataSourceCache } from "$lib/browser/dataSources";
import { authClient, type UserResponse } from "../auth";
import { fetchFeatures, fetchFormSchemas, fetchTags } from "./data/api";
import { isPublicPath } from "./publicPaths";

export class UserManager {
    public user = $state<UserResponse>({
        id: -1,
        username: "",
        role: null,
        is_admin: false,
        starred_tags: [],
    });
    public loggedIn = $derived(this.user.id !== -1);
    public starredTagIds = $state<number[]>([]);

    /** Set the user and load the lists that every page expects to be there. */
    private async setUser(user: UserResponse) {
        if (this.user.id !== user.id) clearDataSourceCache();
        this.user = user;
        this.starredTagIds = user.starred_tags ?? [];
        try {
            await Promise.all([
                fetchTags(),
                fetchFormSchemas(),
                fetchFeatures({ with_counts: true }),
            ]);
        } catch (error) {
            // Don't throw: let pages handle errors individually.
            console.error("Failed to fetch initial data:", error);
        }
    }

    async init(pathname: string) {
        if (pathname.startsWith("/users/oidc-callback")) {
            return;
        }

        const onPublicPage = isPublicPath(pathname);
        // A public page opens even when me() fails.
        const user = onPublicPage
            ? await authClient.me().catch(() => null)
            : await authClient.me();
        if (user === null) {
            console.log("User is not logged in");
            // Only redirect if we're not already on a public page
            if (!onPublicPage) {
                console.log(
                    "redirecting to",
                    encodeURIComponent(window.location.href),
                );
                await goto(
                    resolve(
                        `/users/login?next=${encodeURIComponent(window.location.href)}`,
                    ),
                );
            }
            return;
        }

        await this.setUser(user);

        // Already logged in: skip the login form.
        if (pathname.startsWith("/users/login")) {
            await goToNext(nextFromUrl());
        }

        // await this.setCreator(user.id);
    }

    async login(username: string, password: string, rememberMe: boolean) {
        await this.setUser(
            await authClient.login(username, password, rememberMe),
        );
        // await this.setCreator(resp.id);

        await goToNext(nextFromUrl());
    }

    async OIDCLogin(code: string, state: string) {
        await this.setUser(await authClient.OIDCAuthenticate(code, state));

        const state_decoded = JSON.parse(decodeURIComponent(state));
        await goToNext(state_decoded.next.toString());
    }

    async logout() {
        await authClient.logout();
        clearDataSourceCache();
        this.user = {
            id: -1,
            username: "",
            role: null,
            is_admin: false,
            starred_tags: [],
        };
        this.starredTagIds = [];
        goto(resolve("/users/login"));
    }

    async changePassword(oldPassword: string, newPassword: string) {
        const user = await authClient.changePassword(oldPassword, newPassword);
        this.user = user;
        this.starredTagIds = user.starred_tags ?? this.starredTagIds;
    }

    // private async setCreator(id: number) {
    //     await loadBase();
    //     const { creators } = data;
    //     this._creator = creators.get(id) ?? null;
    // }

    async signup(username: string, password: string) {
        // Register sets no session; log in to get one.
        await authClient.register(username, password);
        await this.login(username, password, false);
    }
}

function nextFromUrl() {
    return new URLSearchParams(window.location.search).get("next");
}

// `next` comes from the URL, so it can name another origin (a mistyped port,
// a stale link) that goto() rejects; go to the root instead.
async function goToNext(next: string | null) {
    const url = next ? URL.parse(next, window.location.origin) : null;
    if (url?.origin === window.location.origin) {
        // eslint-disable-next-line svelte/no-navigation-without-resolve -- redirect target from the URL, not a static route literal
        await goto(url.pathname + url.search + url.hash);
    } else {
        await goto(resolve("/"));
    }
}
