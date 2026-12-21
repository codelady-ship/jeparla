package az.jeparla.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import az.jeparla.admin.AuditService;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ObjectStorage;
import java.time.Clock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

/** The starter models without a database (#315, #498): the shipped photos, and when the library is left alone. */
class AiModelStarterLibraryTests {

    private final AiModelRepository models = mock(AiModelRepository.class);
    private final ObjectStorage storage = mock(ObjectStorage.class);

    @BeforeEach
    void saveReturnsTheModel() {
        when(models.save(any(AiModel.class))).thenAnswer(call -> {
            AiModel saved = mock(AiModel.class);
            when(saved.getId()).thenReturn(5L);
            return saved;
        });
    }

    private AiModelStarterLibrary library(boolean enabled) {
        return new AiModelStarterLibrary(models, storage, mock(AuditService.class), mock(JdbcTemplate.class),
                mock(PlatformTransactionManager.class), Clock.systemUTC(), enabled);
    }

    @Test
    void everyStarterHasAPortraitPhotoTheProviderAccepts() {
        assertThat(AiModelStarterLibrary.STARTERS).hasSize(10);
        for (AiModelStarterLibrary.Starter starter : AiModelStarterLibrary.STARTERS) {
            var info = ImageProbe.probe(AiModelStarterLibrary.photo(starter)).orElseThrow();
            assertThat(info.contentType()).isEqualTo("image/jpeg");
            assertThat(info.width()).isGreaterThanOrEqualTo(800);
            assertThat(info.height()).isGreaterThan(info.width());
        }
    }

    @Test
    void aLibraryWithEverySetIsLeftAlone() {
        when(models.count()).thenReturn(1L);
        when(models.existsByOrigin(AiModelStarterLibrary.SECOND_ORIGIN)).thenReturn(true);
        assertThat(library(true).fillIfEmpty()).isFalse();
        verify(models, never()).save(any());
        verifyNoInteractions(storage);
    }

    @Test
    void aUsedLibraryGetsOnlyTheSecondSet() {
        when(models.count()).thenReturn(3L);
        assertThat(library(true).fillIfEmpty()).isTrue();
        verify(models, times(7)).save(any());
        verify(models, never()).existsByOrigin(AiModelStarterLibrary.ORIGIN);
    }

    @Test
    void aStorageFailureRemovesTheCopiesAndIsTriedAgainUntilItWorks() {
        doNothing().doThrow(new IllegalStateException("storage down")).when(storage)
                .publishPrivate(anyString(), anyString());
        AiModelStarterLibrary library = library(true);
        assertThatThrownBy(library::fillIfEmpty).isInstanceOf(IllegalStateException.class);
        verify(storage, times(2)).delete(anyString());

        doThrow(new IllegalStateException("storage down")).when(storage).putPrivate(anyString(), any(), anyString());
        library.scheduled();
        doNothing().when(storage).putPrivate(anyString(), any(), anyString());
        doNothing().when(storage).publishPrivate(anyString(), anyString());
        library.scheduled();
        // One in the first, broken run and ten in the last one.
        verify(storage, times(11)).deletePrivate(anyString());
        // Done: a further run does not even look.
        library.scheduled();
        verify(models, times(3)).count();
    }

    @Test
    void offMeansOff() {
        library(false).scheduled();
        verifyNoInteractions(storage);
        verify(models, never()).count();
    }

    @Test
    void thePhotoIsStoredAsJpeg() {
        library(true).fillIfEmpty();
        verify(storage, times(10)).putPrivate(anyString(), any(), eq("image/jpeg"));
    }
}
