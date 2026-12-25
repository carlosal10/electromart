import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import Profile from "../pages/Profile";
import AdminRma from "../admin/AdminRma";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/rma",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe("Self-service Returns & Warranty flows", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem("token", "test-jwt");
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

  it("lets a customer submit a warranty claim from Profile Order History", async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes("/api/profile")) {
        return mockJsonResponse({ name: "David", phone: "0712345678", address: "Nairobi" });
      }
      if (url.includes("/api/orders/my-orders")) {
        return mockJsonResponse([
          {
            _id: "o1",
            orderId: "ORD-901",
            totalItems: 1,
            totalCost: 22000,
            orderStatus: "paid",
            paymentStatus: "paid",
            items: [{ productId: "p1", name: "Pioneer Stereo", price: 22000, quantity: 1 }],
          },
        ]);
      }
      if (url.includes("/api/rma/my-claims")) {
        return mockJsonResponse({ claims: [] });
      }
      if (url.includes("/api/rma") && init?.method === "POST") {
        return mockJsonResponse(
          {
            message: "Claim submitted successfully",
            claim: {
              _id: "c1",
              claimNumber: "RMA-20261220-1234",
              orderId: "ORD-901",
              productName: "Pioneer Stereo",
              claimType: "warranty",
              reason: "No audio output on rear channel",
              status: "submitted",
            },
          },
          201
        );
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter>
        <Profile />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /Request Return \/ Warranty/i }));
    fireEvent.change(screen.getByLabelText("Claim reason"), {
      target: { value: "No audio output on rear channel" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit Claim" }));

    expect(await screen.findByText(/RMA-20261220-1234 — Pioneer Stereo/)).toBeInTheDocument();
  });

  it("lets an admin review and approve claims in AdminRma", async () => {
    global.fetch = vi.fn((input, init) => {
      if (init?.method === "PATCH") {
        return mockJsonResponse({
          claim: {
            _id: "c1",
            claimNumber: "RMA-20261220-9999",
            orderId: "ORD-901",
            productName: "Vision TV",
            claimType: "doa_replacement",
            reason: "Dead pixel line",
            status: "approved",
            user: { name: "David" },
          },
        });
      }
      return mockJsonResponse({
        claims: [
          {
            _id: "c1",
            claimNumber: "RMA-20261220-9999",
            orderId: "ORD-901",
            productName: "Vision TV",
            claimType: "doa_replacement",
            reason: "Dead pixel line",
            status: "submitted",
            user: { name: "David" },
          },
        ],
      });
    });

    render(<AdminRma />);

    const select = await screen.findByLabelText("Status for RMA-20261220-9999");
    fireEvent.change(select, { target: { value: "approved" } });

    await waitFor(() => expect(select.value).toBe("approved"));
  });
});
