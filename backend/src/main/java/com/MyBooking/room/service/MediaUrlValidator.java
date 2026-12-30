package com.MyBooking.room.service;

import com.MyBooking.common.exception.BusinessRuleException;
import com.MyBooking.room.domain.RoomPhotoType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * P4-W4-T04 (OWASP XSS / SSRF Defense):
 * Fail-closed allowlist validator for {@code room.room_photo.photo_url}.
 * <p>
 * Permits ONLY:
 * <ol>
 *   <li>Normalized relative local hotel paths under {@code /images/hotel/**} (no traversal, query, or fragment).</li>
 *   <li>{@code https://} URLs whose hostname exactly matches the configured {@code app.media.allowed-hosts}
 *       allowlist (empty by default), excluding loopback, private RFC 1918, link-local, metadata, and IP literals.</li>
 * </ol>
 */
@Component
public class MediaUrlValidator {

    private static final int MAX_URL_LENGTH = 500;
    private static final int MAX_HOST_LENGTH = 253;
    private static final String LOCAL_PREFIX = "/images/hotel/";

    private static final Pattern LOCAL_SAFE_PATH = Pattern.compile("^/images/hotel/[A-Za-z0-9._/-]+$");
    private static final Pattern EXTERNAL_SAFE_PATH = Pattern.compile("^/[A-Za-z0-9._/-]+$");
    private static final Pattern FORBIDDEN_ENCODED = Pattern.compile("(?i)(%2f|%5c|%2e|%00)");
    private static final Pattern IPV4_LITERAL = Pattern.compile("^\\d{1,3}(\\.\\d{1,3}){3}$");
    private static final Pattern VALID_PUBLIC_FQDN = Pattern.compile(
            "^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?)$"
    );
    private static final Pattern IMAGE_EXTENSION = Pattern.compile("(?i)^.*/[A-Za-z0-9][A-Za-z0-9._-]*\\.(jpg|jpeg|png|webp|avif)$");
    private static final Pattern MODEL_3D_EXTENSION = Pattern.compile("(?i)^.*/[A-Za-z0-9][A-Za-z0-9._-]*\\.(jpg|jpeg|png|webp|avif|glb)$");

    private final Set<String> allowedHosts;

    @Autowired
    public MediaUrlValidator(@Value("${app.media.allowed-hosts:}") String allowedHostsCsv) {
        this(parseAllowedHosts(allowedHostsCsv));
    }

    public MediaUrlValidator(Set<String> allowedHosts) {
        if (allowedHosts == null || allowedHosts.isEmpty()) {
            this.allowedHosts = Set.of();
        } else {
            this.allowedHosts = allowedHosts.stream()
                    .filter(h -> h != null && !h.isBlank())
                    .map(h -> h.trim().toLowerCase(Locale.ROOT))
                    .peek(h -> validateTrustedHostOrThrow(h, true))
                    .collect(Collectors.toUnmodifiableSet());
        }
    }

    public String validateAndNormalize(String rawUrl, RoomPhotoType photoType) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new BusinessRuleException("Photo URL is required");
        }
        String trimmed = rawUrl.trim();
        if (trimmed.length() > MAX_URL_LENGTH) {
            throw new BusinessRuleException("Photo URL must not exceed " + MAX_URL_LENGTH + " characters");
        }
        rejectDangerousCharacters(trimmed);

        RoomPhotoType effectiveType = photoType != null ? photoType : RoomPhotoType.STANDARD;
        if (trimmed.startsWith("/")) {
            return validateLocalPath(trimmed, effectiveType);
        }
        return validateExternalHttpsUrl(trimmed, effectiveType);
    }

    private String validateLocalPath(String path, RoomPhotoType photoType) {
        if (path.startsWith("//")) {
            throw new BusinessRuleException("Protocol-relative photo URLs are not allowed");
        }
        if (path.indexOf('?') >= 0 || path.indexOf('#') >= 0) {
            throw new BusinessRuleException("Local photo paths must not include query strings or fragments");
        }
        if (!path.startsWith(LOCAL_PREFIX) || path.length() <= LOCAL_PREFIX.length()) {
            throw new BusinessRuleException("Local photo paths must reside under /images/hotel/");
        }
        if (path.contains("//") || !LOCAL_SAFE_PATH.matcher(path).matches()) {
            throw new BusinessRuleException("Local photo path contains disallowed characters");
        }
        rejectDotSegments(path);
        validateExtension(path, photoType);
        return path;
    }

    private String validateExternalHttpsUrl(String url, RoomPhotoType photoType) {
        final URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException ex) {
            throw new BusinessRuleException("Photo URL is malformed");
        }

        String scheme = uri.getScheme();
        if (scheme == null || !scheme.equalsIgnoreCase("https")) {
            throw new BusinessRuleException("Only local /images/hotel/ paths or https:// URLs are allowed");
        }
        if (uri.getRawUserInfo() != null) {
            throw new BusinessRuleException("Photo URL must not contain userinfo credentials");
        }
        if (uri.getRawQuery() != null) {
            throw new BusinessRuleException("External photo URLs must not include query strings");
        }
        if (uri.getRawFragment() != null) {
            throw new BusinessRuleException("Photo URL must not contain fragments");
        }
        int port = uri.getPort();
        if (port != -1 && port != 443) {
            throw new BusinessRuleException("External photo URLs must use the standard HTTPS port");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new BusinessRuleException("External photo URL must specify a valid hostname");
        }
        String rawAuthority = uri.getRawAuthority();
        if (rawAuthority == null
                || (!rawAuthority.equalsIgnoreCase(host) && !rawAuthority.equalsIgnoreCase(host + ":443"))) {
            throw new BusinessRuleException("External photo URL authority is malformed");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        validateTrustedHostOrThrow(lowerHost, false);

        if (allowedHosts.isEmpty() || !allowedHosts.contains(lowerHost)) {
            throw new BusinessRuleException("External photo host is not in the trusted media allowlist");
        }

        String path = uri.getRawPath();
        if (path == null || path.isBlank() || "/".equals(path) || path.contains("//")) {
            throw new BusinessRuleException("External photo URL must specify a valid media file path");
        }
        if (!EXTERNAL_SAFE_PATH.matcher(path).matches()) {
            throw new BusinessRuleException("External photo path contains disallowed characters");
        }
        rejectDotSegments(path);
        validateExtension(path, photoType);
        return "https://" + lowerHost + path;
    }

    private void rejectDangerousCharacters(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch <= 0x1F || ch == 0x7F || Character.isWhitespace(ch) || ch == '\\') {
                throw new BusinessRuleException("Photo URL contains disallowed control, whitespace, or backslash characters");
            }
        }
        if (FORBIDDEN_ENCODED.matcher(value).find()) {
            throw new BusinessRuleException("Photo URL contains disallowed percent-encoded path characters");
        }
    }

    private void rejectDotSegments(String path) {
        for (String segment : path.split("/")) {
            if (".".equals(segment) || "..".equals(segment)) {
                throw new BusinessRuleException("Photo URL must not contain path traversal segments");
            }
        }
    }

    private void validateTrustedHostOrThrow(String lowerHost, boolean configurationError) {
        String rejection = checkHostRejection(lowerHost);
        if (rejection != null) {
            if (configurationError) {
                throw new IllegalArgumentException("Invalid app.media.allowed-hosts entry: " + rejection);
            }
            throw new BusinessRuleException(rejection);
        }
    }

    private String checkHostRejection(String lowerHost) {
        if (lowerHost == null || lowerHost.isBlank() || lowerHost.length() > MAX_HOST_LENGTH) {
            return "External photo URL must specify a valid hostname";
        }
        if (lowerHost.contains("*")) {
            return "Wildcard hostnames are not allowed in photo URLs";
        }
        if (lowerHost.endsWith(".") || lowerHost.startsWith(".")) {
            return "Trailing or leading dot hostnames are not allowed in photo URLs";
        }
        if ("localhost".equals(lowerHost)
                || lowerHost.endsWith(".localhost")
                || lowerHost.endsWith(".local")
                || lowerHost.endsWith(".internal")
                || lowerHost.endsWith(".arpa")
                || lowerHost.endsWith(".home.arpa")
                || lowerHost.endsWith(".localdomain")
                || lowerHost.endsWith(".lan")
                || lowerHost.endsWith(".corp")) {
            return "Internal hostnames are not allowed in photo URLs";
        }
        // Reject any raw IPv6 literal (URI wraps IPv6 in brackets or contains colons)
        if (lowerHost.startsWith("[") || lowerHost.endsWith("]") || lowerHost.indexOf(':') >= 0) {
            return "Raw IPv6 addresses are not allowed in photo URLs";
        }
        // Reject any raw IPv4 literal (covers loopback 127.*, RFC 1918, link-local 169.254.169.254, 0.0.0.0)
        if (IPV4_LITERAL.matcher(lowerHost).matches()) {
            return "Raw IPv4 addresses are not allowed in photo URLs";
        }
        // Strict multi-label public FQDN: blocks single-label Docker hosts, decimal/hex/octal/short IPv4
        if (!VALID_PUBLIC_FQDN.matcher(lowerHost).matches()) {
            return "External photo hostname must be a valid public domain name";
        }
        return null;
    }

    private void validateExtension(String path, RoomPhotoType photoType) {
        Pattern pattern = photoType == RoomPhotoType.MODEL_3D_GLB ? MODEL_3D_EXTENSION : IMAGE_EXTENSION;
        if (!pattern.matcher(path).matches()) {
            String allowed = photoType == RoomPhotoType.MODEL_3D_GLB
                    ? ".jpg, .jpeg, .png, .webp, .avif, .glb"
                    : ".jpg, .jpeg, .png, .webp, .avif";
            throw new BusinessRuleException("Unsupported media file extension. Allowed: " + allowed);
        }
    }

    private static Set<String> parseAllowedHosts(String csv) {
        if (csv == null || csv.isBlank()) {
            return Set.of();
        }
        return Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> s.toLowerCase(Locale.ROOT))
                .collect(Collectors.toUnmodifiableSet());
    }
}
