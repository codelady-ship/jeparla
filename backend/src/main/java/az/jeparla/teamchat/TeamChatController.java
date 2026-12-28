package az.jeparla.teamchat;

import az.jeparla.common.net.IpAddresses;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.notification.dto.UnreadCountDto;
import az.jeparla.teamchat.dto.TeamChatDto;
import az.jeparla.teamchat.dto.TeamChatReadRequest;
import az.jeparla.teamchat.dto.TeamChatStartDto;
import az.jeparla.teamchat.dto.TeamChatStartRequest;
import az.jeparla.teamchat.dto.TeamMessageRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The own conversation with the Jeparla team (#641): of the account, or of the guest who holds the key. */
@RestController
@RequestMapping("/api/v1/team-chat")
@Tag(name = "Team chat", description = "Customers and stores write to the Jeparla team; only the own conversation")
public class TeamChatController {

    /** Sent by the site's server from its HttpOnly cookie. */
    static final String KEY = "X-Team-Chat-Key";

    private final TeamChatService chat;
    private final RateLimitService rateLimits;

    public TeamChatController(TeamChatService chat, RateLimitService rateLimits) {
        this.chat = chat;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "The last day of the own conversation", description = "Empty before the first message.")
    public TeamChatDto open(@RequestHeader(name = KEY, required = false) String key) {
        return chat.open(key);
    }

    @GetMapping("/older")
    @Operation(summary = "Up to 50 messages before the message {before}")
    public TeamChatDto before(@RequestHeader(name = KEY, required = false) String key, @RequestParam long before) {
        return chat.before(key, before);
    }

    @GetMapping("/new")
    @Operation(summary = "What came after the message {after}")
    public TeamChatDto after(@RequestHeader(name = KEY, required = false) String key, @RequestParam long after) {
        return chat.after(key, after);
    }

    @GetMapping("/unread-count")
    @Operation(summary = "Answers of the team not seen yet")
    public UnreadCountDto unread(@RequestHeader(name = KEY, required = false) String key) {
        return new UnreadCountDto(chat.unread(key));
    }

    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "The writer has seen everything up to {seq}")
    public void read(@RequestHeader(name = KEY, required = false) String key,
            @Valid @RequestBody TeamChatReadRequest request) {
        chat.read(key, request.seq());
    }

    @PostMapping("/messages")
    @Operation(summary = "Write to the team", description = "404 team_chat.start for a guest without a conversation.")
    public TeamChatDto write(@RequestHeader(name = KEY, required = false) String key,
            @Valid @RequestBody TeamMessageRequest request) {
        return chat.write(key, request);
    }

    @PostMapping("/guest")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "A guest's first message with a name and a phone number or email address",
            description = "Answers the key of the conversation once; it is stored only as a hash.")
    public TeamChatStartDto start(@Valid @RequestBody TeamChatStartRequest body, HttpServletRequest request) {
        rateLimits.check(RateLimitPolicy.TEAM_CHAT_START_IP, IpAddresses.rateLimitKey(request.getRemoteAddr()));
        return chat.start(body);
    }
}
