package az.jeparla.interest.dto;

/** Real numbers of the site (#402); both null until enough approved stores have joined. */
public record SiteStatsDto(Long stores, Long customers) {
}
