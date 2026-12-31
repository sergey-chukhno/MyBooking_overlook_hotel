import { describe, expect, it } from "vitest"
import {
  CURATED_HOTEL_GALLERY_ASSETS,
  getRenderableGalleryPhotos,
  getSuiteImage,
  isLocalHotelMediaPath,
  isSafeRoomMediaUrl,
  resolveCuratedHotelPreviewAsset,
  resolvePrimaryRoomImage,
} from "@/lib/hotel-media"

describe("hotel-media Safe-URL & gallery resolution (P4-W4-T04)", () => {
  it("accepts all curated local alpine hotel assets", () => {
    expect(CURATED_HOTEL_GALLERY_ASSETS).toHaveLength(7)
    for (const asset of CURATED_HOTEL_GALLERY_ASSETS) {
      expect(isSafeRoomMediaUrl(asset.url, asset.defaultType)).toBe(true)
    }
  })

  it("allows .glb strictly for MODEL_3D_GLB photoType", () => {
    expect(isSafeRoomMediaUrl("/images/hotel/models/suite-101.glb", "MODEL_3D_GLB")).toBe(true)
    expect(isSafeRoomMediaUrl("/images/hotel/models/suite-101.glb", "STANDARD")).toBe(false)
    expect(isSafeRoomMediaUrl("https://cdn.overlook.test/models/suite-101.glb", "MODEL_3D_GLB")).toBe(true)
    expect(isSafeRoomMediaUrl("https://cdn.overlook.test/models/suite-101.glb", "VIEW")).toBe(false)
  })

  it("accepts canonical https:// public FQDN image URLs", () => {
    expect(isSafeRoomMediaUrl("https://cdn.overlook.test/suites/101/hero.webp", "VIEW")).toBe(true)
    expect(isSafeRoomMediaUrl("HTTPS://CDN.OVERLOOK.TEST:443/suites/101/bath.avif", "BATHROOM")).toBe(true)
  })

  it.each([
    "",
    "   ",
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zy8+",
    "http://cdn.overlook.test/a.jpg",
    "//cdn.overlook.test/a.jpg",
    "/images/hotel/../secret.jpg",
    "/images/hotel/%2e%2e/secret.jpg",
    "/images/hotel/x%2fy.jpg",
    "/images/hotel/x\\y.jpg",
    "/images/hotel/xss.svg",
    "/images/hotel/page.html",
    "/images/hotel/suite.jpg?foo=bar",
    "/images/hotel/suite.jpg#frag",
    "/images/other/suite.jpg",
    "/images/hotel/.jpg",
    "/images/hotel/.hidden.jpg",
    "https://169.254.169.254/latest/meta-data/a.jpg",
    "https://127.0.0.1/admin.jpg",
    "https://10.0.0.1/internal.jpg",
    "https://2130706433/a.jpg",
    "https://0x7f000001/a.jpg",
    "https://0177.0.0.1/a.jpg",
    "https://127.1/a.jpg",
    "https://localhost/local.jpg",
    "https://localhost./a.jpg",
    "https://metadata.google.internal./a.jpg",
    "https://spring-backend/a.jpg",
    "https://cdn.xn--ab-/a.jpg",
    "https://[::1]/local.jpg",
    "https://user:pass@cdn.overlook.test/a.jpg",
    "https://@cdn.overlook.test/a.jpg",
    "https://cdn.overlook.test:/a.jpg",
    "https://cdn.overlook.test:8443/a.jpg",
    "https://cdn.overlook.test/a.jpg?redirect=https://evil.com",
    "https://cdn.overlook.test/..;/secret.jpg",
    "https://cdn.overlook.test/%252e%252e/%252fsecret.jpg",
    "https://cdn.overlook.test/suite'x.jpg",
    "https://cdn.overlook.test/.jpg",
    "https://cdn.overlook.test/a.svg",
  ])("rejects unsafe URL: %s", (badUrl) => {
    expect(isSafeRoomMediaUrl(badUrl, "STANDARD")).toBe(false)
  })

  it("filters inactive, unsafe, and MODEL_3D_GLB entries and sorts by displayOrder", () => {
    const ordered = getRenderableGalleryPhotos([
      { photoUrl: "/images/hotel/event-spa.jpg", displayOrder: 3, isActive: true, photoType: "AMENITY" },
      { photoUrl: "javascript:alert(1)", displayOrder: 1, isActive: true, photoType: "STANDARD" },
      { photoUrl: "/images/hotel/models/101.glb", displayOrder: 1, isActive: true, photoType: "MODEL_3D_GLB" },
      { photoUrl: "/images/hotel/suite-family.jpg", displayOrder: 2, isActive: false, photoType: "STANDARD" },
      { photoUrl: "/images/hotel/hero-overlook.jpg", displayOrder: 2, isActive: true, photoType: "VIEW" },
    ])
    expect(ordered.map((p) => p.photoUrl)).toEqual([
      "/images/hotel/hero-overlook.jpg",
      "/images/hotel/event-spa.jpg",
    ])
  })

  it("resolves primary photo first, then first ordered active photo, then roomType fallback", () => {
    expect(
      resolvePrimaryRoomImage({
        roomType: "DELUXE",
        photos: [
          { photoUrl: "/images/hotel/hero-overlook.jpg", displayOrder: 1, isPrimary: false, isActive: true },
          { photoUrl: "/images/hotel/event-spa.jpg", displayOrder: 2, isPrimary: true, isActive: true },
        ],
      }),
    ).toBe("/images/hotel/event-spa.jpg")

    expect(
      resolvePrimaryRoomImage({
        roomType: "DELUXE",
        photos: [
          { photoUrl: "/images/hotel/hero-overlook.jpg", displayOrder: 2, isPrimary: false, isActive: true },
          { photoUrl: "/images/hotel/event-spa.jpg", displayOrder: 1, isPrimary: true, isActive: false },
        ],
      }),
    ).toBe("/images/hotel/hero-overlook.jpg")

    expect(resolvePrimaryRoomImage({ roomType: "FAMILY", photos: [] })).toBe(getSuiteImage("FAMILY"))
  })

  it("identifies strictly local /images/hotel/** paths to avoid pre-submit external preview requests", () => {
    expect(isLocalHotelMediaPath("/images/hotel/suite-deluxe.jpg", "STANDARD")).toBe(true)
    expect(isLocalHotelMediaPath("/images/hotel/models/suite-101.glb", "MODEL_3D_GLB")).toBe(true)
    expect(isLocalHotelMediaPath("/images/hotel/models/suite-101.glb", "STANDARD")).toBe(false)
    expect(isLocalHotelMediaPath("https://cdn.overlook.test/suites/101/hero.webp", "STANDARD")).toBe(false)
    expect(isLocalHotelMediaPath("/images/hotel/../secret.jpg", "STANDARD")).toBe(false)
    expect(isLocalHotelMediaPath("javascript:alert(1)", "STANDARD")).toBe(false)
  })

  it("resolves live preview assets strictly from the frozen curated local catalog", () => {
    for (const asset of CURATED_HOTEL_GALLERY_ASSETS) {
      expect(resolveCuratedHotelPreviewAsset(asset.url)).toBe(asset)
      expect(resolveCuratedHotelPreviewAsset(`  ${asset.url}  `)).toBe(asset)
    }

    expect(resolveCuratedHotelPreviewAsset("/images/hotel/custom-suite.jpg")).toBeNull()
    expect(resolveCuratedHotelPreviewAsset("https://cdn.overlook.test/a.jpg")).toBeNull()
    expect(resolveCuratedHotelPreviewAsset("javascript:alert(1)")).toBeNull()
    expect(resolveCuratedHotelPreviewAsset("")).toBeNull()
    expect(resolveCuratedHotelPreviewAsset("   ")).toBeNull()
    expect(resolveCuratedHotelPreviewAsset(null)).toBeNull()
  })
})
