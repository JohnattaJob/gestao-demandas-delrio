const waitMs = 60_000;
type RecoveryError = { status?: number; code?: string };
type Send = () => Promise<{ error: RecoveryError | null }>;

export function createRecoveryGate(now = Date.now) {
  let pending = false;
  let until = 0;
  const remaining = () => Math.max(0, Math.ceil((until - now()) / 1000));

  return {
    remaining,
    restore(deadline: number) {
      if (deadline > now() && deadline <= now() + waitMs) until = deadline;
    },
    async request(send: Send) {
      if (pending || remaining() > 0) return null;
      pending = true;
      try {
        const { error } = await send();
        if (error && error.status !== 429 && error.code !== "over_email_send_rate_limit"
          && error.code !== "over_request_rate_limit") {
          return { status: "failed", until } as const;
        }
        until = now() + waitMs;
        return { status: error ? "limited" : "sent", until } as const;
      } catch {
        return { status: "failed", until } as const;
      } finally {
        pending = false;
      }
    },
  };
}
