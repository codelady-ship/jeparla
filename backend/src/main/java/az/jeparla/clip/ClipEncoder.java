package az.jeparla.clip;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Turns rendered frames into an MP4 (H.264, no sound) with the {@code ffmpeg} program of the image. Only raw frames
 * go in; a seller's file never reaches ffmpeg.
 */
public final class ClipEncoder {

    /** Buyers go first: on Linux the program gets only the CPU time nobody else wants (#424). */
    private static final List<String> POLITE =
            Files.isExecutable(Path.of("/usr/bin/nice")) ? List.of("/usr/bin/nice", "-n", "19") : List.of();

    private final String ffmpeg;
    private final int threads;

    public ClipEncoder(String ffmpeg, int threads) {
        this.ffmpeg = ffmpeg;
        this.threads = Math.max(1, threads);
    }

    /** Whether the program is there and starts. */
    public boolean available() {
        try {
            Process process = new ProcessBuilder(ffmpeg, "-version").redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            if (!process.waitFor(20, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                return false;
            }
            return process.exitValue() == 0;
        } catch (IOException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    byte[] encode(ClipFrames frames) throws IOException {
        Path file = Files.createTempFile("clip", ".mp4");
        Path log = Files.createTempFile("clip", ".log");
        Process process = null;
        try {
            List<String> command = new ArrayList<>(POLITE);
            command.addAll(List.of(ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
                    "-s", ClipRenderer.WIDTH + "x" + ClipRenderer.HEIGHT, "-r", String.valueOf(ClipRenderer.FPS),
                    "-i", "-", "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709",
                    "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:v",
                    "libx264", "-preset", "medium", "-crf", "21", "-maxrate", "3500k",
                    "-bufsize", "7000k", "-threads", String.valueOf(threads), "-pix_fmt", "yuv420p", "-movflags",
                    "+faststart", file.toString()));
            process = new ProcessBuilder(command)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD).redirectError(log.toFile()).start();
            try (OutputStream in = new BufferedOutputStream(process.getOutputStream(), 1 << 16)) {
                frames.render(in::write);
            }
            if (!process.waitFor(2, TimeUnit.MINUTES) || process.exitValue() != 0) {
                throw new IOException("ffmpeg failed: " + Files.readString(log).strip());
            }
            return Files.readAllBytes(file);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Encoding was interrupted", e);
        } finally {
            if (process != null) {
                process.destroyForcibly();
            }
            Files.deleteIfExists(file);
            Files.deleteIfExists(log);
        }
    }
}
