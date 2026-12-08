import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ja } from "date-fns/locale";

export const DEFAULT_TZ = "Asia/Tokyo";

/** UTC の Date をユーザーのタイムゾーンで表示する */
export function formatTz(date: Date, tz: string = DEFAULT_TZ, fmt = "yyyy/MM/dd HH:mm"): string {
  return formatInTimeZone(date, tz, fmt, { locale: ja });
}

/** ユーザーのタイムゾーンでの「YYYY-MM-DDTHH:mm」入力を UTC の Date に直す */
export function zonedInputToUtc(local: string, tz: string = DEFAULT_TZ): Date {
  return fromZonedTime(local, tz);
}

/** 残り日数（切り捨て） */
export function daysUntil(date: Date, now: Date = new Date()): number {
  return Math.floor((date.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
