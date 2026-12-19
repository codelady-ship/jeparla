package az.jeparla.clip;

import az.jeparla.common.onnx.ImageDecoder;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Makes the clip of local photos with the same code as the API, to look at the result:
 * {@code ./gradlew productClip --args="OUT_DIR photo.jpg ..."}. Needs ffmpeg on the PATH.
 */
public final class ProductClipCli {

    private ProductClipCli() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: ProductClipCli OUT_DIR photo...");
            System.exit(2);
        }
        Path out = Files.createDirectories(Path.of(args[0]));
        Path model = DepthEstimator.MODEL.ensure(Path.of("build", "models"));
        try (DepthEstimator estimator = new DepthEstimator(model, 2)) {
            for (int i = 1; i < args.length; i++) {
                long started = System.nanoTime();
                Path photo = Path.of(args[i]);
                BufferedImage image = ClipRenderer.crop(ImageDecoder.decode(Files.readAllBytes(photo)));
                ClipRenderer renderer = new ClipRenderer(image, estimator.depth(image));
                Path target = out.resolve(photo.getFileName().toString().replaceAll("\\.[A-Za-z]+$", "") + ".mp4");
                byte[] clip = new ClipEncoder("ffmpeg", 2).encode(renderer);
                Files.write(target, clip);
                System.out.printf("%s: %d KB, %d s%n", target, clip.length / 1024,
                        (System.nanoTime() - started) / 1_000_000_000);
            }
        }
    }
}
