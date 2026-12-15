import { fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, stubFetch, stubLocation } from "../../../vitest-fetch";
import { authClient } from "../../auth";
import ChangePasswordModal from "./ChangePasswordModal.svelte";

afterEach(() => vi.unstubAllGlobals());

describe("ChangePasswordModal", () => {
    it("does not send a new password that does not match its confirmation", async () => {
        const changePassword = vi.fn(() => Promise.resolve());
        render(ChangePasswordModal, {
            props: { open: true },
            context: new Map([
                ["globalContext", { userManager: { changePassword } }],
            ]),
        });

        await fireEvent.input(screen.getByLabelText("Current password"), {
            target: { value: "old-password-123456" },
        });
        await fireEvent.input(screen.getByLabelText("New password"), {
            target: { value: "new-password-123456" },
        });
        await fireEvent.input(screen.getByLabelText("Confirm new password"), {
            target: { value: "new-password-12345X" },
        });
        await fireEvent.click(
            screen.getByRole("button", { name: "Change password" }),
        );

        expect(changePassword).not.toHaveBeenCalled();
        expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    });

    it("shows a wrong current password in the dialog", async () => {
        const visits = stubLocation("/tasks");
        stubFetch({
            "POST /api/auth/change-password": () =>
                json({ detail: "Invalid username or password" }, 401),
        });
        render(ChangePasswordModal, {
            props: { open: true },
            context: new Map([["globalContext", { userManager: authClient }]]),
        });
        for (const [label, value] of [
            ["Current password", "wrong-password-123456"],
            ["New password", "new-password-123456"],
            ["Confirm new password", "new-password-123456"],
        ]) {
            await fireEvent.input(screen.getByLabelText(label), {
                target: { value },
            });
        }

        await fireEvent.click(
            screen.getByRole("button", { name: "Change password" }),
        );

        expect(
            await screen.findByText("Invalid username or password"),
        ).toBeInTheDocument();
        expect(visits).toEqual([]);
    });
});
