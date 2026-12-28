package az.jeparla.skin;

import java.io.IOException;
import java.util.Optional;

/** Finds the skin in a photo; the tests replace it. */
interface SkinMaskMaker {

    /** Gets the models ready; false when they are not there (nothing is taken from the queue then). */
    boolean prepare();

    /** The mask as a PNG, or empty when the photo shows too little skin. */
    Optional<byte[]> make(byte[] photo) throws IOException;

    /** Frees the memory of the models until the next {@link #prepare}. */
    void release();
}
