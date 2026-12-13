import { vi } from "vitest";
import { uploadAdminImage } from "../utils/uploads";

const mockJsonResponse = (data, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Error",
    url: "/api/uploads/signature",
    headers: {
      get: () => "application/json",
    },
    text: () => Promise.resolve(JSON.stringify(data)),
    json: () => Promise.resolve(data),
  });

describe("uploadAdminImage helper", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.setItem("token", "admin-jwt");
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

  it("rejects unsupported MIME types before calling the network", async () => {
    global.fetch = vi.fn();
    const badFile = new File(["hello"], "doc.pdf", { type: "application/pdf" });

    await expect(uploadAdminImage(badFile)).rejects.toThrow(/Unsupported image format/i);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("requests a signed signature and uploads to Cloudinary returning secure_url", async () => {
    global.fetch = vi.fn((input) => {
      const url = String(input);
      if (url.includes("/api/uploads/signature")) {
        return mockJsonResponse({
          signature: "sig-abc",
          timestamp: 1700000000,
          folder: "electromart/products",
          allowedFormats: "jpg,jpeg,png,webp,avif",
          cloudName: "demo-cloud",
          apiKey: "key-123",
          uploadUrl: "https://api.cloudinary.com/v1_1/demo-cloud/image/upload",
        });
      }
      return mockJsonResponse({
        secure_url: "https://res.cloudinary.com/demo-cloud/image/upload/v1/product.png",
      });
    });

    const file = new File(["img-bytes"], "tv.png", { type: "image/png" });
    const url = await uploadAdminImage(file, "electromart/products");

    expect(url).toBe("https://res.cloudinary.com/demo-cloud/image/upload/v1/product.png");
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(String(global.fetch.mock.calls[0][0])).toContain("/api/uploads/signature");
    expect(String(global.fetch.mock.calls[1][0])).toBe(
      "https://api.cloudinary.com/v1_1/demo-cloud/image/upload"
    );
  });
});
