package az.jeparla.contact;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.contact.dto.AdminPromptDto;
import az.jeparla.contact.dto.StorePromptDto;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What buyers of the own store ask and the store's ready replies (#361). */
@Service
public class StoreReplyService {

    static final int DAYS = 30;
    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private final ContactPromptStore prompts;
    private final StoreRepository stores;
    private final Clock clock;

    public StoreReplyService(ContactPromptStore prompts, StoreRepository stores, Clock clock) {
        this.prompts = prompts;
        this.stores = stores;
        this.clock = clock;
    }

    /** Shown questions with the counters of the last {@value #DAYS} days, the most asked first. */
    @Transactional(readOnly = true)
    public List<StorePromptDto> list() {
        long storeId = ownStore().getId();
        LocalDate from = LocalDate.ofInstant(clock.instant(), BAKU).minusDays(DAYS - 1);
        Map<Long, List<ContactPromptStore.Counted>> counted = prompts.counted(storeId, from).stream()
                .collect(Collectors.groupingBy(ContactPromptStore.Counted::promptId));
        Map<Long, String> replies = prompts.replies(storeId);
        return prompts.all().stream().filter(AdminPromptDto::active).map(prompt -> {
            List<ContactPromptStore.Counted> answers = counted.getOrDefault(prompt.id(), List.of());
            return new StorePromptDto(prompt.id(), prompt.title(),
                    answers.stream().mapToLong(ContactPromptStore.Counted::clicks).sum(),
                    answers.stream().map(a -> new StorePromptDto.Answer(a.label(), a.clicks())).toList(),
                    prompt.reply(), replies.get(prompt.id()));
        }).sorted(Comparator.comparingLong(StorePromptDto::clicks).reversed()).toList();
    }

    /** Saves the store's own reply; an empty one brings the suggestion back. */
    @Transactional
    public void save(long promptId, String reply) {
        Store store = ownStore();
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
        if (reply.isBlank()) {
            prompts.deleteReply(store.getId(), promptId);
        } else if (!prompts.saveReply(store.getId(), promptId, reply.strip())) {
            throw ApiException.notFound();
        }
    }

    private Store ownStore() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }
}
