import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  currentUser: null as { id: string } | null,
  signInWithPassword: vi.fn(),
}));

vi.mock("@/lib/router-compat", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.currentUser }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithPassword: mocks.signInWithPassword } },
}));

import Login from "./Login";

describe("Login session handoff", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.currentUser = null;
    mocks.signInWithPassword.mockReset();
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: "confirmed-user" } },
      error: null,
    });
  });

  it("waits for the auth provider to confirm the signed-in user before opening the dashboard", async () => {
    const { rerender } = render(<Login />);

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "staff@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "valid-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => expect(mocks.signInWithPassword).toHaveBeenCalled());
    await waitFor(() => expect(mocks.navigate).not.toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Signing in/ })).toBeDisabled();

    mocks.currentUser = { id: "confirmed-user" };
    rerender(<Login />);

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/dashboard"));
  });
});