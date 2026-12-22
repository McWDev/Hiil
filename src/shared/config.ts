import "server-only";

/**
 * Institution-wide settings. Values come from environment variables so each
 * deployment can set them without code changes.
 */
export const institution = {
  /** ISO 4217 currency used for fees and dashboard totals (e.g. USD, SOS). */
  currency: (process.env.INSTITUTION_CURRENCY ?? "USD").toUpperCase(),
};

/** Public base URL of this deployment, used to build links people receive (e.g. invitations). */
export const app = {
  url: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
};
