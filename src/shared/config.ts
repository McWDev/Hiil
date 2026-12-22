import "server-only";

/**
 * Institution-wide settings. Values come from environment variables so each
 * deployment can set them without code changes.
 */
export const institution = {
  /** ISO 4217 currency used for fees and dashboard totals (e.g. USD, SOS). */
  currency: (process.env.INSTITUTION_CURRENCY ?? "USD").toUpperCase(),
};
