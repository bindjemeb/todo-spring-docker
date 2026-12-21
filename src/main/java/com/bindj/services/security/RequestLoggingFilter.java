package com.bindj.services.security;

import com.bindj.services.entities.AppUser;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
public class RequestLoggingFilter extends OncePerRequestFilter {

    private static final Logger log = LogManager.getLogger(RequestLoggingFilter.class);

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri == null
                || !uri.startsWith("/api/")
                || uri.startsWith("/api/services/photos/")
                || uri.equals("/api/health");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        long startNs = System.nanoTime();
        try {
            filterChain.doFilter(request, response);
        } finally {
            long durationMs = (System.nanoTime() - startNs) / 1_000_000L;
            int status = response.getStatus();
            String user = resolveUsername();
            String msg = "[HTTP] {} {} -> {} ({} ms) user={}";

            if (status >= 500) {
                log.error(msg, request.getMethod(), request.getRequestURI(), status, durationMs, user);
            } else if (status >= 400) {
                log.warn(msg, request.getMethod(), request.getRequestURI(), status, durationMs, user);
            } else {
                log.info(msg, request.getMethod(), request.getRequestURI(), status, durationMs, user);
            }
        }
    }

    private String resolveUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AppUser appUser) {
            return appUser.getUsername();
        }
        return "anonymous";
    }
}
