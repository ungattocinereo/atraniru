// Axios/Ghost errors can contain the Content API key in request URLs.
export function reportGhostFailure(context, error, {
  strict = process.env.ATRANI_RELEASE === '1',
  logger = console.error,
} = {}) {
  const candidate = error?.code || error?.response?.status;
  const code = /^[A-Z_0-9]{1,40}$/.test(String(candidate)) ? String(candidate) : 'UNAVAILABLE';
  const message = `[Ghost] ${context}: ${code}`;
  logger(message);
  if (strict) throw new Error(`${message}. Release cancelled; published content must remain available.`);
}
