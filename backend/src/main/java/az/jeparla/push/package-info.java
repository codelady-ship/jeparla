/**
 * Browser push (#365): free Web Push with VAPID keys from the environment ({@code JEPARLA_PUSH_VAPID_PUBLIC_KEY},
 * {@code JEPARLA_PUSH_VAPID_PRIVATE_KEY}); without them push is off and nothing is sent. A signed-in user subscribes
 * a browser on the account page ({@link az.jeparla.push.PushController}); buyer notices (price drops, reached
 * targets, store news) are then also sent there by {@link az.jeparla.push.WebPushSender}, after the notice commits.
 * Encryption and the VAPID JWT use the JDK only ({@link az.jeparla.push.WebPushCrypto}).
 */
package az.jeparla.push;
