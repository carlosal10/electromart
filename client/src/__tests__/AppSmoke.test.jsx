import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import App from "../App";

const mockResponse = (data) =>
  Promise.resolve({
    ok: true,
    status: 200,
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
    json: () => Promise.resolve(data),
  });

const samplePopularProduct = {
  _id: "507f1f77bcf86cd799439011",
  name: "Pioneer Car Stereo",
  price: 14500,
  inStock: true,
  photoUrls: ["https://example.com/pioneer.jpg"],
};

const sampleCategoryProduct = {
  _id: "507f1f77bcf86cd799439012",
  name: "Vision 32 Inch TV",
  price: 18500,
  inStock: true,
  photoUrls: ["https://example.com/vision.jpg"],
};

describe("App storefront tests", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn((input) => {
      const url = String(input?.url || input || "");

      if (url.includes("/api/hero")) return mockResponse([]);
      if (url.includes("/api/categories")) {
        return mockResponse([{ _id: "cat1", name: "TVs", subcategories: [] }]);
      }
      if (url.includes("/api/products") && url.includes("popular=true")) {
        return mockResponse({ products: [samplePopularProduct], page: 1, totalPages: 1 });
      }
      if (url.includes("/api/products") && url.includes("category=TVs")) {
        return mockResponse({ products: [sampleCategoryProduct], page: 1, totalPages: 1 });
      }
      return mockResponse({});
    });
  });

  afterEach(() => {
    global.fetch.mockReset();
  });

  afterAll(() => {
    if (originalFetch) {
      global.fetch = originalFetch;
    } else {
      delete global.fetch;
    }
  });

  it("renders the storefront shell, popular products, and category products from paginated API responses", async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/^Electromart$/i, { selector: ".logo" })).toBeInTheDocument();
    expect(await screen.findByText("Pioneer Car Stereo")).toBeInTheDocument();

    const categoryButton = await screen.findByRole("button", { name: "TVs" });
    fireEvent.click(categoryButton);

    expect(await screen.findByText("Vision 32 Inch TV")).toBeInTheDocument();
  });
});
