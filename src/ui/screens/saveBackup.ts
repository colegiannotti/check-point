import { exportAll, getAppData } from '../../data'
import { exportFileName, exportToJson } from '../../logic'
import { saveFile } from '../saveFile'

/** Everything on this phone, as a file to keep. Used by Export, and by Import before it replaces the data. */
export async function saveBackup(): Promise<'saved' | 'cancelled'> {
  const exportedAt = new Date().toISOString()
  const file = await exportAll(getAppData().db, { exportedAt, appVersion: __APP_VERSION__ })
  return saveFile(exportToJson(file), exportFileName(exportedAt))
}
