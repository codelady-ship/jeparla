package az.jeparla.merchant;

import az.jeparla.intake.IntakeProperties;
import az.jeparla.intake.IntakeService;
import az.jeparla.intake.IntakeStore;
import az.jeparla.intake.IntakeStore.Waiting;
import az.jeparla.merchant.dto.MerchantIntakeDto;
import az.jeparla.merchant.dto.MerchantIntakeDto.SpeedUpDto;
import az.jeparla.notification.SupportProperties;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The seller's view of the catalog intake: the real times of their own uploads. */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantIntakeService {

    private final MerchantStores merchantStores;
    private final IntakeStore intake;
    private final SupportProperties support;
    private final Clock clock;
    private final IntakeProperties properties;

    public MerchantIntakeService(MerchantStores merchantStores, IntakeStore intake, SupportProperties support,
            Clock clock, IntakeProperties properties) {
        this.properties = properties;
        this.merchantStores = merchantStores;
        this.intake = intake;
        this.support = support;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public MerchantIntakeDto get() {
        long storeId = merchantStores.own().getId();
        long photoCount = intake.originalPhotos(storeId);
        Optional<Waiting> found = intake.waiting(storeId);
        if (found.isEmpty()) {
            return new MerchantIntakeDto(photoCount, 0, 0, null, null, false, null);
        }
        Waiting waiting = found.get();
        Instant readyBy = waiting.since().plus(properties.deadline());
        SpeedUpDto speedUp = support.phone().isEmpty() || !intake.photoNoticeSent(storeId) ? null
                : new SpeedUpDto(support.phone(), support.phoneDisplay(), IntakeService.SPEED_UP_TEXT);
        return new MerchantIntakeDto(photoCount, waiting.photos(), waiting.products(), waiting.since(), readyBy,
                clock.instant().isAfter(readyBy), speedUp);
    }
}
