package com.example.todo;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface TaskRepository extends JpaRepository<Task, Long> {
    List<Task> findByOwnerOrderByIdAsc(AppUser owner);
    Optional<Task> findByIdAndOwner(Long id, AppUser owner);
}
