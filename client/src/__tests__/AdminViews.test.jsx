import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import AdminOverview from "../admin/AdminOverview";
import AdminOrders from "../admin/AdminOrders";
import AdminProducts from "../admin/AdminProducts";
import AdminUsers from "../admin/AdminUsers";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/admin",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
  });

describe("Admin dashboard views", () => {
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

  it("renders store metrics and recent orders in AdminOverview", async () => {
    global.fetch = vi.fn(() =>
      mockJsonResponse({
        metrics: {
          totalRevenue: 95000,
          totalOrders: 10,
          pendingOrders: 2,
          totalProducts: 35,
          outOfStockProducts: 1,
          totalUsers: 18,
        },
        recentOrders: [
          {
            _id: "o1",
            orderId: "ORD-501",
            customerEmail: "buyer@example.com",
            totalItems: 2,
            totalCost: 24000,
            paymentStatus: "paid",
            orderStatus: "paid",
          },
        ],
      })
    );

    render(<AdminOverview />);

    expect(await screen.findByText("Store Overview")).toBeInTheDocument();
    expect(screen.getByText("ORD-501")).toBeInTheDocument();
    expect(screen.getByText("buyer@example.com")).toBeInTheDocument();
  });

  it("loads orders and updates order status in AdminOrders", async () => {
    global.fetch = vi.fn((input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        return mockJsonResponse({
          order: {
            _id: "o1",
            orderId: "ORD-601",
            customerEmail: "alice@example.com",
            customerPhone: "0712345678",
            totalCost: 12000,
            paymentMethod: "mpesa",
            paymentStatus: "paid",
            orderStatus: "fulfilled",
          },
        });
      }
      if (url.includes("/api/admin/orders")) {
        return mockJsonResponse({
          orders: [
            {
              _id: "o1",
              orderId: "ORD-601",
              customerEmail: "alice@example.com",
              customerPhone: "0712345678",
              totalCost: 12000,
              paymentMethod: "mpesa",
              paymentStatus: "paid",
              orderStatus: "paid",
            },
          ],
        });
      }
      return mockJsonResponse({});
    });

    render(<AdminOrders />);

    const statusSelect = await screen.findByLabelText("Status for ORD-601");
    fireEvent.change(statusSelect, { target: { value: "fulfilled" } });

    await waitFor(() => expect(statusSelect.value).toBe("fulfilled"));
  });

  it("loads products and toggles stock in AdminProducts", async () => {
    global.fetch = vi.fn((input, init) => {
      if (init?.method === "PUT") {
        return mockJsonResponse({
          product: {
            _id: "p1",
            name: "Sony Headphones",
            mainCategory: "Audio",
            subcategory: "Headphones",
            brand: "Sony",
            price: 8500,
            stock: 5,
            inStock: false,
          },
        });
      }
      return mockJsonResponse({
        products: [
          {
            _id: "p1",
            name: "Sony Headphones",
            mainCategory: "Audio",
            subcategory: "Headphones",
            brand: "Sony",
            price: 8500,
            stock: 5,
            inStock: true,
          },
        ],
      });
    });

    render(<AdminProducts />);

    expect(await screen.findByText("Sony Headphones")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark Out" }));

    expect(await screen.findByText("Out of Stock")).toBeInTheDocument();
  });

  it("loads users and promotes a user to admin in AdminUsers", async () => {
    global.fetch = vi.fn((input, init) => {
      if (init?.method === "PATCH") {
        return mockJsonResponse({
          user: {
            _id: "u1",
            name: "Sam Buyer",
            email: "sam@example.com",
            phone: "0700000001",
            role: "admin",
          },
        });
      }
      return mockJsonResponse({
        users: [
          {
            _id: "u1",
            name: "Sam Buyer",
            email: "sam@example.com",
            phone: "0700000001",
            role: "user",
          },
        ],
      });
    });

    render(<AdminUsers />);

    expect(await screen.findByText("Sam Buyer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Promote to Admin" }));

    expect(await screen.findByRole("button", { name: "Demote to User" })).toBeInTheDocument();
  });
});
