import { parseInvitationUrl, validMockInvitationUrl } from '../src/utils/invitationLinks';

describe('invitation links', () => {
  test('parses development scheme invitation links', () => {
    expect(parseInvitationUrl(validMockInvitationUrl)).toEqual({
      valid: true,
      token: 'invite-cafe-tbilisi-nino',
    });
  });

  test('parses future web invitation links', () => {
    expect(parseInvitationUrl('https://app.ezywork.ge/invite/invite-cafe-tbilisi-nino')).toEqual({
      valid: true,
      token: 'invite-cafe-tbilisi-nino',
    });
  });

  test('rejects malformed links', () => {
    expect(parseInvitationUrl('not a url')).toEqual({ valid: false, token: undefined });
    expect(parseInvitationUrl('easywork://invite/bad token')).toEqual({ valid: false, token: undefined });
    expect(parseInvitationUrl('https://other.example/invite/example')).toEqual({ valid: false, token: undefined });
    expect(parseInvitationUrl('easywork://reset-password?token=example')).toEqual({ valid: false, token: undefined });
  });

  test('keeps an opaque invitation path token without assigning it an API meaning', () => {
    expect(parseInvitationUrl('easywork://invite/opaque_token.123')).toEqual({ valid: true, token: 'opaque_token.123' });
  });

});
