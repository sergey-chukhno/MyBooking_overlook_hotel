package com.MyBooking.common.security;

import com.MyBooking.auth.repository.UserRepository;
import com.MyBooking.auth.service.IdentityProvisioningService;
import com.MyBooking.employee.repository.EmployeeRepository;
import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

/**
 * IDP-T06 (ADR-0016, ADR-0003, SEC-STD-001 §2.2/§2.5/§4.2):
 * Stateless Spring Security 6 OAuth2 Resource Server enforcing asymmetric RS256-only
 * JWKS signature verification, canonical iss/aud/azp/exp/nbf/iat validation,
 * bounded JWKS HTTP timeouts (1,500ms connect / 2,000ms read), and RFC 9457
 * Problem Details JSON error responses.
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity(prePostEnabled = true)
public class SecurityConfig {

    public static final Duration MAX_CLOCK_SKEW = Duration.ofSeconds(30);
    public static final int JWKS_CONNECT_TIMEOUT_MS = 1_500;
    public static final int JWKS_READ_TIMEOUT_MS = 2_000;

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            JwtAuthenticationConverter jwtAuthenticationConverter,
            ObjectProvider<ObjectMapper> objectMapperProvider
    ) throws Exception {
        ObjectMapper objectMapper = objectMapperProvider.getIfAvailable(ObjectMapper::new);
        AuthenticationEntryPoint entryPoint = problemDetailsAuthenticationEntryPoint(objectMapper);
        AccessDeniedHandler accessDeniedHandler = problemDetailsAccessDeniedHandler(objectMapper);

        http
            .csrf(csrf -> csrf.disable())
            .cors(cors -> {})
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/health").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/properties").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/properties/{publicId:[0-9a-fA-F\\-]{36}}").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/installations", "/api/installations/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/room-attributes", "/api/room-attributes/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/virtual-suites", "/api/virtual-suites/**").permitAll()
                .requestMatchers("/api/rooms/employee/**", "/api/rooms/admin/**").authenticated()
                .requestMatchers(HttpMethod.GET, "/api/rooms", "/api/rooms/**").permitAll()
                .requestMatchers("/api/events/**").permitAll()
                .requestMatchers("/api/announcements/**").permitAll()
                .requestMatchers("/swagger-ui/**", "/v3/api-docs/**", "/swagger-ui.html").permitAll()
                .anyRequest().authenticated()
            )
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .addFilterBefore(identityAccessDeniedFilter(accessDeniedHandler), BearerTokenAuthenticationFilter.class)
            .addFilterAfter(auditorReadOnlyFilter(accessDeniedHandler), BearerTokenAuthenticationFilter.class)
            .oauth2ResourceServer(oauth2 -> oauth2
                .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                .authenticationEntryPoint(entryPoint)
                .accessDeniedHandler(accessDeniedHandler)
            )
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint(entryPoint)
                .accessDeniedHandler(accessDeniedHandler)
            );

        return http.build();
    }

    /**
     * Translates {@link AccessDeniedException} (including {@link AccountLinkConflictException},
     * {@code ACCOUNT_DISABLED}, {@code EMPLOYEE_INACTIVE}, and {@code JIT_PROVISIONING_DENIED})
     * raised during JWT-to-UserPrincipal conversion inside {@link BearerTokenAuthenticationFilter}
     * directly into our RFC 9457 {@code 403 Forbidden} Problem Details response.
     */
    private OncePerRequestFilter identityAccessDeniedFilter(AccessDeniedHandler accessDeniedHandler) {
        return new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(
                    HttpServletRequest request,
                    HttpServletResponse response,
                    FilterChain filterChain
            ) throws ServletException, IOException {
                try {
                    filterChain.doFilter(request, response);
                } catch (AccessDeniedException ex) {
                    accessDeniedHandler.handle(request, response, ex);
                }
            }
        };
    }

    /**
     * Defense-in-depth read-only boundary for {@code AUDITOR} principals: unconditionally
     * rejects {@code POST}, {@code PUT}, {@code PATCH}, and {@code DELETE} across all
     * {@code /api/**} routes with RFC 9457 {@code 403 Forbidden}, independent of per-controller
     * {@code @PreAuthorize} annotations.
     */
    private OncePerRequestFilter auditorReadOnlyFilter(AccessDeniedHandler accessDeniedHandler) {
        Set<String> mutatingMethods = Set.of("POST", "PUT", "PATCH", "DELETE");
        return new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(
                    HttpServletRequest request,
                    HttpServletResponse response,
                    FilterChain filterChain
            ) throws ServletException, IOException {
                String method = request.getMethod() != null ? request.getMethod().toUpperCase(Locale.ROOT) : "";
                String uri = request.getRequestURI() != null ? request.getRequestURI() : "";
                if (uri.startsWith("/api/") && mutatingMethods.contains(method)) {
                    Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                    if (auth != null && auth.isAuthenticated() && isAuditorAuthentication(auth)) {
                        accessDeniedHandler.handle(
                                request,
                                response,
                                new AccessDeniedException("AUDITOR role is strictly read-only")
                        );
                        return;
                    }
                }
                filterChain.doFilter(request, response);
            }
        };
    }

    private boolean isAuditorAuthentication(Authentication auth) {
        if (auth.getPrincipal() instanceof UserPrincipal principal
                && principal.getDomainRole() != null
                && principal.getDomainRole().isReadOnlyAuditor()) {
            return true;
        }
        return auth.getAuthorities() != null
                && auth.getAuthorities().stream().anyMatch(a -> "ROLE_AUDITOR".equals(a.getAuthority()));
    }

    @Bean
    public JwtAuthenticationConverter jwtAuthenticationConverter(
            UserRepository userRepository,
            EmployeeRepository employeeRepository,
            IdentityProvisioningService identityProvisioningService,
            TenantContextResolver tenantContextResolver
    ) {
        return new JwtAuthenticationConverter(
                userRepository,
                employeeRepository,
                identityProvisioningService,
                tenantContextResolver
        );
    }

    /**
     * Builds the canonical RS256-only JWKS {@link JwtDecoder} backed by bounded HTTP timeouts
     * and the full 5-layer {@link DelegatingOAuth2TokenValidator} pipeline.
     */
    @Bean
    public JwtDecoder jwtDecoder(
            @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri:}") String issuerUri,
            @Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String jwkSetUri,
            @Value("${app.security.jwt.expected-audience:mybooking-api}") String expectedAudience,
            @Value("${app.security.jwt.expected-azp:mybooking-bff}") String expectedAzp
    ) {
        if (!StringUtils.hasText(issuerUri)) {
            throw new IllegalStateException(
                    "APP_SECURITY_ISSUER_URI (spring.security.oauth2.resourceserver.jwt.issuer-uri) must be configured");
        }
        if (!StringUtils.hasText(jwkSetUri)) {
            throw new IllegalStateException(
                    "APP_SECURITY_JWK_SET_URI (spring.security.oauth2.resourceserver.jwt.jwk-set-uri) must be configured");
        }

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(JWKS_CONNECT_TIMEOUT_MS);
        requestFactory.setReadTimeout(JWKS_READ_TIMEOUT_MS);
        RestTemplate jwksRestTemplate = new RestTemplate(requestFactory);

        NimbusJwtDecoder jwtDecoder = NimbusJwtDecoder.withJwkSetUri(jwkSetUri.trim())
                .jwsAlgorithm(SignatureAlgorithm.RS256)
                .restOperations(jwksRestTemplate)
                .build();

        jwtDecoder.setJwtValidator(buildTokenValidator(issuerUri.trim(), expectedAudience, expectedAzp));
        return jwtDecoder;
    }

    /**
     * Shared production validator pipeline (also reused by {@code TestSecurityConfig} in src/test/java
     * so unit/integration tests execute the exact same iss/aud/azp/exp/nbf/iat/type checks).
     */
    public static OAuth2TokenValidator<Jwt> buildTokenValidator(
            String issuerUri,
            String expectedAudience,
            String expectedAzp
    ) {
        return new DelegatingOAuth2TokenValidator<>(
                new JwtIssuerValidator(issuerUri),
                new JwtTimestampValidator(MAX_CLOCK_SKEW),
                new AudienceValidator(expectedAudience),
                new AuthorizedPartyAndTypeValidator(expectedAzp, MAX_CLOCK_SKEW)
        );
    }

    private AuthenticationEntryPoint problemDetailsAuthenticationEntryPoint(ObjectMapper objectMapper) {
        return (HttpServletRequest request, HttpServletResponse response, AuthenticationException authException) -> {
            String wwwAuth = "Bearer error=\"invalid_token\", error_description=\"Authentication required or bearer token invalid\"";
            if (request.getHeader(HttpHeaders.AUTHORIZATION) == null) {
                wwwAuth = "Bearer";
            }
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, wwwAuth);
            writeProblemDetail(
                    response,
                    objectMapper,
                    HttpStatus.UNAUTHORIZED,
                    "Unauthorized",
                    "Authentication is required or the provided bearer token is invalid",
                    request.getRequestURI()
            );
        };
    }

    private AccessDeniedHandler problemDetailsAccessDeniedHandler(ObjectMapper objectMapper) {
        return (HttpServletRequest request, HttpServletResponse response, AccessDeniedException accessDeniedException) -> {
            response.setHeader(
                    HttpHeaders.WWW_AUTHENTICATE,
                    "Bearer error=\"insufficient_scope\", error_description=\"The request requires higher privileges\""
            );
            writeProblemDetail(
                    response,
                    objectMapper,
                    HttpStatus.FORBIDDEN,
                    "Forbidden",
                    "You do not have permission to access this resource",
                    request.getRequestURI()
            );
        };
    }

    private void writeProblemDetail(
            HttpServletResponse response,
            ObjectMapper objectMapper,
            HttpStatus status,
            String title,
            String detail,
            String instancePath
    ) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setInstance(URI.create(instancePath));
        objectMapper.writeValue(response.getOutputStream(), problem);
    }
}
