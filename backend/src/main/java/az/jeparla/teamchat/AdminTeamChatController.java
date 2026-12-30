package az.jeparla.teamchat;

import az.jeparla.common.dto.PageDto;
import az.jeparla.teamchat.dto.AdminTeamChatDetailDto;
import az.jeparla.teamchat.dto.AdminTeamChatDto;
import az.jeparla.teamchat.dto.AdminTeamChatListDto;
import az.jeparla.teamchat.dto.TeamChatStatusRequest;
import az.jeparla.teamchat.dto.TeamMessageDto;
import az.jeparla.teamchat.dto.TeamMessageRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Conversations of customers and stores with the team (#641): ADMIN only, audited. */
@RestController
@RequestMapping("/api/v1/admin/team-chats")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: team chat", description = "Read, answer and close conversations with the team (ADMIN)")
public class AdminTeamChatController {

    private final AdminTeamChatService chats;

    public AdminTeamChatController(AdminTeamChatService chats) {
        this.chats = chats;
    }

    @GetMapping
    @Operation(summary = "Conversations, unanswered ones first",
            description = "stores=true only stores, false only customers and guests; q searches names and texts and is audited.")
    public AdminTeamChatListDto list(@RequestParam(required = false) Boolean stores,
            @RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return chats.list(stores, q, page, size);
    }

    @GetMapping("/{id}")
    @Operation(summary = "One conversation from its first message, 200 messages a page. Audited.")
    public AdminTeamChatDetailDto open(@PathVariable long id, @RequestParam(defaultValue = "0") int page) {
        return chats.open(id, page);
    }

    @GetMapping("/{id}/new")
    @Operation(summary = "What came after the message {after}. Audited when there is something.")
    public List<TeamMessageDto> after(@PathVariable long id, @RequestParam long after) {
        return chats.after(id, after);
    }

    @PostMapping("/{id}/messages")
    @Operation(summary = "Answer as the Jeparla team")
    public AdminTeamChatDto write(@PathVariable long id, @Valid @RequestBody TeamMessageRequest request) {
        return chats.write(id, request);
    }

    @PutMapping("/{id}/status")
    @Operation(summary = "Close a conversation or open it again", description = "A new message of the writer opens it too.")
    public AdminTeamChatDto setOpen(@PathVariable long id, @RequestBody TeamChatStatusRequest request) {
        return chats.setOpen(id, request.open());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a conversation for good, when its writer asks for it")
    public void delete(@PathVariable long id) {
        chats.delete(id);
    }
}
