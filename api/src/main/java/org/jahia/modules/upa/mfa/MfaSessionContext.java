/*
 * ==========================================================================================
 * =                            JAHIA'S ENTERPRISE DISTRIBUTION                             =
 * ==========================================================================================
 *
 *                                  http://www.jahia.com
 *
 * JAHIA'S ENTERPRISE DISTRIBUTIONS LICENSING - IMPORTANT INFORMATION
 * ==========================================================================================
 *
 *     Copyright (C) 2002-2025 Jahia Solutions Group. All rights reserved.
 *
 *     This file is part of a Jahia's Enterprise Distribution.
 *
 *     Jahia's Enterprise Distributions must be used in accordance with the terms
 *     contained in the Jahia Solutions Group Terms &amp; Conditions as well as
 *     the Jahia Sustainable Enterprise License (JSEL).
 *
 *     For questions regarding licensing, support, production usage...
 *     please contact our team at sales@jahia.com or go to http://www.jahia.com/license.
 *
 * ==========================================================================================
 */
package org.jahia.modules.upa.mfa;

import java.io.Serializable;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Immutable context containing user and session-specific information for an MFA authentication flow.
 * This context is created during session initiation and remains unchanged throughout the MFA process.
 */
public class MfaSessionContext implements Serializable {
    private final String userId;
    private final String userNodePath;
    private final Locale userPreferredLanguage;
    private final String siteKey;
    private final boolean rememberMe;
    private final List<String> requiredFactors;

    /**
     * Creates a new MFA session context with no verified user, such as the context of an error session. Such a
     * context cannot go through the factor steps, which resolve the user with {@link #getUserNodePath()}.
     *
     * @param userId                the user ID (see {@link #getUserId()})
     * @param userPreferredLanguage the user's preferred language for localized messages
     * @param siteKey               the site context for this MFA session (may be null)
     * @param rememberMe            whether the user enables the "remember me" feature
     * @param requiredFactors       the list of factor types required to complete authentication
     * @deprecated the module no longer uses it: pass null as {@code userNodePath} to
     * {@link #MfaSessionContext(String, String, Locale, String, boolean, List)} for a context with no verified user
     */
    @Deprecated(forRemoval = true)
    public MfaSessionContext(String userId, Locale userPreferredLanguage, String siteKey, boolean rememberMe, List<String> requiredFactors) {
        this(userId, null, userPreferredLanguage, siteKey, rememberMe, requiredFactors);
    }

    /**
     * Creates a new MFA session context.
     *
     * @param userId                the user ID (see {@link #getUserId()})
     * @param userNodePath          the path of the JCR node of the user whose password was verified, or null when
     *                              no user was verified, as in an error session
     * @param userPreferredLanguage the user's preferred language for localized messages
     * @param siteKey               the site context for this MFA session (may be null)
     * @param rememberMe            whether the user enables the "remember me" feature
     * @param requiredFactors       the list of factor types required to complete authentication
     */
    public MfaSessionContext(String userId, String userNodePath, Locale userPreferredLanguage, String siteKey, boolean rememberMe,
            List<String> requiredFactors) {
        this.userId = userId;
        this.userNodePath = userNodePath;
        this.userPreferredLanguage = userPreferredLanguage;
        this.siteKey = siteKey;
        this.rememberMe = rememberMe;
        this.requiredFactors = requiredFactors != null ? requiredFactors : Collections.emptyList();
    }

    /**
     * Returns the user ID: the username submitted at initiation. A server user and a user of a site can share it,
     * so resolve the user with {@link #getUserNodePath()}.
     *
     * @return the user ID
     */
    public String getUserId() {
        return userId;
    }

    /**
     * Returns the path of the JCR node of the user whose password was verified when the session was initiated,
     * to be resolved with {@code JahiaUserManagerService.lookupUserByPath(String)}.
     *
     * @return the path of the user node, or null when no user was verified
     */
    public String getUserNodePath() {
        return userNodePath;
    }

    /**
     * Returns the user's preferred language for localized content.
     *
     * @return the user's locale
     */
    public Locale getUserPreferredLanguage() {
        return userPreferredLanguage;
    }

    /**
     * Returns the site key associated with this MFA session.
     *
     * @return the site key, or null if no specific site context
     */
    public String getSiteKey() {
        return siteKey;
    }

    /**
     * Indicates whether the "remember me" option is enabled for this session context.
     *
     * @return true if the "remember me" option is enabled, false otherwise
     */
    public boolean shouldRememberMe() {
        return rememberMe;
    }

    /**
     * Returns the list of factor types required to complete authentication.
     *
     * @return an unmodifiable list of required factor type identifiers
     */
    public List<String> getRequiredFactors() {
        return requiredFactors;
    }

    @Override
    public String toString() {
        return "MfaSessionContext{" +
                "userId='" + userId + '\'' +
                ", userNodePath='" + userNodePath + '\'' +
                ", userPreferredLanguage=" + userPreferredLanguage +
                ", siteKey='" + siteKey + '\'' +
                ", requiredFactors=" + requiredFactors +
                '}';
    }
}
