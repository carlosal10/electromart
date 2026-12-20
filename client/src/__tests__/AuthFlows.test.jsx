import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import ForgotPassword from "../pages/ForgotPassword";
import ResetPassword from "../pages/ResetPassword";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/auth",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe("ForgotPassword and ResetPassword flows", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) {
      global.fetch = originalFetch;
    } else {
      delete global.fetch;
    }
  });

  it("submits forgot-password email and renders confirmation message", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({
        message: "If an account exists for that email, password reset instructions have been issued.",
        resetToken: "dev-reset-token-123",
      })
    );

    render(
      <MemoryRouter initialEntries={["/forgot-password"]}>
        <ForgotPassword />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Account Email"), {
      target: { value: "customer@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Request Reset" }));

    expect(
      await screen.findByText(/password reset instructions have been issued/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Reset Password Now")).toBeInTheDocument();
  });

  it("submits reset-password form and navigates to /login", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({ message: "Password reset successful." })
    );

    render(
      <MemoryRouter initialEntries={["/reset-password?token=abc-token"]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/login" element={<div>Login Destination</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByDisplayValue("abc-token")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("New Password (min 6 chars)"), {
      target: { value: "newSecurePass1" },
    });
    fireEvent.change(screen.getByPlaceholderText("Confirm New Password"), {
      target: { value: "newSecurePass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));

    expect(await screen.findByText("Login Destination")).toBeInTheDocument();
  });
});
