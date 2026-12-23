package az.jeparla.clip;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Makes the clip of a product from local photos with the same code as the API, to look at the result:
 * {@code ./gradlew productClip --args="OUT.mp4 original.jpg studio.jpg model.jpg"} (one to three photos, shown in
 * this order). Needs ffmpeg on the PATH.
 */
public final class ProductClipCli {

    private ProductClipCli() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: ProductClipCli OUT.mp4 photo...");
            System.exit(2);
        }
        long started = System.nanoTime();
        List<BufferedImage> photos = new ArrayList<>();
        for (int i = 1; i < args.length; i++) {
            photos.add(ImageDecoder.decode(Files.readAllBytes(Path.of(args[i]))));
        }
        Path model = DepthEstimator.MODEL.ensure(Path.of("build", "models"));
        try (DepthEstimator estimator = new DepthEstimator(model, 2)) {
            byte[] clip = new ClipEncoder("ffmpeg", 2).encode(ProductClip.of(photos, estimator));
            Path target = Path.of(args[0]);
            Files.write(target, clip);
            System.out.printf("%s: %d KB, %d s%n", target, clip.length / 1024,
                    (System.nanoTime() - started) / 1_000_000_000);
        }
    }
}
