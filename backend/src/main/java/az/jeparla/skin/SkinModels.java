package az.jeparla.skin;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import az.jeparla.common.onnx.OnnxModelFile;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.nio.file.Path;
import java.util.Map;

/**
 * The two Google MediaPipe models (Apache-2.0, docs/credits.md) behind a skin mask. Both only measure the photo. Used
 * by one thread; memory goes back to the system after each run.
 */
public final class SkinModels implements AutoCloseable {

    /** Selfie Multiclass 256x256: background, hair, body skin, face skin, clothes, others (jewellery). 16 MB. */
    public static final OnnxModelFile PERSON = new OnnxModelFile("selfie-multiclass-256.onnx",
            "https://huggingface.co/senty-au/selfie_multiclass_256x256-ONNX/resolve/"
                    + "6db8421a7150ac20558f2c24675078eb3a1a04d0/onnx/model.onnx",
            "35ec1ecd9ee7f85073c99c00020b7f6751b69506eeacf683bc8665f6117f85b0", 20_000_000L);

    /** Face Landmarker: 478 points of one face, for the outlines of the eyes and lips. 5 MB. */
    public static final OnnxModelFile FACE = new OnnxModelFile("face-landmarks-478.onnx",
            "https://huggingface.co/senty-au/face_landmarks_detector-ONNX/resolve/"
                    + "337d58218b5b1cc597ca3c67360880b920f6ce7b/onnx/model.onnx",
            "7d6e82dee82a1dca5fbddb282b3cc74571833a530de317fc22ae325c3358beeb", 10_000_000L);

    /** Side of the square input of both models. */
    static final int SIZE = 256;
    static final int CLASSES = 6;
    static final int POINTS = 478;

    /** @param present how sure the model is that there is a face, 0..1; {@code points} are x, y pairs of the crop */
    record Face(float present, float[] points) {
    }

    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession person;
    private final OrtSession face;

    public SkinModels(Path personFile, Path faceFile, int threads) throws IOException {
        this.person = open(personFile, threads);
        try {
            this.face = open(faceFile, threads);
        } catch (IOException e) {
            close(person);
            throw e;
        }
    }

    /** Downloads (once) and opens both models. */
    public static SkinModels load(Path directory, int threads) throws IOException {
        return new SkinModels(PERSON.ensure(directory), FACE.ensure(directory), threads);
    }

    private OrtSession open(Path file, int threads) throws IOException {
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(Math.max(1, threads));
            options.setInterOpNumThreads(1);
            options.setCPUArenaAllocator(false);
            return env.createSession(file.toString(), options);
        } catch (OrtException e) {
            throw new IOException("Could not load the model " + file.getFileName(), e);
        }
    }

    /** Probability of each class for each pixel of a 256 x 256 RGB picture (0..1, interleaved). */
    float[] classes(float[] rgb) throws IOException {
        try (OnnxTensor input = input(rgb);
                OrtSession.Result result = person.run(Map.of(person.getInputNames().iterator().next(), input))) {
            float[] out = new float[SIZE * SIZE * CLASSES];
            ((OnnxTensor) result.get(0)).getFloatBuffer().get(out);
            for (int p = 0; p < out.length; p += CLASSES) {
                softmax(out, p);
            }
            return out;
        } catch (OrtException e) {
            throw new IOException("The person model failed", e);
        }
    }

    private static void softmax(float[] v, int from) {
        float max = Float.NEGATIVE_INFINITY;
        for (int k = 0; k < CLASSES; k++) {
            max = Math.max(max, v[from + k]);
        }
        float sum = 0;
        for (int k = 0; k < CLASSES; k++) {
            v[from + k] = (float) Math.exp(v[from + k] - max);
            sum += v[from + k];
        }
        for (int k = 0; k < CLASSES; k++) {
            v[from + k] /= sum;
        }
    }

    /** The face in a 256 x 256 RGB crop around it. */
    Face face(float[] rgb) throws IOException {
        try (OnnxTensor input = input(rgb);
                OrtSession.Result result = face.run(Map.of(face.getInputNames().iterator().next(), input))) {
            FloatBuffer landmarks = ((OnnxTensor) result.get(0)).getFloatBuffer();
            float[] points = new float[2 * POINTS];
            for (int i = 0; i < POINTS; i++) {
                points[2 * i] = landmarks.get(3 * i);
                points[2 * i + 1] = landmarks.get(3 * i + 1);
            }
            float logit = ((OnnxTensor) result.get(1)).getFloatBuffer().get(0);
            return new Face((float) (1 / (1 + Math.exp(-logit))), points);
        } catch (OrtException e) {
            throw new IOException("The face model failed", e);
        }
    }

    private OnnxTensor input(float[] rgb) throws OrtException {
        return OnnxTensor.createTensor(env, FloatBuffer.wrap(rgb), new long[] {1, SIZE, SIZE, 3});
    }

    @Override
    public void close() {
        close(person);
        close(face);
    }

    private static void close(OrtSession session) {
        try {
            session.close();
        } catch (OrtException e) {
            // Nothing is left to release.
        }
    }
}
