package az.jeparla.admin;

import az.jeparla.common.error.ApiException;
import az.jeparla.contact.ContactPromptStore;
import az.jeparla.contact.dto.AdminPromptDto;
import az.jeparla.contact.dto.PromptRequest;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Questions of the guided WhatsApp message (#361): create, change, hide. Every write is audited. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminContactPromptService {

    private static final int MAX_PROMPTS = 100;

    private final ContactPromptStore prompts;
    private final AuditService audit;

    public AdminContactPromptService(ContactPromptStore prompts, AuditService audit) {
        this.prompts = prompts;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<AdminPromptDto> list() {
        return prompts.all();
    }

    @Transactional
    public AdminPromptDto create(PromptRequest request) {
        check(request, Set.of());
        if (prompts.count() >= MAX_PROMPTS) {
            throw new ApiException(HttpStatus.CONFLICT, "admin.prompt_limit", "form");
        }
        return saved(prompts.insert(request), "CONTACT_PROMPT_CREATED");
    }

    @Transactional
    public AdminPromptDto update(long id, PromptRequest request) {
        List<Long> known = prompts.lockOptions(id);
        if (known.isEmpty()) {
            throw ApiException.notFound();
        }
        check(request, new HashSet<>(known));
        prompts.update(id, request);
        return saved(id, "CONTACT_PROMPT_UPDATED");
    }

    /** An answer id must be one of this question, once. */
    private void check(PromptRequest request, Set<Long> known) {
        if (request.categoryId() != null && !prompts.categoryExists(request.categoryId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.prompt_category", "categoryId");
        }
        List<Long> ids = request.options().stream().map(PromptRequest.Option::id).filter(Objects::nonNull).toList();
        if (!known.containsAll(ids) || new HashSet<>(ids).size() != ids.size()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.prompt_options", "options");
        }
    }

    private AdminPromptDto saved(long id, String action) {
        AdminPromptDto prompt = prompts.all().stream().filter(p -> p.id() == id).findFirst().orElseThrow();
        audit.record(action, AuditTargetType.CATALOG, id, prompt.title().az(), null,
                AuditDetails.of("kind", "contact_prompt", "answers", prompt.options().size(), "active",
                        prompt.active()));
        return prompt;
    }
}
