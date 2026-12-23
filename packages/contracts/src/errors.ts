import { z } from "zod";

/** Machine-readable error codes. The server never sends human text; the web app translates these (ru/en). */
export const ERROR_CODES = [
  "bad_message",
  "unauthorized",
  "not_your_turn",
  "player_out",
  "illegal_move",
  "stale_ply",
  "game_not_found",
  "username_taken",
  "invalid_username",
  "weak_password",
  "bad_credentials",
  "lobby_full",
  "lobby_not_found",
  "rate_limited",
  "user_not_found",
  /** lobby.start while a seated player has no open connection */
  "player_offline",
  /** unexpected server failure (HTTP 500); the client shows a generic "try again" */
  "internal",
] as const;

export const ErrorCode = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Body of every non-2xx REST response. */
export const ApiError = z.strictObject({ error: ErrorCode });
export type ApiError = z.infer<typeof ApiError>;
