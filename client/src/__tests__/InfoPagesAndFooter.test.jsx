import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import App from "../App";
import ReviewSection from "../components/ReviewSection";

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

describe("Info/policy routes and Verified Purchase badge", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn(() => mockJsonResponse([]));
  });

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

  it.each([
    ["/about", "About Electromart"],
    ["/shipping", "Shipping, Delivery & Returns"],
    ["/faq", "Frequently Asked Questions"],
    ["/privacy-policy", "Privacy Policy"],
    ["/terms", "Terms of Service"],
  ])("renders real page at %s", async (path, heading) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("displays Verified Purchase badge for verified reviews", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse([
        {
          _id: "r1",
          rating: 5,
          comment: "Genuine Pioneer unit!",
          verifiedPurchase: true,
          user: { name: "David" },
        },
      ])
    );

    render(<ReviewSection productId="507f1f77bcf86cd799439011" />);

    expect(await screen.findByText("Genuine Pioneer unit!")).toBeInTheDocument();
    expect(screen.getByText("Verified Purchase")).toBeInTheDocument();
  });
});
