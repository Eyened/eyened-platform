export const OPEN_EXTENSIONS_STORAGE_KEY = "eyened.study-extensions.open";

function canUseStorage(): boolean {
    try {
        return typeof localStorage !== "undefined";
    } catch {
        return false;
    }
}

function readStoredNames(): string[] {
    if (!canUseStorage()) return [];
    try {
        const raw = localStorage.getItem(OPEN_EXTENSIONS_STORAGE_KEY);
        if (raw === null) return [];
        const parsed: unknown = JSON.parse(raw);
        if (
            !Array.isArray(parsed) ||
            parsed.some((name) => typeof name !== "string")
        ) {
            return [];
        }
        return parsed;
    } catch {
        return [];
    }
}

export function readOpenExtensionNames(allNames: string[]): string[] {
    const allowed = new Set(allNames);
    return readStoredNames().filter((name) => allowed.has(name));
}

export function writeOpenExtensionNames(
    allNames: string[],
    open: string[],
): void {
    if (!canUseStorage()) return;
    try {
        const visible = new Set(allNames);
        const next = new Set(
            readStoredNames().filter((name) => !visible.has(name)),
        );
        for (const name of open) {
            if (visible.has(name)) next.add(name);
        }
        localStorage.setItem(
            OPEN_EXTENSIONS_STORAGE_KEY,
            JSON.stringify([...next]),
        );
    } catch {
        // fail soft: in-memory accordion still works for this page load
    }
}
