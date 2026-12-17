export const mockInvitationScheme = 'easywork://invite';
export const validMockInvitationUrl = `${mockInvitationScheme}/invite-cafe-tbilisi-nino`;

/** C0 control characters and DEL never belong in a token. */
const hasControlCharacter = (value: string) =>
  Array.from(value).some(char => { const code = char.charCodeAt(0); return code <= 0x1f || code === 0x7f; });

export const parseInvitationUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.port) return { valid: false as const, token: undefined };
    const schemeMatch = parsed.protocol === 'easywork:' && parsed.hostname === 'invite'
      ? parsed.pathname.match(/^\/([^/]+)\/?$/) : null;
    const webMatch = parsed.protocol === 'https:' && parsed.hostname === 'app.ezywork.ge'
      ? parsed.pathname.match(/^\/invite\/([^/]+)\/?$/) : null;
    const encoded = schemeMatch?.[1] ?? webMatch?.[1];
    const token = encoded ? decodeURIComponent(encoded) : undefined;

    if (!token || /\s/.test(token) || hasControlCharacter(token)) {
      return { valid: false as const, token: undefined };
    }

    return { valid: true as const, token };
  } catch {
    return { valid: false as const, token: undefined };
  }
};
