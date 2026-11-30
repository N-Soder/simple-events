// Keep in step with MIN_PASSWORD_LENGTH in functions/api/[[route]].ts. Only new
// passwords are held to it: events with a shorter one keep working.
export const MIN_PASSWORD_LENGTH = 6;

export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters. A few words are harder to guess than one.`;
export const PASSWORD_TOO_SHORT = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;

export const isPasswordTooShort = (password: string) => password.trim().length < MIN_PASSWORD_LENGTH;
