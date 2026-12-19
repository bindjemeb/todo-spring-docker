package com.example.todo.controllers;

import com.example.todo.AppUser;
import com.example.todo.Task;
import com.example.todo.TaskRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api/tasks")
@Tag(name = "Tasks", description = "Opérations de gestion des tâches de l'utilisateur connecté")
@SecurityRequirement(name = "bearerAuth")
public class TaskController {

    private final TaskRepository repository;

    public TaskController(TaskRepository repository) {
        this.repository = repository;
    }

    @GetMapping
    @Operation(summary = "Lister mes tâches")
    public List<Task> findAll(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        return repository.findByOwnerOrderByIdAsc(currentUser);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Créer une nouvelle tâche dans mon espace")
    @ApiResponse(responseCode = "201", description = "Tâche créée")
    public Task create(@RequestBody Task task, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        if (task.getTitle() == null || task.getTitle().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le titre de la tâche est obligatoire.");
        }
        Task newTask = new Task(task.getTitle().trim());
        newTask.setCompleted(task.isCompleted());
        newTask.setOwner(currentUser);
        return repository.save(newTask);
    }

    @PatchMapping("/{id}/toggle")
    @Operation(summary = "Basculer le statut terminé / non terminé d'une de mes tâches")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Statut mis à jour"),
            @ApiResponse(responseCode = "404", description = "Tâche introuvable")
    })
    public Task toggleCompleted(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        Task task = repository.findByIdAndOwner(id, currentUser)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tâche introuvable"));
        task.setCompleted(!task.isCompleted());
        return repository.save(task);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Supprimer une de mes tâches")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Tâche supprimée"),
            @ApiResponse(responseCode = "404", description = "Tâche introuvable")
    })
    public void delete(@PathVariable Long id, Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        Task task = repository.findByIdAndOwner(id, currentUser)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Tâche introuvable"));
        repository.delete(task);
    }
}
