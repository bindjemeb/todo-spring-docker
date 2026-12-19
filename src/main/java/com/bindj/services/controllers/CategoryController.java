package com.bindj.services.controllers;

import com.bindj.services.entities.Category;
import com.bindj.services.repositories.CategoryRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/categories")
@Tag(name = "Catégories", description = "Paramétrage des catégories de services en base de données")
public class CategoryController {

    private final CategoryRepository categoryRepository;

    public CategoryController(CategoryRepository categoryRepository) {
        this.categoryRepository = categoryRepository;
    }

    public record CategoryPayload(String name) {}

    @GetMapping
    @Operation(summary = "Lister toutes les catégories disponibles")
    public List<Category> listCategories() {
        return categoryRepository.findAllByOrderByNameAsc();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Ajouter une nouvelle catégorie (ADMIN)")
    public Category createCategory(@RequestBody CategoryPayload payload) {
        String cleanName = payload.name() == null ? "" : payload.name().trim();
        if (cleanName.length() < 2) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le nom de la catégorie doit contenir au moins 2 caractères.");
        }
        if (categoryRepository.existsByNameIgnoreCase(cleanName)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette catégorie existe déjà.");
        }
        return categoryRepository.save(new Category(cleanName));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @SecurityRequirement(name = "bearerAuth")
    @Operation(summary = "Supprimer une catégorie (ADMIN)")
    public void deleteCategory(@PathVariable Long id) {
        Category existing = categoryRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Catégorie introuvable."));
        if (categoryRepository.count() <= 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Au moins une catégorie doit rester configurée.");
        }
        categoryRepository.delete(existing);
    }
}
