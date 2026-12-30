package az.jeparla.campaign;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/** Holidays for campaigns (#360). */
public interface HolidayRepository extends JpaRepository<Holiday, Long> {

    List<Holiday> findByActiveTrueOrderById();

    List<Holiday> findAllByOrderById();
}
