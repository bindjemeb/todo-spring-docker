package com.bindj.services;

import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.Category;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.entities.ServicePhoto;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.CategoryRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServicePhotoRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Component
@Order(30)
public class ServiceDataSeeder implements CommandLineRunner {

    private final AppUserRepository userRepository;
    private final CategoryRepository categoryRepository;
    private final ServiceListingRepository serviceRepository;
    private final ServicePhotoRepository photoRepository;
    private final PasswordEncoder passwordEncoder;

    public ServiceDataSeeder(
            AppUserRepository userRepository,
            CategoryRepository categoryRepository,
            ServiceListingRepository serviceRepository,
            ServicePhotoRepository photoRepository,
            PasswordEncoder passwordEncoder
    ) {
        this.userRepository = userRepository;
        this.categoryRepository = categoryRepository;
        this.serviceRepository = serviceRepository;
        this.photoRepository = photoRepository;
        this.passwordEncoder = passwordEncoder;
    }

    private record SeedItem(
            String title,
            String category,
            String price,
            String location,
            String description,
            int publisherIndex,
            ServiceStatus status
    ) {}

    @Override
    public void run(String... args) {
        AppUser p1 = ensureUser("amina.diallo", "Amina Diallo", "amina.diallo@demo.local", "+33610000001", Role.PUBLISHER);
        AppUser p2 = ensureUser("kwame.mensah", "Kwame Mensah", "kwame.mensah@demo.local", "+33610000002", Role.PUBLISHER);
        AppUser p3 = ensureUser("fatou.ndiaye", "Fatou Ndiaye", "fatou.ndiaye@demo.local", "+33610000003", Role.PUBLISHER);
        AppUser p4 = ensureUser("youssef.benali", "Youssef Benali", "youssef.benali@demo.local", "+33610000004", Role.PUBLISHER);
        AppUser demoClient = ensureUser("paul.kone", "Paul Koné", "paul.kone@demo.local", "+33620000001", Role.CLIENT);

        List<AppUser> publishers = List.of(p1, p2, p3, p4);

        List<SeedItem> items = List.of(
                // Bricolage (3)
                new SeedItem("Montage de meubles et fixation murale", "Bricolage", "45", "Paris",
                        "Montage rapide de meubles en kit (armoires, bibliothèques, bureaux) et pose d'étagères avec outillage professionnel.", 0, ServiceStatus.OPEN),
                new SeedItem("Installation de luminaires et prises électriques", "Bricolage", "65", "Lyon",
                        "Pose de plafonniers, appliques murales, interrupteurs et remplacement de prises aux normes.", 1, ServiceStatus.OPEN),
                new SeedItem("Pose de parquet flottant et plinthes", "Bricolage", "140", "Marseille",
                        "Installation soignée de parquet stratifié avec sous-couche isolante et finitions plinthes.", 2, ServiceStatus.RESERVED),

                // Informatique (4)
                new SeedItem("Dépannage PC et suppression de virus", "Informatique", "50", "À distance / Paris",
                        "Nettoyage complet Windows/Mac, accélération du démarrage, sauvegarde de données et sécurisation.", 1, ServiceStatus.OPEN),
                new SeedItem("Création de site vitrine moderne", "Informatique", "350", "À distance",
                        "Conception de site responsive pour artisans, indépendants et PME avec formulaire de contact.", 3, ServiceStatus.OPEN),
                new SeedItem("Configuration réseau Wi-Fi et imprimante", "Informatique", "40", "Bordeaux",
                        "Optimisation de la couverture Wi-Fi domestique, répéteurs et mise en réseau des imprimantes.", 0, ServiceStatus.OPEN),
                new SeedItem("Formation prise en main Excel et bureautique", "Informatique", "35", "À distance",
                        "Atelier personnalisé sur les formules, tableaux croisés dynamiques et automatisations simples.", 3, ServiceStatus.OPEN),

                // Cours & Soutien (3)
                new SeedItem("Cours particuliers de Mathématiques (Lycée & Prépa)", "Cours & Soutien", "30", "Lyon",
                        "Explications claires, méthodologie d'examen et exercices corrigés adaptés au niveau de l'élève.", 2, ServiceStatus.OPEN),
                new SeedItem("Coaching Java & Spring Boot pour débutants", "Cours & Soutien", "55", "À distance",
                        "Accompagnement pratique sur API REST, Spring Data JPA, Docker et bonnes pratiques backend.", 1, ServiceStatus.OPEN),
                new SeedItem("Soutien scolaire en Anglais conversationnel", "Cours & Soutien", "28", "Paris",
                        "Séances dynamiques axées sur l'oral, la prononciation et la préparation aux entretiens.", 0, ServiceStatus.COMPLETED),

                // Jardinage (3)
                new SeedItem("Tonte de pelouse et débroussaillage complet", "Jardinage", "60", "Toulouse",
                        "Entretien de jardin avec matériel fourni et évacuation des déchets verts en déchetterie.", 3, ServiceStatus.OPEN),
                new SeedItem("Taille de haies et entretien massif fleuri", "Jardinage", "75", "Nantes",
                        "Taille propre de haies de thuyas ou lauriers, désherbage et paillage naturel.", 2, ServiceStatus.OPEN),
                new SeedItem("Création de potager urbain sur balcon ou terrasse", "Jardinage", "90", "Bordeaux",
                        "Installation de bacs surélevés, choix des aromates/légumes de saison et conseils d'arrosage.", 0, ServiceStatus.OPEN),

                // Transport (3)
                new SeedItem("Aide au déménagement avec utilitaire 12 m3", "Transport", "110", "Paris",
                        "Transport sécurisé de meubles et cartons avec couvertures de protection et sangles.", 1, ServiceStatus.OPEN),
                new SeedItem("Livraison express de meubles et électroménager", "Transport", "55", "Lyon",
                        "Récupération en magasin ou chez un particulier et livraison jusqu'à l'étage.", 3, ServiceStatus.RESERVED),
                new SeedItem("Navette privée vers aéroport et gares", "Transport", "45", "Marseille",
                        "Trajet ponctuel et confortable avec prise en charge des bagages dès l'aube ou en soirée.", 2, ServiceStatus.OPEN),

                // Ménage (2)
                new SeedItem("Grand nettoyage d'appartement après déménagement", "Ménage", "85", "Paris",
                        "Remise au propre complète (cuisine, salle de bain, vitres et sols) pour état des lieux.", 0, ServiceStatus.OPEN),
                new SeedItem("Repassage et entretien hebdomadaire du domicile", "Ménage", "25", "Lille",
                        "Entretien régulier soigné et repassage de linge avec produits écologiques.", 2, ServiceStatus.OPEN),

                // Autre (2)
                new SeedItem("Séance photo portrait et événements familiaux", "Autre", "120", "Lyon",
                        "Shooting en extérieur ou à domicile avec livraison de 25 photos retouchées en haute définition.", 3, ServiceStatus.OPEN),
                new SeedItem("Garde d'animaux à domicile le week-end", "Autre", "30", "Bordeaux",
                        "Visites quotidiennes, promenades, repas et nouvelles photo envoyées matin et soir.", 1, ServiceStatus.OPEN)
        );

        Instant baseTime = Instant.now().minus(items.size(), ChronoUnit.HOURS);

        for (int i = 0; i < items.size(); i++) {
            SeedItem item = items.get(i);
            if (serviceRepository.existsByTitleIgnoreCase(item.title())) {
                continue;
            }

            if (!categoryRepository.existsByNameIgnoreCase(item.category())) {
                categoryRepository.save(new Category(item.category()));
            }

            ServiceListing listing = new ServiceListing();
            listing.setTitle(item.title());
            listing.setCategory(item.category());
            listing.setPrice(new BigDecimal(item.price()));
            listing.setLocation(item.location());
            listing.setDescription(item.description());
            listing.setPublisher(publishers.get(item.publisherIndex()));
            listing.setStatus(item.status());
            if (item.status() == ServiceStatus.RESERVED || item.status() == ServiceStatus.COMPLETED) {
                listing.setClient(demoClient);
            }
            listing.setCreatedAt(baseTime.plus(i, ChronoUnit.HOURS));

            serviceRepository.save(listing);
        }

        // Ajoute une vraie photo en base (service_photos) aux 20 services de démo
        // ainsi qu'aux services déjà créés auparavant qui n'ont pas encore de photo
        Set<String> seededTitles = items.stream()
                .map(it -> it.title().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
        Instant existingCutoff = Instant.parse("2026-12-21T09:00:00Z");

        for (ServiceListing existing : serviceRepository.findAll()) {
            if (photoRepository.countByServiceListingId(existing.getId()) > 0) {
                continue;
            }
            boolean isSeeded = seededTitles.contains(existing.getTitle().toLowerCase(Locale.ROOT));
            boolean isPreviouslyCreated = existing.getCreatedAt() != null && existing.getCreatedAt().isBefore(existingCutoff);
            if (!isSeeded && !isPreviouslyCreated) {
                continue;
            }
            attachSeedPhoto(existing);
        }
    }

    private void attachSeedPhoto(ServiceListing listing) {
        String fileName = resolveSeedPhotoFile(listing.getCategory());
        ClassPathResource resource = new ClassPathResource("seed-photos/" + fileName);
        if (!resource.exists()) {
            return;
        }
        try {
            byte[] bytes = resource.getContentAsByteArray();
            photoRepository.save(new ServicePhoto("image/jpeg", fileName, bytes, listing));
        } catch (IOException ignored) {
            // ignore missing resource
        }
    }

    private String resolveSeedPhotoFile(String category) {
        String norm = Normalizer.normalize(category == null ? "" : category, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT);
        if (norm.contains("bricol")) return "bricolage.jpg";
        if (norm.contains("inform")) return "informatique.jpg";
        if (norm.contains("cours") || norm.contains("soutien")) return "cours.jpg";
        if (norm.contains("jardin")) return "jardinage.jpg";
        if (norm.contains("transport") || norm.contains("demenag")) return "transport.jpg";
        if (norm.contains("menage") || norm.contains("nettoy")) return "menage.jpg";
        return "autre.jpg";
    }

    private AppUser ensureUser(String username, String displayName, String email, String phone, Role role) {
        return userRepository.findByUsernameIgnoreCase(username).orElseGet(() -> {
            AppUser user = new AppUser(
                    username,
                    displayName,
                    email,
                    phone,
                    passwordEncoder.encode("demo123"),
                    role
            );
            return userRepository.save(user);
        });
    }
}
