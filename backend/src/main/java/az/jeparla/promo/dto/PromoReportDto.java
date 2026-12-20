package az.jeparla.promo.dto;

import java.time.LocalDate;
import java.util.List;

/** The last three months (Asia/Baku, both days included), most confirmed customers first. */
public record PromoReportDto(LocalDate from, LocalDate to, List<PromoReportRowDto> stores) {
}
