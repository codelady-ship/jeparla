package az.jeparla.teamchat;

public enum TeamChatStatus {
    OPEN,
    /** An admin closed it; a new message of the writer opens it again. */
    CLOSED
}
