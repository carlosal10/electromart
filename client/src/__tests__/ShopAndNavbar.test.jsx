import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import App from "../App";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/test",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
    json: () => Promise.resolve(data),
  });

describe("Navbar search, account dropdown, and Shop catalog", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    localStorage.clear();
    if (global.fetch?.mockReset) global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) {
      global.fetch = originalFetch;
    } else {
      delete global.fetch;
    }
  });

  it("submits header search to /shop and displays matching products", async () => {
    global.fetch = vi.fn((input) => {
      const url = String(input?.url || input || "");
      if (url.includes("/api/hero")) return mockJsonResponse([]);
      if (url.includes("/api/categories")) {
        return mockJsonResponse([
          { _id: "c1", name: "Car Audio", subcategories: [{ name: "Stereos", brands: ["Pioneer"] }] },
        ]);
      }
      if (url.includes("/api/products") && url.includes("search=Pioneer")) {
        return mockJsonResponse({
          products: [
            {
              _id: "507f1f77bcf86cd799439021",
              name: "Pioneer DMH-Z6350BT",
              brand: "Pioneer",
              price: 42000,
              inStock: true,
              ratingAverage: 4.8,
              reviewsCount: 5,
              photoUrls: ["https://example.com/pioneer.jpg"],
            },
          ],
          page: 1,
          totalPages: 1,
          total: 1,
        });
      }
      if (url.includes("/api/products")) {
        return mockJsonResponse({ products: [], page: 1, totalPages: 1, total: 0 });
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    );

    const searchInput = await screen.findByLabelText("Search products");
    fireEvent.change(searchInput, { target: { value: "Pioneer" } });
    fireEvent.submit(searchInput.closest("form"));

    expect(await screen.findByText('Search results for "Pioneer"')).toBeInTheDocument();
    expect(await screen.findByText("Pioneer DMH-Z6350BT")).toBeInTheDocument();
    expect(screen.getByText(/4\.8 \(5 reviews\)/)).toBeInTheDocument();
  });

  it("shows account dropdown with Admin Dashboard and Logout for signed-in admins", async () => {
    localStorage.setItem("token", "admin-jwt");
    global.fetch = vi.fn((input) => {
      const url = String(input?.url || input || "");
      if (url.includes("/api/auth/me")) {
        return mockJsonResponse({
          id: "u1",
          name: "Carlos Admin",
          email: "admin@electromart.co.ke",
          role: "admin",
        });
      }
      if (url.includes("/api/hero")) return mockJsonResponse([]);
      if (url.includes("/api/categories")) return mockJsonResponse([]);
      if (url.includes("/api/products")) {
        return mockJsonResponse({ products: [], page: 1, totalPages: 1, total: 0 });
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    );

    const accountButton = await screen.findByRole("button", { name: "Account menu" });
    fireEvent.click(accountButton);

    expect(await screen.findByText("Carlos Admin")).toBeInTheDocument();
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    await waitFor(() => expect(localStorage.getItem("token")).toBeNull());
  });
});
