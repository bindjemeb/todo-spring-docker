package com.bindj.services;

import com.bindj.services.controllers.AuthController;
import com.bindj.services.entities.AppUser;
import com.bindj.services.entities.Category;
import com.bindj.services.entities.ServiceListing;
import com.bindj.services.entities.ServicePhoto;
import com.bindj.services.entities.ServiceReview;
import com.bindj.services.enums.DeliveryMode;
import com.bindj.services.enums.ItemCondition;
import com.bindj.services.enums.ListingType;
import com.bindj.services.enums.ModerationStatus;
import com.bindj.services.enums.Role;
import com.bindj.services.enums.ServiceStatus;
import com.bindj.services.repositories.AppUserRepository;
import com.bindj.services.repositories.CategoryRepository;
import com.bindj.services.repositories.ServiceListingRepository;
import com.bindj.services.repositories.ServicePhotoRepository;
import com.bindj.services.repositories.ServiceReviewRepository;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
@Order(30)
public class ServiceDataSeeder implements CommandLineRunner {

    private static final Logger log = LogManager.getLogger(ServiceDataSeeder.class);

    private static final Set<String> LEGACY_GENERIC_PHOTOS = Set.of(
            "bricolage.jpg",
            "informatique.jpg",
            "cours.jpg",
            "jardinage.jpg",
            "transport.jpg",
            "menage.jpg",
            "autre.jpg"
    );

    private final AppUserRepository userRepository;
    private final CategoryRepository categoryRepository;
    private final ServiceListingRepository serviceRepository;
    private final ServicePhotoRepository photoRepository;
    private final ServiceReviewRepository reviewRepository;
    private final PasswordEncoder passwordEncoder;

    public ServiceDataSeeder(
            AppUserRepository userRepository,
            CategoryRepository categoryRepository,
            ServiceListingRepository serviceRepository,
            ServicePhotoRepository photoRepository,
            ServiceReviewRepository reviewRepository,
            PasswordEncoder passwordEncoder
    ) {
        this.userRepository = userRepository;
        this.categoryRepository = categoryRepository;
        this.serviceRepository = serviceRepository;
        this.photoRepository = photoRepository;
        this.reviewRepository = reviewRepository;
        this.passwordEncoder = passwordEncoder;
    }

    private record SeedItem(
            String title,
            String category,
            String price,
            String location,
            String description,
            int publisherIndex,
            ServiceStatus status,
            String photoFile,
            ListingType listingType,
            ItemCondition itemCondition,
            DeliveryMode deliveryMode,
            Integer stockQuantity
    ) {
        SeedItem(String title, String category, String price, String location, String description,
                 int publisherIndex, ServiceStatus status, String photoFile) {
            this(title, category, price, location, description, publisherIndex, status, photoFile,
                    ListingType.SERVICE, null, null, null);
        }
    }

    @Override
    @Transactional
    public void run(String... args) {
        AppUser p1 = ensureUser("amina.diallo", "Amina Diallo", "amina.diallo@demo.local", "+33610000001", "Sénégal", "SN", Role.PUBLISHER);
        AppUser p2 = ensureUser("kwame.mensah", "Kwame Mensah", "kwame.mensah@demo.local", "+33610000002", "Côte d'Ivoire", "CI", Role.PUBLISHER);
        AppUser p3 = ensureUser("fatou.ndiaye", "Fatou Ndiaye", "fatou.ndiaye@demo.local", "+33610000003", "Cameroun", "CM", Role.PUBLISHER);
        AppUser p4 = ensureUser("youssef.benali", "Youssef Benali", "youssef.benali@demo.local", "+33610000004", "France", "FR", Role.PUBLISHER);
        AppUser demoClient = ensureUser("paul.kone", "Paul Koné", "paul.kone@demo.local", "+33620000001", "Cameroun", "CM", Role.CLIENT);

        // Complète le pays et le code pays sur tous les comptes existants qui n'en ont pas encore
        for (AppUser u : userRepository.findAll()) {
            boolean dirty = false;
            if (u.getCountry() == null || u.getCountry().isBlank()) {
                u.setCountry("France");
                dirty = true;
            }
            if (u.getCountryCode() == null || u.getCountryCode().isBlank()) {
                u.setCountryCode(AuthController.resolveCountryCode(null, u.getCountry()));
                dirty = true;
            }
            if (u.getEmailVerifiedRaw() == null) {
                u.setEmailVerified(true);
                u.setEmailVerifiedAt(Instant.now());
                dirty = true;
            }
            if (dirty) {
                userRepository.save(u);
            }
        }

        // Active le statut Pro sur Amina Diallo pour la démo
        if (!p1.isPro()) {
            p1.setProUntil(Instant.now().plus(30, ChronoUnit.DAYS));
            userRepository.save(p1);
        }

        List<AppUser> publishers = List.of(p1, p2, p3, p4);

        List<SeedItem> items = List.of(
                // Bricolage (3)
                new SeedItem("Montage de meubles et fixation murale", "Bricolage", "45", "Paris",
                        "Montage rapide de meubles en kit (armoires, bibliothèques, bureaux) et pose d'étagères avec outillage professionnel.", 0, ServiceStatus.OPEN,
                        "service-01-montage-meubles.jpg"),
                new SeedItem("Installation de luminaires et prises électriques", "Bricolage", "65", "Lyon",
                        "Pose de plafonniers, appliques murales, interrupteurs et remplacement de prises aux normes.", 1, ServiceStatus.OPEN,
                        "service-02-luminaires-electricite.jpg"),
                new SeedItem("Pose de parquet flottant et plinthes", "Bricolage", "140", "Marseille",
                        "Installation soignée de parquet stratifié avec sous-couche isolante et finitions plinthes.", 2, ServiceStatus.RESERVED,
                        "service-03-pose-parquet.jpg"),

                // Informatique (4)
                new SeedItem("Dépannage PC et suppression de virus", "Informatique", "50", "À distance / Paris",
                        "Nettoyage complet Windows/Mac, accélération du démarrage, sauvegarde de données et sécurisation.", 1, ServiceStatus.OPEN,
                        "service-04-depannage-pc.jpg"),
                new SeedItem("Création de site vitrine moderne", "Informatique", "350", "À distance",
                        "Conception de site responsive pour artisans, indépendants et PME avec formulaire de contact.", 3, ServiceStatus.OPEN,
                        "service-05-site-vitrine.jpg"),
                new SeedItem("Configuration réseau Wi-Fi et imprimante", "Informatique", "40", "Bordeaux",
                        "Optimisation de la couverture Wi-Fi domestique, répéteurs et mise en réseau des imprimantes.", 0, ServiceStatus.OPEN,
                        "service-06-wifi-imprimante.jpg"),
                new SeedItem("Formation prise en main Excel et bureautique", "Informatique", "35", "À distance",
                        "Atelier personnalisé sur les formules, tableaux croisés dynamiques et automatisations simples.", 3, ServiceStatus.OPEN,
                        "service-07-formation-excel.jpg"),

                // Cours & Soutien (3)
                new SeedItem("Cours particuliers de Mathématiques (Lycée & Prépa)", "Cours & Soutien", "30", "Lyon",
                        "Explications claires, méthodologie d'examen et exercices corrigés adaptés au niveau de l'élève.", 2, ServiceStatus.OPEN,
                        "service-08-cours-maths.jpg"),
                new SeedItem("Coaching Java & Spring Boot pour débutants", "Cours & Soutien", "55", "À distance",
                        "Accompagnement pratique sur API REST, Spring Data JPA, Docker et bonnes pratiques backend.", 1, ServiceStatus.OPEN,
                        "service-09-coaching-java.jpg"),
                new SeedItem("Soutien scolaire en Anglais conversationnel", "Cours & Soutien", "28", "Paris",
                        "Séances dynamiques axées sur l'oral, la prononciation et la préparation aux entretiens.", 0, ServiceStatus.COMPLETED,
                        "service-10-cours-anglais.jpg"),

                // Jardinage (3)
                new SeedItem("Tonte de pelouse et débroussaillage complet", "Jardinage", "60", "Toulouse",
                        "Entretien de jardin avec matériel fourni et évacuation des déchets verts en déchetterie.", 3, ServiceStatus.OPEN,
                        "service-11-tonte-pelouse.jpg"),
                new SeedItem("Taille de haies et entretien massif fleuri", "Jardinage", "75", "Nantes",
                        "Taille propre de haies de thuyas ou lauriers, désherbage et paillage naturel.", 2, ServiceStatus.OPEN,
                        "service-12-taille-haies.jpg"),
                new SeedItem("Création de potager urbain sur balcon ou terrasse", "Jardinage", "90", "Bordeaux",
                        "Installation de bacs surélevés, choix des aromates/légumes de saison et conseils d'arrosage.", 0, ServiceStatus.OPEN,
                        "service-13-potager-urbain.jpg"),

                // Transport (3)
                new SeedItem("Aide au déménagement avec utilitaire 12 m3", "Transport", "110", "Paris",
                        "Transport sécurisé de meubles et cartons avec couvertures de protection et sangles.", 1, ServiceStatus.OPEN,
                        "service-14-demenagement-utilitaire.jpg"),
                new SeedItem("Livraison express de meubles et électroménager", "Transport", "55", "Lyon",
                        "Récupération en magasin ou chez un particulier et livraison jusqu'à l'étage.", 3, ServiceStatus.RESERVED,
                        "service-15-livraison-electromenager.jpg"),
                new SeedItem("Navette privée vers aéroport et gares", "Transport", "45", "Marseille",
                        "Trajet ponctuel et confortable avec prise en charge des bagages dès l'aube ou en soirée.", 2, ServiceStatus.OPEN,
                        "service-16-navette-aeroport.jpg"),

                // Ménage (2)
                new SeedItem("Grand nettoyage d'appartement après déménagement", "Ménage", "85", "Paris",
                        "Remise au propre complète (cuisine, salle de bain, vitres et sols) pour état des lieux.", 0, ServiceStatus.OPEN,
                        "service-17-nettoyage-appartement.jpg"),
                new SeedItem("Repassage et entretien hebdomadaire du domicile", "Ménage", "25", "Lille",
                        "Entretien régulier soigné et repassage de linge avec produits écologiques.", 2, ServiceStatus.OPEN,
                        "service-18-repassage-domicile.jpg"),

                // Autre (2)
                new SeedItem("Séance photo portrait et événements familiaux", "Autre", "120", "Lyon",
                        "Shooting en extérieur ou à domicile avec livraison de 25 photos retouchées en haute définition.", 3, ServiceStatus.OPEN,
                        "service-19-seance-photo.jpg"),
                new SeedItem("Garde d'animaux à domicile le week-end", "Autre", "30", "Bordeaux",
                        "Visites quotidiennes, promenades, repas et nouvelles photo envoyées matin et soir.", 1, ServiceStatus.OPEN,
                        "service-20-garde-animaux.jpg"),

                // Articles à vendre (6)
                new SeedItem("Casque Bluetooth sans fil ANC", "Électronique", "65", "Paris / Livraison",
                        "Casque audio circum-auriculaire avec réduction de bruit active, autonomie 35 h et étui de transport inclus.", 0, ServiceStatus.OPEN,
                        "article-01-casque-bluetooth.jpg", ListingType.ARTICLE, ItemCondition.NEW, DeliveryMode.BOTH, 5),
                new SeedItem("Smartphone Android 128 Go débloqué", "Électronique", "185", "Douala / Paris",
                        "Écran AMOLED 6,5 pouces, 128 Go de stockage, batterie excellente, livré avec chargeur rapide et coque.", 1, ServiceStatus.OPEN,
                        "article-02-smartphone.jpg", ListingType.ARTICLE, ItemCondition.LIKE_NEW, DeliveryMode.BOTH, 2),
                new SeedItem("Sac à main en cuir artisanal cognac", "Mode & Beauté", "55", "Dakar / Livraison",
                        "Sac fait main en cuir véritable avec fermoir en laiton brossé et doublure en coton résistant.", 2, ServiceStatus.OPEN,
                        "article-03-sac-cuir.jpg", ListingType.ARTICLE, ItemCondition.NEW, DeliveryMode.DELIVERY, 4),
                new SeedItem("Robe en tissu Wax sur mesure", "Mode & Beauté", "48", "Abidjan / Paris",
                        "Robe élégante en coton Wax haut de gamme, coupe moderne disponible du S au XL.", 0, ServiceStatus.OPEN,
                        "article-04-robe-wax.jpg", ListingType.ARTICLE, ItemCondition.NEW, DeliveryMode.BOTH, 6),
                new SeedItem("Machine à café expresso compacte inox", "Maison & Déco", "110", "Lyon",
                        "Expresso 15 bars avec buse vapeur pour cappuccino, très peu utilisée et parfaitement détartrée.", 3, ServiceStatus.OPEN,
                        "article-05-machine-cafe.jpg", ListingType.ARTICLE, ItemCondition.GOOD, DeliveryMode.PICKUP, 1),
                new SeedItem("Coffret café arabica & épices du Cameroun (1 kg)", "Produits locaux", "24", "Yaoundé / Livraison Europe",
                        "Café arabica torréfié artisanalement accompagné de poivre blanc de Penja, gingembre et clous de girofle.", 2, ServiceStatus.OPEN,
                        "article-06-cafe-epices.jpg", ListingType.ARTICLE, ItemCondition.NEW, DeliveryMode.DELIVERY, 12)
        );

        Map<String, String> titleToPhoto = new HashMap<>();
        Instant baseTime = Instant.now().minus(items.size(), ChronoUnit.HOURS);

        for (int i = 0; i < items.size(); i++) {
            SeedItem item = items.get(i);
            titleToPhoto.put(item.title().toLowerCase(Locale.ROOT), item.photoFile());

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
            listing.setListingType(item.listingType());
            listing.setItemCondition(item.itemCondition());
            listing.setDeliveryMode(item.deliveryMode());
            listing.setStockQuantity(item.stockQuantity());
            listing.setPublisher(publishers.get(item.publisherIndex()));
            listing.setStatus(item.status());
            listing.setModerationStatus(ModerationStatus.APPROVED);
            listing.setModeratedAt(baseTime.plus(i, ChronoUnit.HOURS));
            if (item.status() == ServiceStatus.RESERVED || item.status() == ServiceStatus.COMPLETED) {
                listing.setClient(demoClient);
            }
            listing.setCreatedAt(baseTime.plus(i, ChronoUnit.HOURS));

            serviceRepository.save(listing);
        }

        // Associe à chaque service sa photo personnalisée unique (et remplace les anciennes photos génériques de catégorie)
        for (ServiceListing existing : serviceRepository.findAll()) {
            String targetPhoto = titleToPhoto.get(existing.getTitle().toLowerCase(Locale.ROOT));
            if (targetPhoto == null) {
                continue;
            }

            List<ServicePhoto> currentPhotos = photoRepository.findByServiceListingIdOrderByIdAsc(existing.getId());
            if (currentPhotos.isEmpty()) {
                attachPhoto(existing, targetPhoto);
            } else if (currentPhotos.size() == 1
                    && currentPhotos.get(0).getFileName() != null
                    && LEGACY_GENERIC_PHOTOS.contains(currentPhotos.get(0).getFileName().toLowerCase(Locale.ROOT))) {
                photoRepository.delete(currentPhotos.get(0));
                attachPhoto(existing, targetPhoto);
            }

            // Met 2 annonces de démo « À la une » si aucune n'est encore boostée
            String lowerTitle = existing.getTitle().toLowerCase(Locale.ROOT);
            if ((lowerTitle.equals("montage de meubles et fixation murale")
                    || lowerTitle.equals("création de site vitrine moderne"))
                    && !existing.isFeatured()) {
                existing.setFeaturedUntil(Instant.now().plus(7, ChronoUnit.DAYS));
                serviceRepository.save(existing);
            }

            // Ajoute un avis 5 étoiles de démo sur le service déjà terminé
            if (existing.getStatus() == ServiceStatus.COMPLETED
                    && existing.getClient() != null
                    && !reviewRepository.existsByServiceListingId(existing.getId())) {
                reviewRepository.save(new ServiceReview(
                        existing,
                        existing.getClient(),
                        existing.getPublisher(),
                        5,
                        "Très pédagogue, ponctuelle et séances très efficaces ! Je recommande vivement."
                ));
            }
        }
    }

    private void attachPhoto(ServiceListing listing, String fileName) {
        ClassPathResource resource = new ClassPathResource("seed-photos/" + fileName);
        if (!resource.exists()) {
            return;
        }
        try {
            byte[] bytes = resource.getContentAsByteArray();
            photoRepository.save(new ServicePhoto("image/jpeg", fileName, bytes, listing));
        } catch (IOException e) {
            log.error("[EXCEPTION][SEED_PHOTO] Impossible de charger la photo {} pour l'annonce {}",
                    fileName, listing.getTitle(), e);
        }
    }

    private AppUser ensureUser(String username, String displayName, String email, String phone, String country, String countryCode, Role role) {
        AppUser existing = userRepository.findByUsernameIgnoreCase(username).orElse(null);
        if (existing != null) {
            boolean dirty = false;
            if (existing.getCountry() == null || existing.getCountry().isBlank()) {
                existing.setCountry(country);
                dirty = true;
            }
            if (existing.getCountryCode() == null || existing.getCountryCode().isBlank()) {
                existing.setCountryCode(countryCode);
                dirty = true;
            }
            return dirty ? userRepository.save(existing) : existing;
        }
        AppUser user = new AppUser(
                username,
                displayName,
                email,
                phone,
                passwordEncoder.encode("demo123"),
                role
        );
        user.setCountry(country);
        user.setCountryCode(countryCode);
        user.setEmailVerified(true);
        user.setEmailVerifiedAt(Instant.now());
        return userRepository.save(user);
    }
}
