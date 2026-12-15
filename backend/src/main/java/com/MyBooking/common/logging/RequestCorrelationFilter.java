package com.MyBooking.common.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * P4-W2-T05: Highest-precedence servlet filter enforcing end-to-end {@code X-Request-Id}
 * correlation, CRLF log-injection defense, structured SLF4J MDC enrichment, and guaranteed
 * thread-local cleanup for SIEM-ready ECS JSON logs.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestCorrelationFilter extends OncePerRequestFilter {

    public static final String HEADER_REQUEST_ID = "X-Request-Id";
    public static final String HEADER_PROPERTY_ID = "X-Property-Id";

    public static final String MDC_REQUEST_ID = "requestId";
    public static final String MDC_HTTP_METHOD = "httpMethod";
    public static final String MDC_HTTP_PATH = "httpPath";
    public static final String MDC_PROPERTY_ID = "propertyId";
    public static final String MDC_USER_SUBJECT = "userSubject";
    public static final String MDC_ROLE = "role";

    private static final Pattern REQUEST_ID_PATTERN = Pattern.compile("^[A-Za-z0-9._-]{8,64}$");
    private static final Pattern PROPERTY_ID_PATTERN = Pattern.compile(
            "^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[1-9][0-9]{0,18})$"
    );

    private static final Logger log = LoggerFactory.getLogger(RequestCorrelationFilter.class);

    public static String sanitizeRequestId(String candidate) {
        if (candidate != null) {
            String trimmed = candidate.trim();
            if (REQUEST_ID_PATTERN.matcher(trimmed).matches()) {
                return trimmed;
            }
        }
        return UUID.randomUUID().toString();
    }

    public static String sanitizePropertyId(String candidate) {
        if (candidate != null) {
            String trimmed = candidate.trim();
            if (PROPERTY_ID_PATTERN.matcher(trimmed).matches()) {
                return trimmed;
            }
        }
        return null;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        long startNanos = System.nanoTime();
        String requestId = sanitizeRequestId(request.getHeader(HEADER_REQUEST_ID));
        String propertyId = sanitizePropertyId(request.getHeader(HEADER_PROPERTY_ID));
        String method = request.getMethod();
        // Use URI path only (never query string) so query params like ?email= or ?token= never enter logs
        String path = request.getRequestURI();

        response.setHeader(HEADER_REQUEST_ID, requestId);

        MDC.put(MDC_REQUEST_ID, requestId);
        if (method != null) {
            MDC.put(MDC_HTTP_METHOD, method);
        }
        if (path != null) {
            MDC.put(MDC_HTTP_PATH, path);
        }
        if (propertyId != null) {
            MDC.put(MDC_PROPERTY_ID, propertyId);
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            try {
                enrichAuthenticatedMdc();
                long durationMs = (System.nanoTime() - startNanos) / 1_000_000L;
                int status = response.getStatus();
                if (path != null && path.startsWith("/actuator/health")) {
                    log.debug("http_request_completed method={} path={} status={} durationMs={}",
                            method, path, status, durationMs);
                } else {
                    log.info("http_request_completed method={} path={} status={} durationMs={}",
                            method, path, status, durationMs);
                }
            } finally {
                MDC.clear();
            }
        }
    }

    private void enrichAuthenticatedMdc() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return;
        }
        Object principal = auth.getPrincipal();
        if (principal instanceof Jwt jwt) {
            String sub = jwt.getSubject();
            if (sub != null && !sub.isBlank()) {
                MDC.put(MDC_USER_SUBJECT, sub);
            }
        }
        if (auth.getAuthorities() != null) {
            for (GrantedAuthority authority : auth.getAuthorities()) {
                String value = authority.getAuthority();
                if (value != null && value.startsWith("ROLE_")) {
                    MDC.put(MDC_ROLE, value);
                    break;
                }
            }
        }
    }
}
