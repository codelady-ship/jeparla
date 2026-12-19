package az.jeparla.merchant;

import az.jeparla.common.dto.Decimal;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.clip.ClipProperties;
import az.jeparla.common.storage.ImageUrls;
import az.jeparla.merchant.dto.MerchantEvidencePhotoDto;
import az.jeparla.merchant.dto.MerchantImageDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.merchant.dto.MerchantProductRowDto;
import az.jeparla.merchant.dto.MerchantVariantDto;
import az.jeparla.merchant.dto.MerchantVideoDto;
import az.jeparla.product.Product;
import az.jeparla.product.ProductEvidencePhoto;
import az.jeparla.product.ProductImage;
import az.jeparla.product.ProductVariant;
import az.jeparla.product.ProductVideo;
import az.jeparla.product.dto.DimensionsDto;
import az.jeparla.product.dto.StoneDto;
import java.util.Comparator;
import org.springframework.stereotype.Component;

/** Entities of the merchant cabinet to DTOs; call inside the service transaction (lazy collections). */
@Component
class MerchantViews {

    /** Cover first; the loaded list keeps its database order until the next load, so sort again. */
    static final Comparator<ProductImage> IMAGE_ORDER = Comparator.comparingInt(ProductImage::getSortOrder)
            .thenComparing(ProductImage::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    private final ImageUrls imageUrls;
    private final ClipProperties clips;

    MerchantViews(ImageUrls imageUrls, ClipProperties clips) {
        this.imageUrls = imageUrls;
        this.clips = clips;
    }

    MerchantProductDto product(Product product) {
        return new MerchantProductDto(product.getId(), product.getSlug(), product.getStatus(), product.getReviewNote(),
                product.isHiddenBySeller(), product.getMaterialKind(), product.getAudience(),
                product.getCategory().getId(),
                LocalizedTextDto.of(product.getName()), LocalizedTextDto.of(product.getDescription()),
                product.getMetal(), product.getMaterial(), product.getNotPreciousConfirmedAt(),
                product.getExpertiseStatus(), product.getSubmittedAt(), product.getReviewRequestedAt(),
                product.getPublishedAt(), product.getUpdatedAt(),
                product.getImages().stream().sorted(IMAGE_ORDER).map(this::image).toList(),
                product.getVariants().stream().map(MerchantVariantDto::of).toList(),
                product.getStones().stream().map(StoneDto::of).toList(),
                product.getEvidencePhotos().stream().map(this::evidence).toList(),
                DimensionsDto.of(product), product.getKeyFeatures(),
                product.getCollections().stream().map(c -> c.getId()).sorted().toList(),
                product.getVideo().map(this::video).orElse(null));
    }

    MerchantEvidencePhotoDto evidence(ProductEvidencePhoto photo) {
        return new MerchantEvidencePhotoDto(photo.getId(), photo.getKind(), imageUrls.url(photo.getStorageKey()),
                photo.getWidth(), photo.getHeight(), photo.getContentType(), photo.getSizeBytes(), photo.getStatus(),
                photo.getCheckNote(), photo.getCheckedAt(), photo.getCreatedAt());
    }

    /** One list row; {@code aiReviewCount}: AI Studio results of the product that wait for approval (#316). */
    MerchantProductRowDto row(Product product, int aiReviewCount) {
        String cover = product.getImages().stream().min(IMAGE_ORDER)
                .map(image -> imageUrls.url(image.getStorageKey())).orElse(null);
        // The seller's own price, as the form and the quick edit show it: a campaign does not change it (#383).
        String priceFrom = product.getVariants().stream().map(ProductVariant::getSellerPrice)
                .min(Comparator.naturalOrder()).map(Decimal::of).orElse(null);
        return new MerchantProductRowDto(product.getId(), product.getSlug(), LocalizedTextDto.of(product.getName()),
                cover, product.getCategory().getId(), product.getStatus(), product.getMaterialKind(), priceFrom,
                product.getVariants().size(), null, product.getUpdatedAt(), product.getReviewNote(), aiReviewCount,
                product.getSubmittedAt(), product.getReviewRequestedAt());
    }

    MerchantVideoDto video(ProductVideo video) {
        return new MerchantVideoDto(imageUrls.url(video.storageKey()), video.contentType(), video.sizeBytes(),
                video.durationMs(), video.width(), video.height(), video.aiGenerated());
    }

    MerchantImageDto image(ProductImage image) {
        return new MerchantImageDto(image.getId(), imageUrls.url(image.getStorageKey()),
                LocalizedTextDto.of(image.getAlt()), image.getWidth(), image.getHeight(), image.getContentType(),
                image.getSizeBytes(), image.isAiGenerated(), image.getSortOrder(),
                clips.enabled() || image.getClipKey() != null ? image.getClipStatus() : null,
                imageUrls.url(image.getClipKey()));
    }
}
