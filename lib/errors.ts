/** An error whose message is safe and friendly to show to the student. */
export class FriendlyError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "FriendlyError";
  }
}

export function friendlyForStatus(service: "TinyFish" | "Gemini", status: number): FriendlyError {
  switch (status) {
    case 401:
    case 403:
      return new FriendlyError(`Your ${service} API key looks wrong. Check it in .env.local.`, status);
    case 402:
      return new FriendlyError(`Daily free limit reached for ${service}. Try again after the daily reset.`, status);
    case 429:
      return new FriendlyError("Too many requests, wait a minute and try again.", status);
    default:
      return new FriendlyError(`${service} had a problem (error ${status}). Please try again.`, status);
  }
}

export function networkError(service: "TinyFish" | "Gemini" | "OpenRouter"): FriendlyError {
  return new FriendlyError(`Couldn't reach ${service}. Check your internet connection and try again.`);
}

export function toFriendlyMessage(err: unknown): string {
  if (err instanceof FriendlyError) return err.message;
  return "Something went wrong while searching. Please try again.";
}
