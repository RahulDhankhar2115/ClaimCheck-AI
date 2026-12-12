// ClaimCheck AI — typed HTTP error + JSON error response helpers.

import { NextResponse } from "next/server";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function jsonError(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/** Uniform route error handling: typed errors keep their status, everything else is a 500. */
export function handleRouteError(scope: string, error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return jsonError(error.status, error.message);
  }
  console.error(`${scope} failed:`, error instanceof Error ? error.message : String(error));
  return jsonError(500, "Something went wrong while processing the request. Please try again.");
}
