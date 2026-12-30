package az.jeparla.skin;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

/**
 * Makes skin masks of local photos with the same code as the API, to look at the result:
 * {@code ./gradlew skinMask --args="OUT_DIR photo.jpg ..."}. Writes {@code <name>-skin.png} for each photo with skin.
 */
public final class SkinMaskCli {

    private SkinMaskCli() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 2) {
            System.err.println("Usage: SkinMaskCli OUT_DIR photo...");
            System.exit(2);
        }
        Path out = Files.createDirectories(Path.of(args[0]));
        try (SkinModels models = SkinModels.load(Path.of("build", "models"), 1)) {
            for (int i = 1; i < args.length; i++) {
                Path photo = Path.of(args[i]);
                long started = System.nanoTime();
                Optional<byte[]> mask = SkinMask.of(Files.readAllBytes(photo), models);
                long ms = (System.nanoTime() - started) / 1_000_000;
                if (mask.isPresent()) {
                    String name = photo.getFileName().toString().replaceFirst("\\.[^.]+$", "");
                    Files.write(out.resolve(name + "-skin.png"), mask.get());
                }
                System.out.printf("%s: %s, %d ms%n", photo.getFileName(),
                        mask.map(m -> m.length / 1024 + " KB").orElse("no skin"), ms);
            }
        }
    }
}
