package com.bindj.services.exceptions;

import com.bindj.services.entities.AppUser;
import jakarta.servlet.http.HttpServletRequest;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LogManager.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleResponseStatus(
            ResponseStatusException ex,
            HttpServletRequest request
    ) {
        int status = ex.getStatusCode().value();
        String message = ex.getReason() != null ? ex.getReason() : ex.getMessage();
        log.error("[EXCEPTION][HTTP {}] {} {} | user={} | message={}",
                status, request.getMethod(), request.getRequestURI(), currentUsername(), message);
        return buildResponse(HttpStatus.valueOf(status), message, request);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<Map<String, Object>> handleMaxUploadSize(
            MaxUploadSizeExceededException ex,
            HttpServletRequest request
    ) {
        String message = "Fichier trop volumineux (maximum 5 Mo par photo, 25 Mo par requête).";
        log.error("[EXCEPTION][UPLOAD_LIMIT] {} {} | user={} | detail={}",
                request.getMethod(), request.getRequestURI(), currentUsername(), ex.getMessage());
        return buildResponse(HttpStatus.PAYLOAD_TOO_LARGE, message, request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleInvalidJson(
            HttpMessageNotReadableException ex,
            HttpServletRequest request
    ) {
        String message = "Format de requête JSON invalide.";
        log.error("[EXCEPTION][INVALID_JSON] {} {} | user={} | detail={}",
                request.getMethod(), request.getRequestURI(), currentUsername(), ex.getMessage());
        return buildResponse(HttpStatus.BAD_REQUEST, message, request);
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class})
    public ResponseEntity<Map<String, Object>> handleBadParams(
            Exception ex,
            HttpServletRequest request
    ) {
        String message = "Paramètre de requête invalide ou manquant.";
        log.error("[EXCEPTION][INVALID_PARAM] {} {} | user={} | detail={}",
                request.getMethod(), request.getRequestURI(), currentUsername(), ex.getMessage());
        return buildResponse(HttpStatus.BAD_REQUEST, message, request);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleDataIntegrity(
            DataIntegrityViolationException ex,
            HttpServletRequest request
    ) {
        String message = "Conflit de données : une contrainte d'unicité ou d'intégrité n'est pas respectée.";
        log.error("[EXCEPTION][DB_INTEGRITY] {} {} | user={} | detail={}",
                request.getMethod(), request.getRequestURI(), currentUsername(), ex.getMostSpecificCause().getMessage(), ex);
        return buildResponse(HttpStatus.CONFLICT, message, request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleAccessDenied(
            AccessDeniedException ex,
            HttpServletRequest request
    ) {
        String message = "Accès refusé : vous n'avez pas les droits nécessaires.";
        log.error("[EXCEPTION][ACCESS_DENIED] {} {} | user={} | detail={}",
                request.getMethod(), request.getRequestURI(), currentUsername(), ex.getMessage());
        return buildResponse(HttpStatus.FORBIDDEN, message, request);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleUnexpectedException(
            Exception ex,
            HttpServletRequest request
    ) {
        String message = "Une erreur interne inattendue est survenue.";
        log.error("[EXCEPTION][UNEXPECTED] {} {} | user={} | type={} | message={}",
                request.getMethod(),
                request.getRequestURI(),
                currentUsername(),
                ex.getClass().getSimpleName(),
                ex.getMessage(),
                ex);
        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, message, request);
    }

    private ResponseEntity<Map<String, Object>> buildResponse(
            HttpStatus status,
            String message,
            HttpServletRequest request
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now().toString());
        body.put("status", status.value());
        body.put("error", status.getReasonPhrase());
        body.put("message", message);
        body.put("path", request.getRequestURI());
        return ResponseEntity.status(status).body(body);
    }

    private String currentUsername() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AppUser appUser) {
            return appUser.getUsername();
        }
        return "anonymous";
    }
}
