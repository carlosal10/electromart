import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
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

const stereoA = {
  _id: "507f1f77bcf86cd799439031",
  name: "Pioneer DMH-Z6350BT",
  brand: "Pioneer",
  sku: "PIO-6350",
  price: 42000,
  inStock: true,
  condition: "new",
  warrantyMonths: 12,
  installationFee: 2000,
  whatsInTheBox: ["Head Unit", "Wiring Harness", "Mic"],
  specs: { "Screen Size": "6.8 inch", CarPlay: "Wireless" },
  photoUrls: ["https://example.com/pio.jpg"],
};

const stereoB = {
  _id: "507f1f77bcf86cd799439032",
  name: "Sony XAV-AX3200",
  brand: "Sony",
  sku: "SNY-3200",
  price: 36000,
  inStock: true,
  condition: "new",
  warrantyMonths: 24,
  installationFee: 1500,
  whatsInTheBox: ["Head Unit", "Remote"],
  specs: { "Screen Size": "6.95 inch", CarPlay: "Wired" },
  photoUrls: ["https://example.com/sony.jpg"],
};

describe("ProductDetail electronics metadata and Side-by-Side Compare", () => {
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

  it("displays warranty, SKU, specs table, What's in the Box, and WhatsApp link on ProductDetail", async () => {
    global.fetch = vi.fn((input) => {
      const url = String(input?.url || input || "");
      if (url.includes(`/api/products/${stereoA._id}`)) return mockJsonResponse(stereoA);
      if (url.includes("/api/reviews")) return mockJsonResponse([]);
      if (url.includes("/api/products")) return mockJsonResponse({ products: [stereoB] });
      if (url.includes("/api/categories")) return mockJsonResponse([]);
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={[`/product/${stereoA._id}`]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Pioneer DMH-Z6350BT")).toBeInTheDocument();
    expect(screen.getByText("12-Month Warranty")).toBeInTheDocument();
    expect(screen.getByText("SKU: PIO-6350")).toBeInTheDocument();
    expect(screen.getByText("6.8 inch")).toBeInTheDocument();
    expect(screen.getByText("Wiring Harness")).toBeInTheDocument();

    const waLink = screen.getByRole("link", { name: /Ask Specialist on WhatsApp/i });
    expect(waLink.getAttribute("href")).toContain("wa.me/254712345678");
    expect(waLink.getAttribute("href")).toContain("PIO-6350");
  });

  it("compares two products side by side and highlights the Best Price", async () => {
    localStorage.setItem("electromart_compare", JSON.stringify([stereoA, stereoB]));
    global.fetch = vi.fn(() => mockJsonResponse([]));

    render(
      <MemoryRouter initialEntries={["/compare"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Compare Products (2/4)")).toBeInTheDocument();
    expect(screen.getByText("Pioneer DMH-Z6350BT")).toBeInTheDocument();
    expect(screen.getByText("Sony XAV-AX3200")).toBeInTheDocument();
    expect(screen.getByText("Best Price")).toBeInTheDocument();
    expect(screen.getByText("Wireless")).toBeInTheDocument();
    expect(screen.getByText("Wired")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear All" }));
    expect(await screen.findByText(/have not selected any products to compare/i)).toBeInTheDocument();
  });
});
