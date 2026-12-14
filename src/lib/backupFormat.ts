/**
 * The backup file: every stored key with its raw value, plus when it was made.
 * Pure (tested); src/lib/backup.ts writes, shares and restores it.
 */
export const BACKUP_APP = 'haru-daylog';
export const BACKUP_VERSION = 1;

export type Backup = { app: string; version: number; createdAt: string; data: Record<string, string> };
export type BackupSummary = { createdAt: string; days: number; todos: number; keys: number };

/** Keys that describe this phone, not the person's records. */
const LOCAL_ONLY = new Set(['notify:tap', 'backup:last']);

export function makeBackup(entries: readonly (readonly [string, string | null])[], now: Date): string {
  const data: Record<string, string> = {};
  for (const [k, v] of entries) if (v != null && !LOCAL_ONLY.has(k)) data[k] = v;
  const b: Backup = { app: BACKUP_APP, version: BACKUP_VERSION, createdAt: now.toISOString(), data };
  return JSON.stringify(b);
}

/** Reads a backup file; throws a message for the person when it is not one. */
export function readBackup(text: string): { backup: Backup; summary: BackupSummary } {
  let b: Partial<Backup>;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('백업 파일이 아니에요. "haru-backup-…json" 파일을 골라 주세요.');
  }
  if (!b || b.app !== BACKUP_APP || typeof b.data !== 'object' || !b.data) throw new Error('하루 기록장 백업 파일이 아니에요.');
  if ((b.version ?? 0) > BACKUP_VERSION) throw new Error('더 새 버전의 앱에서 만든 백업이에요. 앱을 업데이트한 뒤 복원해 주세요.');
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.data)) if (typeof v === 'string' && !LOCAL_ONLY.has(k)) data[k] = v;
  let todos = 0;
  try {
    const t = JSON.parse(data.todos ?? '[]');
    if (Array.isArray(t)) todos = t.length;
  } catch {
    // An unreadable list counts as none.
  }
  const days = Object.keys(data).filter((k) => k.startsWith('day:')).length;
  const backup: Backup = { app: BACKUP_APP, version: b.version ?? BACKUP_VERSION, createdAt: String(b.createdAt ?? ''), data };
  return { backup, summary: { createdAt: backup.createdAt, days, todos, keys: Object.keys(data).length } };
}

export const backupFileName = (now: Date) => `haru-backup-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
