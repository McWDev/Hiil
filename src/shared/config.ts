import "server-only";

/**
 * Institution-wide settings. Values come from environment variables so each
 * deployment can set them without code changes.
 */
export const institution = {
  /** ISO 4217 currency used for fees and dashboard totals (e.g. USD, SOS). */
  currency: (process.env.INSTITUTION_CURRENCY ?? "USD").toUpperCase(),
  /** IANA time zone that decides "today" for attendance (e.g. Africa/Mogadishu). */
  timeZone: validTimeZone(process.env.INSTITUTION_TIMEZONE) ?? "Africa/Mogadishu",
};

function validTimeZone(tz: string | undefined): string | null {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/** Public base URL of this deployment, used to build links people receive (e.g. invitations). */
export const app = {
  url: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
};
