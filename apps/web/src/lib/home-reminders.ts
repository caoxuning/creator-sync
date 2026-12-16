export function upcomingItems<T extends { due_date: string }>(
  items: readonly T[],
  today: string,
  days = 3,
): T[] {
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = start + days * 86_400_000;
  return items
    .filter((item) => {
      const date = Date.parse(`${item.due_date}T00:00:00Z`);
      return date >= start && date <= end;
    })
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
}

export function reminderStorageKey(
  accountId: string,
  workspaceId: string,
): string {
  return `bcp:deadline-reminder:${accountId}:${workspaceId}`;
}

export function claimDailyReminder(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  key: string,
  day: string,
): boolean {
  try {
    if (storage?.getItem(key) === day) return false;
    storage?.setItem(key, day);
  } catch {
    /* The reminder remains usable when browser storage is unavailable. */
  }
  return true;
}
