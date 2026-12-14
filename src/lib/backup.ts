/**
 * Backup to a file the person keeps (Google Drive, KakaoTalk 나에게, email…) and restore from it,
 * for a new phone or a reinstall. Android also backs app data up to the Google account by itself.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { backupFileName, makeBackup, readBackup, type Backup, type BackupSummary } from './backupFormat';
import { reloadNotify } from './notify';
import { reloadDays } from './store';
import { reloadLists } from './todos';

/** The browser preview cannot hand over files; the phone app can. */
export const canBackup = Platform.OS !== 'web';
const LAST = 'backup:last';

export const lastBackup = () => AsyncStorage.getItem(LAST);

async function snapshot() {
  const keys = await AsyncStorage.getAllKeys();
  return makeBackup(await AsyncStorage.multiGet(keys), new Date());
}

/** Writes a backup file and opens the share sheet to keep it somewhere safe. */
export async function shareBackup() {
  const file = new File(Paths.cache, backupFileName(new Date()));
  file.create({ overwrite: true });
  await file.write(await snapshot());
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: '백업 파일 보관하기', UTI: 'public.json' });
  await AsyncStorage.setItem(LAST, new Date().toISOString());
}

/** Lets the person pick a backup file; null when they cancel. Throws a readable message for a wrong file. */
export async function pickBackup(): Promise<{ backup: Backup; summary: BackupSummary } | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  return readBackup(await new File(r.assets[0].uri).text());
}

/**
 * Puts a backup's records on this phone. Records with the same key are replaced; anything newer
 * that is not in the backup stays. A copy of what was here first is kept in the app's files.
 */
export async function restoreBackup(b: Backup) {
  const before = new File(Paths.document, 'before-restore.json');
  before.create({ overwrite: true });
  await before.write(await snapshot());
  await AsyncStorage.multiSet(Object.entries(b.data));
  await Promise.all([reloadDays(), reloadLists(), reloadNotify()]);
}
