package az.jeparla.common.storage;

import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * Checks a staged MP4 without reading it whole (#349). {@link VideoProbe} needs only two boxes: {@code ftyp} (the
 * brand) and {@code moov} (the index: duration, tracks, codecs, frame size). The frames ({@code mdat}) are most of
 * the file and are never read. The top-level boxes are walked by their 8 or 16 byte headers with ranged reads,
 * then {@code ftyp} and {@code moov} are read and given to {@link VideoProbe} together, so the codec and duration
 * checks are exactly those of a whole-file probe.
 *
 * <p>Memory per check is bounded by {@link #MAX_INDEX_BYTES}, not by the file size: concurrent publishes of 30 MB
 * videos cannot exhaust a small server. The index of a 60 second phone recording is a few hundred kilobytes; a
 * file whose index is larger than the limit, or which has none, is not accepted.
 */
public final class StagedMp4 {

    /** Largest {@code moov} box read into memory. */
    public static final int MAX_INDEX_BYTES = 4 * 1024 * 1024;
    /** {@code ftyp} is a brand and a short list of compatible brands. */
    static final int MAX_FTYP_BYTES = 4096;
    /** A camera or an encoder writes a handful of top-level boxes ({@code ftyp, free, mdat, moov, udta ...}). */
    static final int MAX_TOP_LEVEL_BOXES = 64;
    private static final int HEADER_BYTES = 16;

    private StagedMp4() {
    }

    /**
     * What {@link VideoProbe} says of the staged MP4 {@code key}; empty when it is not an MP4 whose index could be
     * read within {@link #MAX_INDEX_BYTES}.
     *
     * @throws StagedUploadChangedException when the staged object was replaced or removed
     */
    public static Optional<VideoInfo> probe(ObjectStorage storage, String key, StoredObject stored) {
        return index(storage, key, stored, MAX_INDEX_BYTES).flatMap(VideoProbe::probe);
    }

    /** {@code ftyp} followed by {@code moov}, as read from the staged file; empty when either is missing or too big. */
    static Optional<byte[]> index(ObjectStorage storage, String key, StoredObject stored, int maxIndexBytes) {
        long fileSize = stored.sizeBytes();
        byte[] ftyp = null;
        long offset = 0;
        for (int n = 0; n < MAX_TOP_LEVEL_BOXES && offset + 8 <= fileSize; n++) {
            byte[] header = storage.readStagedRange(key, stored, offset, HEADER_BYTES);
            if (header.length < 8) {
                return Optional.empty();
            }
            long size = u32(header, 0);
            String type = new String(header, 4, 4, StandardCharsets.US_ASCII);
            if (size == 1) {
                if (header.length < 16) {
                    return Optional.empty();
                }
                size = u64(header, 8);
                if (size < 16) {
                    return Optional.empty();
                }
            } else if (size == 0) {
                // The last box: it runs to the end of the file.
                size = fileSize - offset;
            } else if (size < 8) {
                return Optional.empty();
            }
            if (size > fileSize - offset) {
                return Optional.empty();
            }
            if (n == 0) {
                if (!type.equals("ftyp") || size > MAX_FTYP_BYTES) {
                    return Optional.empty();
                }
                ftyp = readBox(storage, key, stored, offset, (int) size);
                if (ftyp == null) {
                    return Optional.empty();
                }
            } else if (type.equals("moov")) {
                if (size > maxIndexBytes) {
                    return Optional.empty();
                }
                byte[] moov = readBox(storage, key, stored, offset, (int) size);
                if (moov == null) {
                    return Optional.empty();
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream(ftyp.length + moov.length);
                out.writeBytes(ftyp);
                out.writeBytes(moov);
                return Optional.of(out.toByteArray());
            }
            offset += size;
        }
        return Optional.empty();
    }

    /** The whole box, or null when the file ends first. */
    private static byte[] readBox(ObjectStorage storage, String key, StoredObject stored, long offset, int size) {
        byte[] box = storage.readStagedRange(key, stored, offset, size);
        return box.length == size ? box : null;
    }

    private static long u32(byte[] b, int i) {
        return (b[i] & 0xFFL) << 24 | (b[i + 1] & 0xFFL) << 16 | (b[i + 2] & 0xFFL) << 8 | (b[i + 3] & 0xFFL);
    }

    /** A 64-bit box size; negative (more than 2^63) is returned as 0, which the caller refuses. */
    private static long u64(byte[] b, int i) {
        long value = u32(b, i) << 32 | u32(b, i + 4);
        return value < 0 ? 0 : value;
    }
}
