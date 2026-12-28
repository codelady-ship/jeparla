package az.jeparla.notification.dto;

import az.jeparla.notification.Notification;
import az.jeparla.notification.NotificationKind;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * One in-app notification (#138); {@code readAt} is null while unread.
 *
 * @param storeId the store an admin notice is about (#633), or null
 * @param count   how many events of the same kind and store it stands for
 * @param handled an admin notice about a decision: whether it was made; null for every other notice
 */
@Schema(name = "Notification", requiredProperties = {"id", "kind", "language", "title", "body", "createdAt", "count"})
public record NotificationDto(long id, NotificationKind kind, String language, String title, String body,
        String link, Instant createdAt, Instant readAt, Long storeId, int count, Boolean handled) {

    public static NotificationDto of(Notification notification) {
        return new NotificationDto(notification.getId(), notification.getKind(), notification.getLanguage().code(),
                notification.getTitle(), notification.getBody(), notification.getLink(), notification.getCreatedAt(),
                notification.getReadAt(), notification.getStoreId(), notification.getItemCount(), null);
    }

    public NotificationDto handled(boolean done) {
        return new NotificationDto(id, kind, language, title, body, link, createdAt, readAt, storeId, count, done);
    }
}
