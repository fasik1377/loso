/**
 * Session cookie name. In production the "__Host-" prefix makes browsers enforce Secure,
 * Path=/ and no Domain attribute, so the cookie can't be set or shadowed by a subdomain.
 * Shared by the proxy (edge) and the server session code, so it has no server-only imports.
 */
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-loso_session" : "loso_session";
