package az.jeparla.common.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import az.jeparla.support.FakeObjectStorage;
import az.jeparla.support.TestVideos;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

/** The check of a staged post video (#349) reads the index of the MP4, never its frames. */
class StagedMp4Tests {

    private static final String KEY = "posts/1/0b8f3c52-6c36-4c0e-9a51-2f8f0c3a8d11.mp4";
    /** Frames of a few megabytes: what must never be read. */
    private static final int FRAMES = 3 * 1024 * 1024;

    /** Remembers how much each ranged read asked for. */
    private static final class CountingStorage extends FakeObjectStorage {
        long total;
        int largest;

        @Override
        public byte[] readStagedRange(String key, StoredObject checked, long offset, int maxBytes) {
            byte[] bytes = super.readStagedRange(key, checked, offset, maxBytes);
            total += bytes.length;
            largest = Math.max(largest, bytes.length);
            return bytes;
        }
    }

    private final CountingStorage storage = new CountingStorage();

    private StoredObject stage(byte[] file) {
        storage.put(KEY, file, "video/mp4");
        return storage.headStaged(KEY).orElseThrow();
    }

    @Test
    void aPhoneRecordingWithItsIndexAfterTheFramesIsCheckedWithoutReadingTheFrames() {
        byte[] file = withFrames(TestVideos.mp4("mp42", "avc1", 30_500, 1080, 1920, false), FRAMES, true);
        StoredObject stored = stage(file);

        assertThat(StagedMp4.probe(storage, KEY, stored)).contains(new VideoInfo("video/mp4", 30_500, 1080, 1920))
                .isEqualTo(VideoProbe.probe(file));
        assertThat(storage.total).isLessThan(16 * 1024);
        assertThat(storage.largest).isLessThan(16 * 1024);
    }

    @Test
    void anIndexBeforeTheFramesIsFoundAtOnce() {
        byte[] file = withFrames(TestVideos.mp4(15_000, 720, 1280), FRAMES, false);
        assertThat(StagedMp4.probe(storage, KEY, stage(file))).contains(new VideoInfo("video/mp4", 15_000, 720, 1280));
        assertThat(storage.total).isLessThan(16 * 1024);
    }

    @Test
    void framesWithA64BitSizeAreSkipped() {
        byte[] video = TestVideos.mp4(20_000, 1080, 1920);
        int ftyp = (int) u32(video, 0);
        int moov = (int) u32(video, ftyp);
        byte[] frames = new byte[1024];
        byte[] mdat = concat(u32Bytes(1), ascii("mdat"), ByteBuffer.allocate(8).putLong(16L + frames.length).array(),
                frames);
        byte[] file = concat(Arrays.copyOfRange(video, 0, ftyp), mdat, Arrays.copyOfRange(video, ftyp, ftyp + moov));
        assertThat(StagedMp4.probe(storage, KEY, stage(file))).contains(new VideoInfo("video/mp4", 20_000, 1080, 1920));
    }

    @Test
    void theCodecAndBrandChecksAreThoseOfTheWholeFileProbe() {
        assertThat(StagedMp4.probe(storage, KEY,
                stage(withFrames(TestVideos.mp4("isom", "hvc1", 20_000, 1080, 1920, false), 1024, true)))).isEmpty();
        assertThat(StagedMp4.probe(storage, KEY,
                stage(withFrames(TestVideos.mp4("qt  ", "avc1", 20_000, 1080, 1920, false), 1024, true)))).isEmpty();
    }

    @Test
    void anIndexLargerThanTheLimitIsNotRead() {
        byte[] file = withFrames(TestVideos.mp4(20_000, 1080, 1920), 1024, true);
        StoredObject stored = stage(file);
        assertThat(StagedMp4.index(storage, KEY, stored, 64)).isEmpty();
        assertThat(storage.largest).isLessThanOrEqualTo(64);
        assertThat(StagedMp4.index(storage, KEY, stored, StagedMp4.MAX_INDEX_BYTES)).isPresent();
    }

    @Test
    void otherFilesAreNotAccepted() {
        // No index: a file cut after the frames.
        byte[] video = TestVideos.mp4(20_000, 1080, 1920);
        int ftyp = (int) u32(video, 0);
        byte[] noIndex = concat(Arrays.copyOfRange(video, 0, ftyp), box("mdat", new byte[256]));
        assertThat(StagedMp4.probe(storage, KEY, stage(noIndex))).isEmpty();
        // A box that claims more than the file holds.
        byte[] truncated = Arrays.copyOf(withFrames(video, 1024, true), ftyp + 512);
        assertThat(StagedMp4.probe(storage, KEY, stage(truncated))).isEmpty();
        // Not an MP4 at all.
        assertThat(StagedMp4.probe(storage, KEY, stage(TestVideos.webm(20_000, 1080, 1920)))).isEmpty();
        assertThat(StagedMp4.probe(storage, KEY, stage(new byte[4]))).isEmpty();
    }

    @Test
    void aFileReplacedAfterTheCheckIsAChange() {
        StoredObject stored = stage(TestVideos.mp4(20_000, 1080, 1920));
        storage.put(KEY, TestVideos.mp4(21_000, 1080, 1920), "video/mp4");
        assertThatThrownBy(() -> StagedMp4.probe(storage, KEY, stored))
                .isInstanceOf(StagedUploadChangedException.class);
    }

    // ------------------------------------------------------------------ helpers

    /** {@code ftyp}, then the frames and the index in the order a phone ({@code moovLast}) or an encoder writes. */
    private static byte[] withFrames(byte[] fastStart, int frames, boolean moovLast) {
        int ftyp = (int) u32(fastStart, 0);
        int moov = (int) u32(fastStart, ftyp);
        byte[] head = Arrays.copyOfRange(fastStart, 0, ftyp);
        byte[] index = Arrays.copyOfRange(fastStart, ftyp, ftyp + moov);
        byte[] mdat = box("mdat", new byte[frames]);
        return moovLast ? concat(head, mdat, index) : concat(head, index, mdat);
    }

    private static byte[] box(String type, byte[] body) {
        return concat(u32Bytes(8L + body.length), ascii(type), body);
    }

    private static long u32(byte[] b, int i) {
        return ByteBuffer.wrap(b, i, 4).getInt() & 0xFFFFFFFFL;
    }

    private static byte[] u32Bytes(long value) {
        return ByteBuffer.allocate(4).putInt((int) value).array();
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }
}
