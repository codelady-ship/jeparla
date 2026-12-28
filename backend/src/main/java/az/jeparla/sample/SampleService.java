package az.jeparla.sample;

import az.jeparla.auth.PhoneNumbers;
import az.jeparla.auth.User;
import az.jeparla.auth.UserRepository;
import az.jeparla.common.error.ApiException;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.dto.SampleInviteDto;
import az.jeparla.sample.dto.SamplePublicRequest;
import az.jeparla.sample.dto.SampleStoreDto;
import java.time.Clock;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The public side of the sample store pages (#646): the pages, requests about them, and what a link opens. */
@Service
public class SampleService {

    /** Where the admins see the pages, their requests and who took them over. */
    public static final String ADMIN_LINK = "/admin/stores/samples";

    /** Open "this is my store" requests of one page; more would only be noise. */
    private static final int MAX_OWNER_REQUESTS = 20;
    /** Far above it and counted apart: made-up requests must not keep a store from asking for its page to go. */
    private static final int MAX_REMOVAL_REQUESTS = 500;

    private final SampleStores samples;
    private final SampleViews views;
    private final SampleLinks links;
    private final UserRepository users;
    private final NotificationService notifications;
    private final Clock clock;

    public SampleService(SampleStores samples, SampleViews views, SampleLinks links, UserRepository users,
            NotificationService notifications, Clock clock) {
        this.samples = samples;
        this.views = views;
        this.links = links;
        this.users = users;
        this.notifications = notifications;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<SampleStoreDto> list() {
        return samples.publicPages().stream().map(views::page).toList();
    }

    @Transactional(readOnly = true)
    public SampleStoreDto bySlug(String slug) {
        return views.page(samples.publicPage(slug).orElseThrow(ApiException::notFound));
    }

    /** Prepared products an approved store has not finished yet; none for any other address. */
    @Transactional(readOnly = true)
    public List<SampleStoreDto.Product> waiting(String slug) {
        return samples.approvedPage(slug).map(views::waiting).orElse(List.of());
    }

    /** Keeps the request for the admins and tells them. The same number asking for the same again changes nothing. */
    @Transactional
    public void request(String slug, SamplePublicRequest request) {
        long id = samples.publicPage(slug).orElseThrow(ApiException::notFound).id();
        StoreRow page = samples.lock(id).orElseThrow(ApiException::notFound);
        String phone = PhoneNumbers.normalize(request.phone());
        if (samples.hasRequest(id, request.kind(), phone)) {
            return;
        }
        int limit = request.kind() == SampleRequestKind.REMOVE ? MAX_REMOVAL_REQUESTS : MAX_OWNER_REQUESTS;
        if (samples.countRequests(id, request.kind()) >= limit) {
            throw new ApiException(HttpStatus.CONFLICT, "sample.requests_full");
        }
        String note = request.note() == null || request.note().isBlank() ? null
                : request.note().replace("\0", "").strip();
        samples.insertRequest(id, request.kind(), phone, note, clock.instant());
        tellAdmins(request.kind() == SampleRequestKind.OWNER ? NotificationKind.SAMPLE_OWNER_REQUESTED
                : NotificationKind.SAMPLE_REMOVAL_REQUESTED, page.data().name());
    }

    /** What the chat starts with; 404 {@code sample.link_invalid} for a used, expired, revoked or unknown link. */
    @Transactional(readOnly = true)
    public SampleInviteDto invite(String token) {
        StoreRow row = links.find(token)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "sample.link_invalid"));
        return new SampleInviteDto(row.data().slug(), row.data().name(), row.data().kind(), row.data().city(),
                row.data().address(), masked(row.data().whatsapp()), samples.handedByLink(row));
    }

    /** "+994 50 *** ** 33": enough for the store to know its number, not for a stranger with the link to type it. */
    private static String masked(String phone) {
        return phone == null ? null : "+994 " + phone.substring(4, 6) + " *** ** " + phone.substring(phone.length() - 2);
    }

    /** In-app only: the text names the page, the numbers stay in the admin panel. */
    public void tellAdmins(NotificationKind kind, String storeName) {
        for (User admin : users.findActiveAdmins()) {
            notifications.notify(admin, kind, locale -> new Object[] {storeName}, null, ADMIN_LINK, false);
        }
    }
}
