import type { SupabaseClient } from '@supabase/supabase-js';

export type SpaceErrorKind =
  | 'unauthenticated' // no session, or session belongs to a different user
  | 'auth-refresh' // session lookup / token refresh failed
  | 'permission' // RLS or privilege denial (SQLSTATE 42501)
  | 'constraint' // FK / unique / not-null / check violation, or trigger failure
  | 'network' // request never reached Supabase
  | 'service' // Supabase / PostgREST 5xx
  | 'unknown';

interface RawSupabaseError {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
  name?: string;
}

/** Error that keeps the original Supabase error for debugging. */
export class SpaceOperationError extends Error {
  readonly kind: SpaceErrorKind;
  readonly code?: string;
  readonly details?: string | null;
  readonly hint?: string | null;
  readonly original?: unknown;

  constructor(kind: SpaceErrorKind, message: string, original?: unknown) {
    super(message);
    this.name = 'SpaceOperationError';
    this.kind = kind;
    this.original = original;
    const raw = (original ?? {}) as RawSupabaseError;
    this.code = raw.code;
    this.details = raw.details;
    this.hint = raw.hint;
  }
}

function classify(raw: RawSupabaseError): SpaceErrorKind {
  const code = raw.code ?? '';
  const msg = raw.message ?? '';
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) return 'permission';
  if (code === 'PGRST301' || code === 'PGRST303' || /\bjwt\b/i.test(msg)) return 'unauthenticated';
  if (/^(23|22)/.test(code) || /^P0/.test(code)) return 'constraint';
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg) || raw.status === 0) {
    return 'network';
  }
  if ((raw.status ?? 0) >= 500) return 'service';
  return 'unknown';
}

/** Wrap a raw Supabase/PostgREST error with a distinct kind and a readable message. */
export function toSpaceOperationError(action: string, original: unknown): SpaceOperationError {
  const raw = (original ?? {}) as RawSupabaseError;
  const kind = classify(raw);
  const suffix = `${raw.message ?? 'unknown error'}${raw.code ? ` (code: ${raw.code})` : ''}`;
  const prefix: Record<SpaceErrorKind, string> = {
    unauthenticated: `${action} failed: your sign-in is no longer valid. Please sign in again.`,
    'auth-refresh': `${action} failed: could not refresh your session.`,
    permission: `${action} was denied by database security rules (RLS).`,
    constraint: `${action} failed: a database constraint or trigger rejected the data.`,
    network: `${action} failed: could not reach Supabase. Check your connection.`,
    service: `${action} failed: Supabase returned a server error.`,
    unknown: `${action} failed.`,
  };
  // eslint-disable-next-line no-console
  console.error(`[space] ${action}`, original);
  return new SpaceOperationError(kind, `${prefix[kind]} Details: ${suffix}`, original);
}

/**
 * Confirms there is a usable session for `userId` before a write.
 * getSession() transparently refreshes an expired access token when autoRefreshToken is on,
 * so a missing session here really means the user is signed out.
 */
export async function assertAuthenticatedSession(
  client: SupabaseClient,
  userId: string,
  action: string
): Promise<void> {
  let result;
  try {
    result = await client.auth.getSession();
  } catch (err) {
    throw toSpaceOperationError(action, err);
  }
  if (result.error) {
    const e = new SpaceOperationError(
      'auth-refresh',
      `${action} failed: could not refresh your session. Details: ${result.error.message}`,
      result.error
    );
    // eslint-disable-next-line no-console
    console.error(`[space] ${action} (session)`, result.error);
    throw e;
  }
  const session = result.data.session;
  if (!session?.user) {
    throw new SpaceOperationError(
      'unauthenticated',
      `${action} failed: you are not signed in. Please sign in and try again.`
    );
  }
  if (session.user.id !== userId) {
    throw new SpaceOperationError(
      'unauthenticated',
      `${action} failed: the signed-in account changed. Please reload and sign in again.`
    );
  }
}
