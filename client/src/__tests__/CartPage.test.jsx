import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import CartPage from "../pages/CartPage";
import { CartContext } from "../context/CartContext";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/orders",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe("CartPage checkout flow", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem("token", "test-jwt-token");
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

  it("creates order, triggers STK Push, queries failed status, and supports 1-click Resend M-Pesa Prompt", async () => {
    const clearCart = vi.fn();
    global.fetch = vi.fn((input) => {
      const url = String(input);
      if (url.includes("/api/shipping/zones")) {
        return mockJsonResponse({
          zones: [
            { id: "pickup", label: "In-Store Pickup (Nairobi HQ)", fee: 0, freeOver: 0, eta: "Ready in 2 hours" },
            { id: "nairobi_cbd", label: "Nairobi CBD Rider", fee: 200, freeOver: 25000, eta: "Same-day" },
          ],
        });
      }
      if (url.includes("/api/coupons/validate")) {
        return mockJsonResponse({
          valid: true,
          code: "SAVE1000",
          discountType: "fixed",
          discountValue: 1000,
          discountAmount: 1000,
        });
      }
      if (url.includes("/api/orders")) {
        return mockJsonResponse(
          {
            message: "Order saved successfully",
            order: {
              orderId: "ORD-TEST-1",
              subtotal: 15000,
              shippingFee: 200,
              discountAmount: 1000,
              couponCode: "SAVE1000",
              totalCost: 14200,
              paymentStatus: "pending",
            },
          },
          201
        );
      }
      if (url.includes("/api/payments/stkpush")) {
        return mockJsonResponse({
          success: true,
          checkoutRequestId: "ws_CO_123",
          data: { ResponseCode: "0" },
        });
      }
      if (url.includes("/api/payments/query/ORD-TEST-1")) {
        return mockJsonResponse({
          orderId: "ORD-TEST-1",
          paymentStatus: "failed",
          orderStatus: "failed",
          mpesaResultDesc: "Request cancelled by user",
          canRetry: true,
        });
      }
      return mockJsonResponse({});
    });

    render(
      <MemoryRouter>
        <CartContext.Provider
          value={{
            cart: [
              {
                _id: "507f1f77bcf86cd799439011",
                name: "Pioneer Radio",
                price: 15000,
                quantity: 1,
                features: "Bluetooth",
                description: "Car audio",
              },
            ],
            updateQuantity: vi.fn(),
            removeFromCart: vi.fn(),
            clearCart,
            totalItems: 1,
            totalCost: 15000,
            orderId: "ORD-TEST-1",
          }}
        >
          <CartPage />
        </CartContext.Provider>
      </MemoryRouter>
    );

    // Apply promo code before checkout
    fireEvent.change(screen.getByLabelText("Promo code"), {
      target: { value: "SAVE1000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply Promo" }));
    expect(await screen.findByText(/Promo Discount \(SAVE1000\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Proceed to Checkout" }));
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "shopper@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Phone Number"), {
      target: { value: "0712345678" },
    });
    fireEvent.change(screen.getByPlaceholderText("Residential Address"), {
      target: { value: "Nairobi" },
    });
    fireEvent.change(screen.getByPlaceholderText("M-Pesa Phone Number"), {
      target: { value: "0712345678" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    expect(
      await screen.findByText(/Order Created — Awaiting M-Pesa Confirmation/i)
    ).toBeInTheDocument();
    expect(clearCart).toHaveBeenCalledTimes(1);

    const orderCall = global.fetch.mock.calls.find(([u]) => String(u).includes("/api/orders"));
    expect(JSON.parse(orderCall[1].body)).toMatchObject({
      shippingZone: "nairobi_cbd",
      couponCode: "SAVE1000",
    });

    // Manually query M-Pesa status -> transitions to failed state with retry button
    fireEvent.click(screen.getByRole("button", { name: "Check Payment Status" }));
    expect(await screen.findByText("Request cancelled by user")).toBeInTheDocument();

    // 1-click Resend M-Pesa Prompt
    fireEvent.click(screen.getByRole("button", { name: "Resend M-Pesa Prompt" }));
    await waitFor(() =>
      expect(
        global.fetch.mock.calls.filter(([u]) => String(u).includes("/api/payments/stkpush"))
      ).toHaveLength(2)
    );
  });
});
