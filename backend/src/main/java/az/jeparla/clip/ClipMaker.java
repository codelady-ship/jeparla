package az.jeparla.clip;

import java.io.IOException;

/** Makes the MP4 clip of one photo. */
public interface ClipMaker {

    /** Gets everything ready (program, model); false when clips cannot be made now. */
    boolean prepare();

    byte[] make(byte[] photo) throws IOException;

    /** Gives the memory back when there is nothing to do. */
    void release();
}
