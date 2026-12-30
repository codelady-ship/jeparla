package az.jeparla.merchant;

import az.jeparla.common.error.ApiException;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;

/**
 * Reads a catalog PDF in a process of its own (#695, {@link PdfWorker}), one at a time ({@link PdfLimits#alone}). The
 * limits of {@link PdfLimits} still hold in there; this is for the file they do not know: when the process runs out of
 * memory or time it ends, and the sender hears that the PDF could not be read.
 */
public final class PdfProcess {

    private static final Logger log = LoggerFactory.getLogger(PdfProcess.class);

    /** The largest picture that is read needs about 300 MB of it. */
    static final String MEMORY = "768m";
    /** {@link PdfLimits#MAX_TIME} and the start of the process. */
    static final Duration MAX_TIME = PdfLimits.MAX_TIME.plusSeconds(5);
    private static final String LAUNCHER = "org.springframework.boot.loader.launch.PropertiesLauncher";
    private static final Set<String> CODES = Set.of("merchant.pdf_invalid", "merchant.pdf_encrypted",
            "merchant.pdf_pages");

    interface Answer<T> {
        T read(DataInputStream in) throws IOException, PdfWorker.Refusal;
    }

    private PdfProcess() {
    }

    /** @throws ApiException 400 when the file cannot be read, is encrypted or has too many pages */
    static CatalogPdf.Found photos(byte[] pdf) {
        return PdfLimits.alone(() -> run(command(MEMORY, PdfWorker.PHOTOS), MAX_TIME, pdf, PdfWorker::readPhotos));
    }

    /** @throws ApiException as {@link #photos} */
    public static CatalogPages.Catalog pages(byte[] pdf) {
        return PdfLimits.alone(() -> run(command(MEMORY, PdfWorker.PAGES), MAX_TIME, pdf, PdfWorker::readPages));
    }

    static <T> T run(List<String> command, Duration time, byte[] pdf, Answer<T> answer) {
        ProcessBuilder builder = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD);
        // Nothing of the API's environment: it holds the passwords and keys. Windows starts no Java without its own.
        Map<String, String> environment = builder.environment();
        environment.keySet().removeIf(name -> !name.equalsIgnoreCase("SystemRoot"));
        // Not in the command: with every jar of a development run it is too long for one.
        String classPath = System.getProperty("java.class.path");
        environment.put("CLASSPATH", classPath.isBlank() ? "." : classPath);
        Process process = null;
        try {
            process = builder.start();
            Process started = process;
            Thread.ofVirtual().start(() -> endAfter(started, time));
            try (OutputStream in = process.getOutputStream()) {
                in.write(pdf);
            }
            try (DataInputStream out = new DataInputStream(new BufferedInputStream(process.getInputStream()))) {
                return answer.read(out);
            }
        } catch (PdfWorker.Refusal e) {
            String code = CODES.contains(e.getMessage()) ? e.getMessage() : "merchant.pdf_invalid";
            ApiException refused = new ApiException(HttpStatus.BAD_REQUEST, code, "key");
            throw code.equals("merchant.pdf_pages") ? refused.withArgs(CatalogPdf.MAX_PAGES) : refused;
        } catch (IOException e) {
            log.warn("The PDF process gave no answer ({} bytes of PDF): {}", pdf.length, e.toString());
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.pdf_invalid", "key");
        } finally {
            if (process != null) {
                process.destroyForcibly();
            }
        }
    }

    private static void endAfter(Process process, Duration time) {
        try {
            if (!process.waitFor(time.toMillis(), TimeUnit.MILLISECONDS)) {
                process.destroyForcibly();
            }
        } catch (InterruptedException e) {
            process.destroyForcibly();
        }
    }

    static List<String> command(String memory, String mode) {
        List<String> command = new ArrayList<>(List.of(
                Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-Xmx" + memory,
                "-XX:+UseSerialGC", "-XX:ActiveProcessorCount=1", "-XX:+ExitOnOutOfMemoryError",
                "-Djava.awt.headless=true", "-Dlogback.configurationFile=pdf-worker-logback.xml"));
        if (packaged()) {
            command.addAll(List.of("-Dloader.main=" + PdfWorker.class.getName(), LAUNCHER));
        } else {
            command.add(PdfWorker.class.getName());
        }
        command.add(mode);
        return command;
    }

    /** In the image and in the boot jar the classes are found by Spring's launcher only. */
    private static boolean packaged() {
        try {
            Class.forName(LAUNCHER, false, ClassLoader.getSystemClassLoader());
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        }
    }
}
