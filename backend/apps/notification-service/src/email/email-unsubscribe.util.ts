import { createHmac, timingSafeEqual } from 'node:crypto';

interface UnsubscribePayload {
  email: string;
  exp: number;
}

function signature(payloadPart: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadPart).digest('base64url');
}

export function signUnsubscribeToken(
  email: string,
  secret: string,
  ttlSeconds = 30 * 24 * 60 * 60,
): string {
  const payload: UnsubscribePayload = {
    email: email.toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadPart = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  );
  return `${payloadPart}.${signature(payloadPart, secret)}`;
}

export function verifyUnsubscribeToken(
  token: string,
  secret: string,
): string | null {
  const [payloadPart, provided] = token.split('.');
  if (!payloadPart || !provided) {
    return null;
  }
  const expected = signature(payloadPart, secret);
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(payloadPart, 'base64url').toString('utf8'),
    ) as UnsubscribePayload;
    if (
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload.email.toLowerCase();
  } catch {
    return null;
  }
}
