package com.bindj.services.entities;

import com.bindj.services.enums.DeliveryMode;
import com.bindj.services.enums.ItemCondition;
import com.bindj.services.enums.ListingType;
import com.bindj.services.enums.ModerationStatus;
import com.bindj.services.enums.ServiceStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "services")
public class ServiceListing {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(length = 1000)
    private String description;

    @Column(nullable = false, length = 60)
    private String category = "Autre";

    @Column(precision = 10, scale = 2)
    private BigDecimal price;

    @Column(length = 120)
    private String location;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ServiceStatus status = ServiceStatus.OPEN;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private ListingType listingType = ListingType.SERVICE;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private ItemCondition itemCondition;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private DeliveryMode deliveryMode;

    @Column
    private Integer stockQuantity;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column
    private Instant featuredUntil;

    @Enumerated(EnumType.STRING)
    @Column(length = 24)
    private ModerationStatus moderationStatus = ModerationStatus.APPROVED;

    @Column
    private Instant moderationDeadline;

    @Column
    private Instant moderatedAt;

    @Column(length = 255)
    private String moderationNote;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "publisher_id", nullable = false)
    private AppUser publisher;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "client_id")
    private AppUser client;

    public ServiceListing() {
    }

    public Long getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public void setPrice(BigDecimal price) {
        this.price = price;
    }

    public String getLocation() {
        return location;
    }

    public void setLocation(String location) {
        this.location = location;
    }

    public ServiceStatus getStatus() {
        return status;
    }

    public void setStatus(ServiceStatus status) {
        this.status = status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public AppUser getPublisher() {
        return publisher;
    }

    public void setPublisher(AppUser publisher) {
        this.publisher = publisher;
    }

    public AppUser getClient() {
        return client;
    }

    public void setClient(AppUser client) {
        this.client = client;
    }

    public Instant getFeaturedUntil() {
        return featuredUntil;
    }

    public void setFeaturedUntil(Instant featuredUntil) {
        this.featuredUntil = featuredUntil;
    }

    public boolean isFeatured() {
        return featuredUntil != null && featuredUntil.isAfter(Instant.now());
    }

    public ModerationStatus getModerationStatus() {
        return moderationStatus != null ? moderationStatus : ModerationStatus.APPROVED;
    }

    public void setModerationStatus(ModerationStatus moderationStatus) {
        this.moderationStatus = moderationStatus != null ? moderationStatus : ModerationStatus.APPROVED;
    }

    public boolean isApproved() {
        return getModerationStatus() == ModerationStatus.APPROVED;
    }

    public Instant getModerationDeadline() {
        return moderationDeadline;
    }

    public void setModerationDeadline(Instant moderationDeadline) {
        this.moderationDeadline = moderationDeadline;
    }

    public Instant getModeratedAt() {
        return moderatedAt;
    }

    public void setModeratedAt(Instant moderatedAt) {
        this.moderatedAt = moderatedAt;
    }

    public String getModerationNote() {
        return moderationNote;
    }

    public void setModerationNote(String moderationNote) {
        this.moderationNote = moderationNote;
    }

    public ListingType getListingType() {
        return listingType != null ? listingType : ListingType.SERVICE;
    }

    public void setListingType(ListingType listingType) {
        this.listingType = listingType != null ? listingType : ListingType.SERVICE;
    }

    public boolean isArticle() {
        return getListingType() == ListingType.ARTICLE;
    }

    public ItemCondition getItemCondition() {
        return itemCondition;
    }

    public void setItemCondition(ItemCondition itemCondition) {
        this.itemCondition = itemCondition;
    }

    public DeliveryMode getDeliveryMode() {
        return deliveryMode;
    }

    public void setDeliveryMode(DeliveryMode deliveryMode) {
        this.deliveryMode = deliveryMode;
    }

    public Integer getStockQuantity() {
        return stockQuantity;
    }

    public void setStockQuantity(Integer stockQuantity) {
        this.stockQuantity = stockQuantity;
    }
}
