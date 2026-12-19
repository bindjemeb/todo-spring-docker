package com.bindj.services.controllers;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@Tag(name = "Health", description = "Vérification de l'état du service")
public class HealthController {

    @GetMapping("/api/health")
    @Operation(summary = "Vérifier que l'API est en ligne")
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }
}
