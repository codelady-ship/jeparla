package az.jeparla.interest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import az.jeparla.common.error.ApiException;
import az.jeparla.common.storage.ImageUrls;
import az.jeparla.store.StoreRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

/** Window and validation of the interest panel without a database (#359). */
class InterestServiceTests {

    // 22:30 UTC on 12 December is already 13 December in Baku (UTC+4).
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-12T22:30:00Z"), ZoneOffset.UTC);

    private final InterestQueries queries = mock(InterestQueries.class);
    private final StoreRepository stores = mock(StoreRepository.class);
    private final InterestService service = new InterestService(queries, stores, mock(ImageUrls.class), CLOCK);

    @BeforeEach
    void signIn() {
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated("42",
                null, List.of(new SimpleGrantedAuthority("ROLE_MERCHANT"))));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void daysOutsideOneToThreeHundredSixtyFiveAreRejected() {
        for (int days : new int[] {0, -1, 366}) {
            assertThatThrownBy(() -> service.mine(days)).isInstanceOf(ApiException.class)
                    .hasMessageContaining("interest.days");
            assertThatThrownBy(() -> service.all(days, null, 0, 20)).isInstanceOf(ApiException.class)
                    .hasMessageContaining("interest.days");
        }
        verify(queries, never()).rows(any(), any(), any(), anyInt(), anyLong());
    }

    @Test
    void badPagingIsRejected() {
        assertThatThrownBy(() -> service.all(30, null, -1, 20)).hasMessageContaining("admin.page");
        assertThatThrownBy(() -> service.all(30, null, 0, 0)).hasMessageContaining("admin.page");
        assertThatThrownBy(() -> service.all(30, null, 0, 101)).hasMessageContaining("admin.page");
    }

    @Test
    void aSellerWithoutAStoreGetsNotFound() {
        when(stores.findByOwnerId(42L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.mine(30)).hasMessageContaining("merchant.no_store");
    }

    @Test
    void theWindowEndsTodayInBaku() {
        when(queries.rows(any(), any(), any(), anyInt(), anyLong())).thenReturn(List.of());
        assertThat(service.all(1, null, 0, 20).totalElements()).isZero();
        // One day: today in Baku, from its midnight (20:00 UTC the day before).
        verify(queries).rows(eq(Instant.parse("2026-12-12T20:00:00Z")), eq(LocalDate.parse("2026-12-13")), eq(null),
                eq(20), eq(0L));
        service.all(30, 5L, 2, 10);
        verify(queries).rows(eq(Instant.parse("2026-11-13T20:00:00Z")), eq(LocalDate.parse("2026-11-14")), eq(5L),
                eq(10), eq(20L));
    }
}
