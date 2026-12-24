/** Dependency-free so embedded adapter bundles can import it without the validators. */
const CREDENTIAL_TOKEN_PATTERNS: readonly RegExp[] = [
  /^gh[pousr]_[A-Za-z0-9_]{16,}$/,
  /^github_pat_[A-Za-z0-9_]{16,}$/,
  /^sk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{12,}$/,
  /^(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}$/,
  /^xox[baprs]-[A-Za-z0-9-]{10,}$/,
  /^(?:AKIA|ASIA)[0-9A-Z]{16}$/,
  /^AIza[0-9A-Za-z\-_]{20,}$/,
  /^glpat-[A-Za-z0-9_-]{16,}$/,
  /^npm_[A-Za-z0-9]{20,}$/,
  /^hf_[A-Za-z0-9]{20,}$/,
  /^lin_api_[A-Za-z0-9]{20,}$/,
  /^sbp_[A-Za-z0-9]{20,}$/,
  /^SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}$/,
  /^eyJ[A-Za-z0-9-_]{8,}\.[A-Za-z0-9-_]{8,}\.[A-Za-z0-9-_]{8,}$/,
  /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/,
  /^Bearer\s+\S+/i,
];

export function looksLikeCredentialToken(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return CREDENTIAL_TOKEN_PATTERNS.some((pattern) => pattern.test(trimmed));
}
