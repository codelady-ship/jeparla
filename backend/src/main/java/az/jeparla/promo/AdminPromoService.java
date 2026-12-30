package az.jeparla.promo;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.promo.dto.AdminPromoUseDto;
import az.jeparla.promo.dto.InfluencerDto;
import az.jeparla.promo.dto.InfluencerRequest;
import az.jeparla.promo.dto.PromoReportDto;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The admin's side: who bought where, the three-month report per store, and the influencers' codes. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminPromoService {

    static final int REPORT_MONTHS = 3;
    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");
    private static final int ATTEMPTS = 5;

    private final PromoStore promo;
    private final PromoPhoneTraces traces;
    private final AuditService audit;
    private final Clock clock;

    public AdminPromoService(PromoStore promo, PromoPhoneTraces traces, AuditService audit, Clock clock) {
        this.promo = promo;
        this.traces = traces;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageDto<AdminPromoUseDto> uses(int page, int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.page");
        }
        long total = promo.countUses();
        return new PageDto<>(promo.uses(size, (long) page * size), page, size, total,
                (int) ((total + size - 1) / size));
    }

    @Transactional(readOnly = true)
    public PromoReportDto report() {
        LocalDate to = LocalDate.now(clock.withZone(BAKU));
        LocalDate from = to.minusMonths(REPORT_MONTHS);
        return new PromoReportDto(from, to, promo.report(from, to, from.atStartOfDay(BAKU).toInstant()));
    }

    @Transactional(readOnly = true)
    public List<InfluencerDto> influencers() {
        return promo.influencers();
    }

    @Transactional
    public InfluencerDto addInfluencer(InfluencerRequest request) {
        for (int i = 0; i < ATTEMPTS; i++) {
            String code = PromoCodeText.influencer();
            if (promo.insertInfluencer(code, request.name().strip())) {
                InfluencerDto created = promo.influencer(code).orElseThrow();
                audit.record("PROMO_INFLUENCER_ADDED", AuditTargetType.CATALOG, created.id(), created.name(), null,
                        null);
                return created;
            }
        }
        throw new IllegalStateException("No free influencer code");
    }

    /** Somebody else used a code with this number and deleted the account: its owner may have one again (#696). */
    @Transactional
    public void releasePhone(String number) {
        String phone = PhoneNumbers.normalize(number);
        if (phone == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "promo.phone");
        }
        if (!traces.release(phone)) {
            throw promo.phoneTaken(phone) ? new ApiException(HttpStatus.CONFLICT, "promo.phone_in_account")
                    : new ApiException(HttpStatus.NOT_FOUND, "promo.phone_free");
        }
        // The number itself is not written down: nothing else of the deleted account is kept.
        audit.record("PROMO_PHONE_RELEASED", AuditTargetType.CATALOG, null, null, null, null);
    }

    @Transactional
    public InfluencerDto setActive(long id, boolean active) {
        if (!promo.setInfluencerActive(id, active)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "promo.influencer_unknown");
        }
        InfluencerDto changed = promo.influencer(id).orElseThrow();
        audit.record(active ? "PROMO_INFLUENCER_ON" : "PROMO_INFLUENCER_OFF", AuditTargetType.CATALOG, id,
                changed.name(), null, null);
        return changed;
    }
}
