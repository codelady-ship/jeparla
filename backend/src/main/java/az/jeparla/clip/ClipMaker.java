package az.jeparla.clip;

import java.io.IOException;
import java.util.List;

/** Makes the MP4 clip of a product from its photos. */
public interface ClipMaker {

    /** Gets everything ready (program, model); false when clips cannot be made now. */
    boolean prepare();

    /** One clip that shows {@code photos} (files) in this order. */
    byte[] make(List<byte[]> photos) throws IOException;

    /** Gives the memory back when there is nothing to do. */
    void release();
}
