export const MIN_STRONG_PASSWORD_LENGTH = 10;
export const PASSWORD_POLICY_HINT =
  'Minimum 10 characters with uppercase, lowercase, and a number or symbol';

export function validateStrongPassword(password) {
  if (!password || password.length < MIN_STRONG_PASSWORD_LENGTH) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least 1 uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least 1 lowercase letter.';
  }
  if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) {
    return 'Password must include at least 1 number or symbol.';
  }
  return '';
}
