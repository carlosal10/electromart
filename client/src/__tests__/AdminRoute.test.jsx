import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { vi } from "vitest";

import AdminRoute from "../admin/AdminRoute";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/auth/me",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

const renderAdminRoute = () =>
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <Routes>
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <div>Admin Secret Area</div>
            </AdminRoute>
          }
        />
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/forbidden" element={<div>Forbidden Page</div>} />
      </Routes>
    </MemoryRouter>
  );

describe("AdminRoute", () => {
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

  it("calls /api/auth/me and allows admin users", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({ id: "u1", email: "admin@test.com", role: "admin" })
    );

    renderAdminRoute();

    expect(await screen.findByText("Admin Secret Area")).toBeInTheDocument();
    expect(String(global.fetch.mock.calls[0][0])).toContain("/api/auth/me");
  });

  it("redirects non-admin users to /forbidden", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({ id: "u2", email: "user@test.com", role: "user" })
    );

    renderAdminRoute();

    expect(await screen.findByText("Forbidden Page")).toBeInTheDocument();
  });

  it("redirects unauthenticated users to /login", async () => {
    global.fetch = vi.fn(() => mockJsonResponse({ error: "Unauthorized" }, 401));

    renderAdminRoute();

    expect(await screen.findByText("Login Page")).toBeInTheDocument();
  });
});
