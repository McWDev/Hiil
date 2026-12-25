import { describe, expect, it } from "vitest";
import { attendanceStatuses } from "@/src/shared/db/schema";
import {
  ATTENDANCE_LABEL,
  ATTENDANCE_STATUSES,
  addDays,
  attendanceRate,
  countStatuses,
  fmtRate,
  isAttendanceStatus,
  isIsoDay,
  isoDayIn,
} from "@/src/modules/attendance/rules";

describe("attendance statuses", () => {
  it("match the database values and all have labels", () => {
    expect([...ATTENDANCE_STATUSES].sort()).toEqual([...attendanceStatuses].sort());
    for (const s of ATTENDANCE_STATUSES) expect(ATTENDANCE_LABEL[s]).toBeTruthy();
    expect(isAttendanceStatus("LATE")).toBe(true);
    expect(isAttendanceStatus("late")).toBe(false);
    expect(isAttendanceStatus(undefined)).toBe(false);
  });

  it("counts statuses", () => {
    expect(countStatuses(["PRESENT", "PRESENT", "ABSENT", "EXCUSED"])).toEqual({ PRESENT: 2, ABSENT: 1, LATE: 0, EXCUSED: 1 });
  });
});

describe("attendance rate", () => {
  it("is (present + late) out of present, late and absent; excused days are left out", () => {
    expect(attendanceRate({ PRESENT: 6, LATE: 2, ABSENT: 2, EXCUSED: 10 })).toBe(0.8);
    expect(attendanceRate({ PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 3 })).toBeNull();
    expect(fmtRate(0.8)).toBe("80%");
    expect(fmtRate(2 / 3)).toBe("67%");
    expect(fmtRate(null)).toBe("—");
  });
});

describe("days", () => {
  it("validates real calendar days", () => {
    expect(isIsoDay("2026-02-28")).toBe(true);
    expect(isIsoDay("2026-02-29")).toBe(false);
    expect(isIsoDay("2028-02-29")).toBe(true);
    expect(isIsoDay("2026-2-1")).toBe(false);
    expect(isIsoDay("")).toBe(false);
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("gives the calendar day in the institution's time zone", () => {
    const lateUtc = new Date("2026-12-24T22:30:00Z"); // 01:30 on the 25th in Mogadishu (UTC+3)
    expect(isoDayIn("Africa/Mogadishu", lateUtc)).toBe("2026-12-25");
    expect(isoDayIn("UTC", lateUtc)).toBe("2026-12-24");
  });
});
