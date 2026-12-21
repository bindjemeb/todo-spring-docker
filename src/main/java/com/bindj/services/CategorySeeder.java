package com.bindj.services;

import com.bindj.services.entities.Category;
import com.bindj.services.repositories.CategoryRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@Order(10)
public class CategorySeeder implements CommandLineRunner {

    private static final List<String> DEFAULT_CATEGORIES = List.of(
            "Bricolage",
            "Informatique",
            "Cours & Soutien",
            "Jardinage",
            "Transport",
            "Ménage",
            "Autre"
    );

    private final CategoryRepository categoryRepository;

    public CategorySeeder(CategoryRepository categoryRepository) {
        this.categoryRepository = categoryRepository;
    }

    @Override
    public void run(String... args) {
        if (categoryRepository.count() == 0) {
            for (String name : DEFAULT_CATEGORIES) {
                categoryRepository.save(new Category(name));
            }
        }
    }
}
