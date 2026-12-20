package az.jeparla.clip;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import az.jeparla.common.onnx.ImageDecoder;
import az.jeparla.common.onnx.OnnxModelFile;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Map;

/**
 * How near each part of a photo is, estimated by Depth Anything V2 Small (Apache-2.0) on the API's own CPU. The
 * model only measures the photo: it draws nothing, so the item keeps its shape, colour and stones.
 */
public final class DepthEstimator implements AutoCloseable {

    /** ONNX export pinned to a commit and checked by SHA-256 (99 MB, downloaded on first use). */
    public static final OnnxModelFile MODEL = new OnnxModelFile("depth-anything-v2-small.onnx",
            "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/"
                    + "4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx",
            "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c", 120_000_000L);

    /** Input size, 4:5 like the clip; the model needs multiples of 14. */
    private static final int WIDTH = 504;
    private static final int HEIGHT = 630;
    private static final float[] MEAN = {0.485f, 0.456f, 0.406f};
    private static final float[] STD = {0.229f, 0.224f, 0.225f};

    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession session;
    private final String inputName;

    public DepthEstimator(Path file, int threads) throws IOException {
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(Math.max(1, threads));
            options.setInterOpNumThreads(1);
            options.setCPUArenaAllocator(false);
            this.session = env.createSession(file.toString(), options);
            this.inputName = session.getInputNames().iterator().next();
        } catch (OrtException e) {
            throw new IOException("Could not load the depth model", e);
        }
    }

    /** A depth map of a 4:5 photo, 0 (far) to 1 (near). */
    public synchronized ClipRenderer.Plane depth(BufferedImage photo) throws IOException {
        int[] rgb = ImageDecoder.resize(photo, WIDTH, HEIGHT).getRGB(0, 0, WIDTH, HEIGHT, null, 0, WIDTH);
        int plane = rgb.length;
        float[] chw = new float[3 * plane];
        for (int i = 0; i < plane; i++) {
            for (int c = 0; c < 3; c++) {
                chw[c * plane + i] = (((rgb[i] >> (16 - 8 * c)) & 0xFF) / 255f - MEAN[c]) / STD[c];
            }
        }
        try (OnnxTensor input = OnnxTensor.createTensor(env, FloatBuffer.wrap(chw), new long[] {1, 3, HEIGHT, WIDTH});
                OrtSession.Result result = session.run(Map.of(inputName, input))) {
            OnnxTensor out = (OnnxTensor) result.get(0);
            long[] shape = out.getInfo().getShape();
            int h = (int) shape[shape.length - 2];
            int w = (int) shape[shape.length - 1];
            float[] depth = new float[w * h];
            out.getFloatBuffer().get(depth);
            return new ClipRenderer.Plane(w, h, stretch(depth));
        } catch (OrtException e) {
            throw new IOException("The depth model failed", e);
        }
    }

    /** Scales to 0..1 between the 2nd and 98th percentile. */
    private static float[] stretch(float[] depth) {
        float[] sorted = depth.clone();
        Arrays.sort(sorted);
        float lo = sorted[(int) (sorted.length * 0.02)];
        float range = Math.max(sorted[(int) (sorted.length * 0.98)] - lo, 1e-6f);
        for (int i = 0; i < depth.length; i++) {
            depth[i] = Math.clamp((depth[i] - lo) / range, 0f, 1f);
        }
        return depth;
    }

    @Override
    public void close() {
        try {
            session.close();
        } catch (OrtException e) {
            // Closing at shutdown; nothing to do.
        }
    }
}
