package com.bindj.services.controllers;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.entities.TransactionMessage;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.TransactionMessageRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/messages")
@Tag(name = "Messagerie Transaction", description = "Échanges privés entre client et producteur autour d'une annonce")
@SecurityRequirement(name = "bearerAuth")
public class MessageController {

    private final TransactionMessageRepository messageRepository;
    private final ServiceListingRepository serviceRepository;
    private final AppUserRepository userRepository;

    public MessageController(
            TransactionMessageRepository messageRepository,
            ServiceListingRepository serviceRepository,
            AppUserRepository userRepository
    ) {
        this.messageRepository = messageRepository;
        this.serviceRepository = serviceRepository;
        this.userRepository = userRepository;
    }

    public record SendMessageRequest(String content, String clientUsername) {}

    public record MessageDto(
            Long id,
            Long serviceId,
            String serviceTitle,
            String clientUsername,
            String senderUsername,
            String senderDisplayName,
            String recipientUsername,
            String recipientDisplayName,
            String content,
            boolean readByRecipient,
            Instant createdAt
    ) {
        public static MessageDto from(TransactionMessage m) {
            return new MessageDto(
                    m.getId(),
                    m.getServiceListing().getId(),
                    m.getServiceListing().getTitle(),
                    m.getClient().getUsername(),
                    m.getSender().getUsername(),
                    m.getSender().getDisplayName(),
                    m.getRecipient().getUsername(),
                    m.getRecipient().getDisplayName(),
                    m.getContent(),
                    m.isReadByRecipient(),
                    m.getCreatedAt()
            );
        }
    }

    public record ConversationSummaryDto(
            Long serviceId,
            String serviceTitle,
            ServiceStatus serviceStatus,
            String publisherUsername,
            String publisherDisplayName,
            String clientUsername,
            String clientDisplayName,
            String lastMessage,
            Instant lastMessageAt,
            String lastSenderUsername,
            long unreadCount,
            long totalMessages
    ) {}

    @GetMapping("/unread-count")
    @Operation(summary = "Nombre de messages non lus pour l'utilisateur connecté")
    public Map<String, Long> unreadCount(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        long count = messageRepository.countByRecipientAndReadByRecipientFalse(currentUser);
        return Map.of("unreadCount", count);
    }

    @GetMapping("/conversations")
    @Operation(summary = "Lister mes conversations de transaction (Client ↔ Producteur)")
    public List<ConversationSummaryDto> myConversations(Authentication authentication) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        List<TransactionMessage> all = messageRepository.findBySenderOrRecipientOrderByCreatedAtDesc(currentUser, currentUser);

        Map<String, List<TransactionMessage>> grouped = new LinkedHashMap<>();
        for (TransactionMessage msg : all) {
            String key = msg.getServiceListing().getId() + ":" + msg.getClient().getId();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(msg);
        }

        List<ConversationSummaryDto> result = new ArrayList<>();
        for (List<TransactionMessage> thread : grouped.values()) {
            TransactionMessage latest = thread.get(0);
            ServiceListing service = latest.getServiceListing();
            AppUser publisher = service.getPublisher();
            AppUser client = latest.getClient();

            long unread = thread.stream()
                    .filter(m -> m.getRecipient().getId().equals(currentUser.getId()) && !m.isReadByRecipient())
                    .count();

            result.add(new ConversationSummaryDto(
                    service.getId(),
                    service.getTitle(),
                    service.getStatus(),
                    publisher.getUsername(),
                    publisher.getDisplayName(),
                    client.getUsername(),
                    client.getDisplayName(),
                    latest.getContent(),
                    latest.getCreatedAt(),
                    latest.getSender().getUsername(),
                    unread,
                    thread.size()
            ));
        }

        return result;
    }

    @GetMapping("/services/{serviceId}")
    @Transactional
    @Operation(summary = "Lire les messages d'une conversation autour d'une annonce et les marquer lus")
    public List<MessageDto> getThread(
            @PathVariable Long serviceId,
            @RequestParam(required = false) String clientUsername,
            Authentication authentication
    ) {
        AppUser currentUser = (AppUser) authentication.getPrincipal();
        ServiceListing service = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        AppUser threadClient = resolveThreadClient(service, currentUser, clientUsername);

        List<TransactionMessage> messages = messageRepository
                .findByServiceListingIdAndClientIdOrderByCreatedAtAsc(serviceId, threadClient.getId());

        boolean updated = false;
        for (TransactionMessage msg : messages) {
            if (msg.getRecipient().getId().equals(currentUser.getId()) && !msg.isReadByRecipient()) {
                msg.setReadByRecipient(true);
                updated = true;
            }
        }
        if (updated) {
            messageRepository.saveAll(messages);
        }

        return messages.stream().map(MessageDto::from).toList();
    }

    @PostMapping("/services/{serviceId}")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Envoyer un message au producteur (en tant que client) ou répondre au client (en tant que producteur)")
    public MessageDto sendMessage(
            @PathVariable Long serviceId,
            @RequestBody SendMessageRequest req,
            Authentication authentication
    ) {
        AppUser sender = (AppUser) authentication.getPrincipal();
        String content = req.content() == null ? "" : req.content().trim();
        if (content.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le message ne peut pas être vide.");
        }
        if (content.length() > 2000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Le message ne doit pas dépasser 2000 caractères.");
        }

        ServiceListing service = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Annonce introuvable."));

        AppUser publisher = service.getPublisher();
        boolean senderIsPublisher = publisher.getId().equals(sender.getId());

        AppUser threadClient;
        AppUser recipient;

        if (senderIsPublisher) {
            threadClient = resolveClientForPublisherReply(service, req.clientUsername());
            if (threadClient.getId().equals(publisher.getId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vous ne pouvez pas vous envoyer un message à vous-même.");
            }
            recipient = threadClient;
        } else {
            if (sender.getRole() == Role.PUBLISHER) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "Seul un compte Client (ou Admin) peut initier un message vers un producteur."
                );
            }
            threadClient = sender;
            recipient = publisher;
        }

        TransactionMessage message = new TransactionMessage(service, threadClient, sender, recipient, content);
        return MessageDto.from(messageRepository.save(message));
    }

    private AppUser resolveThreadClient(ServiceListing service, AppUser currentUser, String clientUsername) {
        AppUser publisher = service.getPublisher();
        boolean isPublisher = publisher.getId().equals(currentUser.getId());
        boolean isAdmin = currentUser.getRole() == Role.ADMIN;

        if (isPublisher || isAdmin) {
            if (clientUsername != null && !clientUsername.isBlank()) {
                return userRepository.findByUsernameIgnoreCase(clientUsername.trim())
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Client introuvable."));
            }
            if (service.getClient() != null) {
                return service.getClient();
            }
            if (isAdmin && !isPublisher) {
                return currentUser;
            }
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Veuillez sélectionner un client pour ouvrir cette conversation.");
        }

        if (clientUsername != null && !clientUsername.isBlank()
                && !clientUsername.trim().equalsIgnoreCase(currentUser.getUsername())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vous ne pouvez consulter que vos propres échanges.");
        }
        return currentUser;
    }

    private AppUser resolveClientForPublisherReply(ServiceListing service, String clientUsername) {
        if (clientUsername != null && !clientUsername.isBlank()) {
            return userRepository.findByUsernameIgnoreCase(clientUsername.trim())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Client introuvable."));
        }
        if (service.getClient() != null) {
            return service.getClient();
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Précisez le client auquel vous souhaitez répondre.");
    }
}
