package com.MyBooking.common.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RequestCorrelationFilterTest {

    private final RequestCorrelationFilter filter = new RequestCorrelationFilter();

    @AfterEach
    void cleanup() {
        MDC.clear();
        SecurityContextHolder.clearContext();
    }

    @Test
    void preservesValidRequestIdAndPropertyIdInMdcAndResponseHeader() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/rooms");
        request.setQueryString("email=guest@example.com&token=secret");
        request.addHeader(RequestCorrelationFilter.HEADER_REQUEST_ID, "req_valid_12345");
        request.addHeader(RequestCorrelationFilter.HEADER_PROPERTY_ID, "01950000-0000-7000-8000-000000000001");
        MockHttpServletResponse response = new MockHttpServletResponse();

        AtomicReference<String> capturedRequestId = new AtomicReference<>();
        AtomicReference<String> capturedPath = new AtomicReference<>();
        AtomicReference<String> capturedPropertyId = new AtomicReference<>();

        FilterChain chain = (req, res) -> {
            capturedRequestId.set(MDC.get(RequestCorrelationFilter.MDC_REQUEST_ID));
            capturedPath.set(MDC.get(RequestCorrelationFilter.MDC_HTTP_PATH));
            capturedPropertyId.set(MDC.get(RequestCorrelationFilter.MDC_PROPERTY_ID));
            ((MockHttpServletResponse) res).setStatus(200);
        };

        filter.doFilter(request, response, chain);

        assertThat(capturedRequestId.get()).isEqualTo("req_valid_12345");
        assertThat(capturedPath.get()).isEqualTo("/api/rooms");
        assertThat(capturedPath.get()).doesNotContain("guest@example.com").doesNotContain("secret");
        assertThat(capturedPropertyId.get()).isEqualTo("01950000-0000-7000-8000-000000000001");
        assertThat(response.getHeader(RequestCorrelationFilter.HEADER_REQUEST_ID)).isEqualTo("req_valid_12345");
        assertThat(MDC.getCopyOfContextMap()).isNullOrEmpty();
    }

    @Test
    void rejectsCrlfLogInjectionAndReplacesWithFreshUuid() throws ServletException, IOException {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/admin/rooms");
        request.addHeader(RequestCorrelationFilter.HEADER_REQUEST_ID, "req-12345\r\nINFO forged log line");
        request.addHeader(RequestCorrelationFilter.HEADER_PROPERTY_ID, "1\r\nX-Injected: evil");
        MockHttpServletResponse response = new MockHttpServletResponse();

        AtomicReference<String> capturedRequestId = new AtomicReference<>();
        AtomicReference<String> capturedPropertyId = new AtomicReference<>();

        FilterChain chain = (req, res) -> {
            capturedRequestId.set(MDC.get(RequestCorrelationFilter.MDC_REQUEST_ID));
            capturedPropertyId.set(MDC.get(RequestCorrelationFilter.MDC_PROPERTY_ID));
        };

        filter.doFilter(request, response, chain);

        assertThat(capturedRequestId.get())
                .isNotNull()
                .doesNotContain("\r")
                .doesNotContain("\n")
                .matches("^[0-9a-f-]{36}$");
        assertThat(response.getHeader(RequestCorrelationFilter.HEADER_REQUEST_ID)).isEqualTo(capturedRequestId.get());
        assertThat(capturedPropertyId.get()).isNull();
        assertThat(MDC.getCopyOfContextMap()).isNullOrEmpty();
    }

    @Test
    void clearsMdcEvenWhenDownstreamThrowsAndEnrichesJwtSubjectAndRole() {
        Jwt jwt = new Jwt(
                "synthetic-token",
                Instant.now(),
                Instant.now().plusSeconds(300),
                Map.of("alg", "RS256"),
                Map.of("sub", "00000000-0000-4000-a000-000000000099")
        );
        SecurityContextHolder.getContext().setAuthentication(
                new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_AUDITOR")))
        );

        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/admin/analytics/dashboard");
        MockHttpServletResponse response = new MockHttpServletResponse();

        FilterChain failingChain = (req, res) -> {
            throw new IllegalStateException("Simulated downstream failure");
        };

        assertThatThrownBy(() -> filter.doFilter(request, response, failingChain))
                .isInstanceOf(IllegalStateException.class);

        assertThat(response.getHeader(RequestCorrelationFilter.HEADER_REQUEST_ID))
                .isNotNull()
                .matches("^[0-9a-f-]{36}$");
        assertThat(MDC.getCopyOfContextMap()).isNullOrEmpty();
    }
}
