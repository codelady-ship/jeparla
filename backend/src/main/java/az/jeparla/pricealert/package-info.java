/**
 * Price alerts and price-drop notifications (#359). A buyer sets a price target on a product
 * ({@link az.jeparla.pricealert.PriceAlertService}); the hourly {@link az.jeparla.pricealert.PriceDropJob} reads new
 * {@code price_history} rows and tells buyers who saved the product (favorites) or put it in the cart that the
 * cheapest listed price went down, and buyers whose target was reached. In-app always, email unless turned off.
 */
package az.jeparla.pricealert;
