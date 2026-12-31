package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.room.domain.RoomPhotoType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MediaUrlValidatorTest {

    private final MediaUrlValidator localOnlyValidator = new MediaUrlValidator(Set.of());
    private final MediaUrlValidator cdnValidator = new MediaUrlValidator(Set.of("cdn.overlook.test"));

    @ParameterizedTest
    @ValueSource(strings = {
            "/images/hotel/suite-deluxe.jpg",
            "/images/hotel/suite-family.JPEG",
            "/images/hotel/floor-1/bath_view.webp",
            "/images/hotel/terrace.png",
            "/images/hotel/panorama.avif"
    })
    @DisplayName("Permits normalized local /images/hotel/** image paths")
    void permitsValidLocalImagePaths(String url) {
        assertThat(localOnlyValidator.validateAndNormalize(url, RoomPhotoType.STANDARD)).isEqualTo(url);
    }

    @Test
    @DisplayName("Permits .glb extension ONLY when photoType is MODEL_3D_GLB")
    void glbAllowedOnlyForModel3dType() {
        assertThat(localOnlyValidator.validateAndNormalize("/images/hotel/models/suite-101.glb", RoomPhotoType.MODEL_3D_GLB))
                .isEqualTo("/images/hotel/models/suite-101.glb");
        assertThatThrownBy(() -> localOnlyValidator.validateAndNormalize("/images/hotel/models/suite-101.glb", RoomPhotoType.STANDARD))
                .isInstanceOf(BusinessRuleException.class);
    }

    @Test
    @DisplayName("Permits allowlisted HTTPS CDN URL and rejects unlisted external hosts")
    void enforcesHttpsCdnAllowlist() {
        assertThat(cdnValidator.validateAndNormalize("https://cdn.overlook.test/suites/101/hero.webp", RoomPhotoType.VIEW))
                .isEqualTo("https://cdn.overlook.test/suites/101/hero.webp");

        assertThatThrownBy(() -> localOnlyValidator.validateAndNormalize("https://cdn.overlook.test/suites/101/hero.webp", RoomPhotoType.VIEW))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("allowlist");

        assertThatThrownBy(() -> cdnValidator.validateAndNormalize("https://evil.example.com/suites/101.jpg", RoomPhotoType.VIEW))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("allowlist")
                .hasMessageNotContaining("evil.example.com");
    }

    @Test
    @DisplayName("Canonicalizes uppercase scheme, uppercase host, and explicit :443 port")
    void canonicalizesValidExternalHttpsUrl() {
        assertThat(cdnValidator.validateAndNormalize("HTTPS://CDN.OVERLOOK.TEST:443/suites/101/hero.webp", RoomPhotoType.VIEW))
                .isEqualTo("https://cdn.overlook.test/suites/101/hero.webp");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "localhost",
            "169.254.169.254",
            "127.0.0.1",
            "*",
            "*.overlook.test",
            "spring-backend",
            "cdn.overlook.test.",
            "db.internal",
            "cdn.xn--ab-"
    })
    @DisplayName("Rejects unsafe or malformed app.media.allowed-hosts entries at construction time")
    void rejectsUnsafeAllowedHostsConfiguration(String badHost) {
        assertThatThrownBy(() -> new MediaUrlValidator(Set.of(badHost)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "",
            "   ",
            "javascript:alert(1)",
            "JAVASCRIPT:alert(1)",
            "data:image/svg+xml;base64,PHN2Zy8+",
            "file:///etc/passwd.jpg",
            "http://cdn.overlook.test/a.jpg",
            "//cdn.overlook.test/a.jpg",
            "/images/hotel/../secret.jpg",
            "/images/hotel/sub/../../api/bff/auth/me.jpg",
            "/images/hotel/%2e%2e/secret.jpg",
            "/images/hotel/x%2fy.jpg",
            "/images/hotel/x\\y.jpg",
            "/images/hotel/xss.svg",
            "/images/hotel/page.html",
            "/images/hotel/suite.jpg?foo=bar",
            "/images/hotel/suite.jpg#frag",
            "/images/other/suite.jpg",
            "/images/hotel/.jpg",
            "/images/hotel/sub/.png",
            "/images/hotel/.hidden.jpg",
            "https://169.254.169.254/latest/meta-data/a.jpg",
            "https://127.0.0.1/admin.jpg",
            "https://10.0.0.1/internal.jpg",
            "https://192.168.1.10/router.jpg",
            "https://2130706433/a.jpg",
            "https://0x7f000001/a.jpg",
            "https://0177.0.0.1/a.jpg",
            "https://127.1/a.jpg",
            "https://localhost/local.jpg",
            "https://localhost./a.jpg",
            "https://metadata.google.internal./a.jpg",
            "https://spring-backend/a.jpg",
            "https://[::1]/local.jpg",
            "https://user:pass@cdn.overlook.test/a.jpg",
            "https://@cdn.overlook.test/a.jpg",
            "https://cdn.overlook.test:/a.jpg",
            "https://cdn.overlook.test:8443/a.jpg",
            "https://cdn.overlook.test/a.jpg?redirect=https://evil.com",
            "https://cdn.overlook.test/..;/secret.jpg",
            "https://cdn.overlook.test/%252e%252e/%252fsecret.jpg",
            "https://cdn.overlook.test/suite'x.jpg",
            "https://cdn.overlook.test/\uFF0E\uFF0E/a.jpg",
            "https://cdn.overlook.test/a.svg",
            "https://cdn.overlook.test/../secret.jpg",
            "https://cdn.overlook.test/.jpg",
            "https://cdn.overlook.test/.secret.webp",
            "https://cdn.xn--ab-/a.jpg"
    })
    @DisplayName("Rejects XSS, traversal, query smuggling, double-encoding, alternate IPs, and SSRF URLs")
    void rejectsDangerousUrls(String badUrl) {
        assertThatThrownBy(() -> cdnValidator.validateAndNormalize(badUrl, RoomPhotoType.STANDARD))
                .isInstanceOf(BusinessRuleException.class);
    }
}
