import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import Profile from "../pages/Profile";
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
  });

describe("Customer Profile order history and Product Reviews", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem("token", "customer-jwt");
  });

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

  it("renders profile details and customer order history with M-Pesa receipt", async () => {
    global.fetch = vi.fn((input) => {
      const url = String(input);
      if (url.includes("/api/profile")) {
        return mockJsonResponse({
          name: "Grace Wanjiku",
          phone: "0712345678",
          address: "Kilimani, Nairobi",
        });
      }
      if (url.includes("/api/orders/my-orders")) {
        return mockJsonResponse([
          {
            _id: "ord1",
            orderId: "ORD-777",
            totalItems: 1,
            totalCost: 18500,
            orderStatus: "paid",
            paymentStatus: "paid",
            mpesaReceiptNumber: "MPESA777XYZ",
            items: [{ productId: "p1", name: "Vision 32 TV", price: 18500, quantity: 1 }],
          },
        ]);
      }
      if (url.includes("/api/rma/my-claims")) {
        return mockJsonResponse({ claims: [] });
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>
    );

    expect(await screen.findByDisplayValue("Grace Wanjiku")).toBeInTheDocument();
    expect(await screen.findByText("Order ORD-777")).toBeInTheDocument();
    expect(screen.getByText(/MPESA777XYZ/)).toBeInTheDocument();
    expect(screen.getByText(/Vision 32 TV/)).toBeInTheDocument();
  });

  it("loads existing reviews and lets an authenticated customer submit a review", async () => {
    global.fetch = vi.fn((input, init) => {
      if (init?.method === "POST") {
        return mockJsonResponse(
          {
            message: "Review added",
            review: { _id: "r2", rating: 5, comment: "Fast delivery!" },
          },
          201
        );
      }
      return mockJsonResponse([
        { _id: "r1", rating: 4, comment: "Works well", user: { name: "Kevin" } },
      ]);
    });

    render(<ReviewSection productId="507f1f77bcf86cd799439011" />);

    expect(await screen.findByText("Works well")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Review comment"), {
      target: { value: "Fast delivery!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Review" }));

    expect(await screen.findByText("Fast delivery!")).toBeInTheDocument();
  });
});
