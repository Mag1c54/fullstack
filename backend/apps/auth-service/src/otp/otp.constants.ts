export const OTP_CODE_PREFIX = 'otp:code:';
export const OTP_ATTEMPTS_PREFIX = 'otp:attempts:';
export const OTP_LOCK_PREFIX = 'otp:lock:';
export const OTP_COOLDOWN_PREFIX = 'otp:cooldown:';
export const OTP_RATE_LIMIT_PREFIX = 'otp:rate:';
export const OTP_RATE_LIMIT_SUBJECT_PREFIX = 'otp:rate:subject:';

export const MFA_CHALLENGE_PREFIX = 'mfa:challenge:';
export const MFA_CHALLENGE_ATTEMPTS_PREFIX = 'mfa:challenge-attempts:';
export const MFA_MAX_CHALLENGE_ATTEMPTS = 5;

export const OTP_CHANNELS = ['email', 'sms'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const OTP_PURPOSES = ['email_verify', 'phone_verify', 'login'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];
