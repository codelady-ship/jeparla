package az.jeparla.clip;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * The 15 second clip of a product (#516): its photos one after another in equal parts, each filmed by
 * {@link ClipRenderer}, melting into each other. The first photo is shown moving in, the last one pulling back;
 * with three photos (original, studio, on-model) the one in between is the close shot. One photo fills the clip.
 */
public final class ProductClip implements ClipFrames {

    /** Half a second of both photos. */
    private static final int FADE = ClipRenderer.FPS / 2;

    private final List<ClipRenderer> photos;
    private final int part;

    public ProductClip(List<ClipRenderer> photos) {
        if (photos.isEmpty()) {
            throw new IllegalArgumentException("A clip needs a photo");
        }
        this.photos = List.copyOf(photos);
        this.part = ClipRenderer.FRAMES / photos.size();
    }

    /** Films {@code photos} (files) in this order. Only one is held in memory at its full size at a time. */
    static ProductClip of(List<byte[]> photos, DepthEstimator estimator) throws IOException {
        List<ClipRenderer> renderers = new ArrayList<>();
        for (byte[] photo : photos) {
            BufferedImage image = ClipRenderer.crop(ImageDecoder.decode(photo));
            renderers.add(new ClipRenderer(image, estimator.depth(image)));
        }
        return new ProductClip(renderers);
    }

    @Override
    public void render(ClipRenderer.FrameSink sink) throws IOException {
        byte[] out = new byte[ClipRenderer.WIDTH * ClipRenderer.HEIGHT * 3];
        byte[] next = new byte[out.length];
        for (int n = 0; n < ClipRenderer.FRAMES; n++) {
            frame(n, out, next);
            sink.accept(out);
        }
    }

    /** Renders frame {@code n} into {@code out}; {@code spare} is overwritten. */
    void frame(int n, byte[] out, byte[] spare) {
        int i = Math.min(n / part, photos.size() - 1);
        int into = n - i * part;
        photos.get(i).frame(shot(i, n), out);
        if (i > 0 && into < FADE) {
            // The photo before stays half a second longer, under the new one.
            photos.get(i - 1).frame(shot(i - 1, n), spare);
            float mix = (float) into / FADE;
            for (int b = 0; b < out.length; b++) {
                out[b] = (byte) Math.round((spare[b] & 0xFF) * (1 - mix) + (out[b] & 0xFF) * mix);
            }
        }
    }

    /**
     * Which moment of photo {@code i}'s own 15 seconds is shown at frame {@code n}: the same one, so the camera
     * moves on through its three shots while the photo changes. A photo in the middle starts with its close shot
     * half a second early, before that shot melts into the last one.
     */
    private int shot(int i, int n) {
        boolean middle = i > 0 && i < photos.size() - 1;
        return middle ? n - FADE : n;
    }
}
