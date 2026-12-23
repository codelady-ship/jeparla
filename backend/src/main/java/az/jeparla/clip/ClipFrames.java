package az.jeparla.clip;

import java.io.IOException;

/** The pictures of a clip in order: {@link ClipRenderer#FRAMES} frames of the size and rate of {@link ClipRenderer}. */
@FunctionalInterface
interface ClipFrames {
    void render(ClipRenderer.FrameSink sink) throws IOException;
}
