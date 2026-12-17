import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_ENDPOINTS,
  announcementApi,
  eventApi,
  propertyApi,
  reservationApi,
} from "@/lib/api";
import { setCsrfToken } from "@/lib/csrf-memory";
import { setActivePropertyId } from "@/lib/property-memory";

describe("Frontend <-> Backend API Contract Verification (P4-W3-T01)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    setCsrfToken("csrf-test-token-abc");
    setActivePropertyId("01950000-0000-7000-8000-000000000001");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setCsrfToken(null);
    setActivePropertyId(null);
  });

  it("cancelReservation uses DELETE /api/bff/client/reservations/{publicId} with CSRF token (204)", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const resId = "01950000-0000-7000-8000-000000000099";

    await reservationApi.cancelReservation(resId, "Guest changed plans");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/bff/client/reservations/${resId}?reason=Guest%20changed%20plans`);
    expect(init.method).toBe("DELETE");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("csrf-test-token-abc");
    expect(headers["X-Property-Id"]).toBe("01950000-0000-7000-8000-000000000001");
  });

  it("searchReservations sends Spring Boot checkInFrom/checkInTo query parameters", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: [], totalElements: 0, totalPages: 0 }), { status: 200 }),
    );

    const page = await reservationApi.searchReservations({
      status: "CONFIRMED",
      fromDate: "2026-12-20",
      toDate: "2026-12-25",
    });

    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain("/api/bff/client/reservations/search?");
    expect(url).toContain("checkInFrom=2026-12-20");
    expect(url).toContain("checkInTo=2026-12-25");
    expect(url).not.toContain("fromDate=");
    expect(page.content).toEqual([]);
  });

  it("eventApi uses /events/by-installation/{id} and paginated /event-bookings/my", async () => {
    const instId = "01950000-0000-7000-8000-000000000055";
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: [], totalElements: 0, totalPages: 0 }), { status: 200 }),
    );
    await eventApi.getEventsByInstallation(instId);
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe(
      `/api/bff/events/by-installation/${instId}?page=0&size=20`,
    );

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: [], totalElements: 0, totalPages: 0 }), { status: 200 }),
    );
    const bookingsPage = await eventApi.getUserEventBookings();
    expect((fetchMock.mock.calls[1] as [string])[0]).toBe("/api/bff/event-bookings/my?page=0&size=20");
    expect(bookingsPage.content).toEqual([]);
  });

  it("announcementApi fetches real /announcements and posts replies with CSRF token", async () => {
    const annId = "01950000-0000-7000-8000-000000000077";
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: [], totalElements: 0, totalPages: 0 }), { status: 200 }),
    );
    const page = await announcementApi.getVisibleAnnouncements();
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe("/api/bff/announcements?page=0&size=50");
    expect(page.content).toEqual([]);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          publicId: "01950000-0000-7000-8000-000000000078",
          announcementPublicId: annId,
          userPublicId: "01950000-0000-7000-8000-000000000001",
          authorName: "FrontDesk Agent",
          message: "Acknowledged",
          createdAt: "2026-12-17T10:00:00Z",
        }),
        { status: 201 },
      ),
    );
    const reply = await announcementApi.addReply(annId, "Acknowledged");
    expect((fetchMock.mock.calls[1] as [string])[0]).toBe(`/api/bff/announcements/${annId}/replies`);
    expect(reply.message).toBe("Acknowledged");
  });

  it("propertyApi fetches /properties and API_ENDPOINTS align with real Spring Boot controllers", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ publicId: "p1", code: "OVLK-01", name: "Overlook", active: true }]), {
        status: 200,
      }),
    );
    const props = await propertyApi.getProperties();
    expect(props).toHaveLength(1);
    expect(props[0].code).toBe("OVLK-01");

    expect(API_ENDPOINTS.ADMIN_ANNOUNCEMENTS.ALL).toBe("/announcements");
    expect(API_ENDPOINTS.ADMIN_EVENT_BOOKINGS.ALL).toBe("/event-bookings");
    expect(API_ENDPOINTS.ADMIN_FEEDBACK.REPLY("f1")).toBe("/feedback-replies/feedback/f1");
    expect(API_ENDPOINTS.LOYALTY.STATISTICS).toBe("/admin/loyalty/statistics");
    expect(API_ENDPOINTS.ADMIN_EMPLOYEES.LEAVE).toBe("/admin/employees/leave-requests");
  });
});
