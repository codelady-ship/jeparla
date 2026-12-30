package az.jeparla.teamchat;

/** Who writes to the team. */
public enum TeamChatWriter {
    /** An account that owns a store. */
    STORE,
    CUSTOMER,
    /** Not signed in: a name and a phone number or email address, as typed. */
    GUEST
}
