package az.jeparla.admin;

import az.jeparla.contact.dto.AdminPromptDto;
import az.jeparla.contact.dto.PromptRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Questions a buyer answers before writing to a store (#361). ADMIN only, every write audited. */
@RestController
@RequestMapping("/api/v1/admin/contact-prompts")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: WhatsApp questions", description = "Questions and answers per category (ADMIN)")
public class AdminContactPromptController {

    private final AdminContactPromptService prompts;

    public AdminContactPromptController(AdminContactPromptService prompts) {
        this.prompts = prompts;
    }

    @GetMapping
    @Operation(summary = "Every question, hidden ones too, in order")
    public List<AdminPromptDto> list() {
        return prompts.list();
    }

    @PostMapping
    @Operation(summary = "Add a question with its answers")
    @ApiResponse(responseCode = "201", description = "Created")
    @ApiResponse(responseCode = "400", description = "admin.prompt_category, admin.prompt_options")
    @ApiResponse(responseCode = "409", description = "admin.prompt_limit")
    public ResponseEntity<AdminPromptDto> create(@Valid @RequestBody PromptRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(prompts.create(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace a question and its answers",
            description = "An answer left out is no longer offered; its counters stay.")
    public AdminPromptDto update(@PathVariable long id, @Valid @RequestBody PromptRequest request) {
        return prompts.update(id, request);
    }
}
