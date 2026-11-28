import { app, BrowserWindow, dialog } from 'electron';
import { autoUpdater } from 'electron-updater';

let initialized = false;

export function initAutoUpdater(getParentWindow: () => BrowserWindow | null): void {
  if (initialized || !app.isPackaged) return;
  initialized = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', async (info) => {
    const win = getParentWindow();
    const opts = {
      type: 'info' as const,
      title: 'Update Available',
      message: `Saywise v${info.version} is available (current: v${app.getVersion()}).`,
      detail: 'Would you like to download and install this update from GitHub Releases?',
      buttons: ['Download & Update', 'Later'],
      defaultId: 0,
    };
    const res = await (win && !win.isDestroyed()
      ? dialog.showMessageBox(win, opts)
      : dialog.showMessageBox(opts));
    if (res.response === 0) {
      await autoUpdater.downloadUpdate();
    }
  });

  autoUpdater.on('update-downloaded', async (info) => {
    const win = getParentWindow();
    const opts = {
      type: 'info' as const,
      title: 'Update Ready',
      message: `Saywise v${info.version} has been downloaded.`,
      detail: 'Restart Saywise now to apply the update.',
      buttons: ['Restart & Install', 'Later'],
      defaultId: 0,
    };
    const res = await (win && !win.isDestroyed()
      ? dialog.showMessageBox(win, opts)
      : dialog.showMessageBox(opts));
    if (res.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  // Silent background check shortly after launch
  setTimeout(() => {
    void autoUpdater.checkForUpdates().catch(() => {});
  }, 8000);
}

export async function checkForUpdatesInteractive(
  getParentWindow: () => BrowserWindow | null
): Promise<{ status: 'up-to-date' | 'update-available' | 'dev-mode' | 'error'; version?: string; message?: string }> {
  if (!app.isPackaged) {
    return { status: 'dev-mode', version: app.getVersion(), message: 'Auto-update runs in packaged builds.' };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    const latest = result?.updateInfo?.version;
    if (latest && latest !== app.getVersion()) {
      return { status: 'update-available', version: latest };
    }
    const win = getParentWindow();
    const opts = {
      type: 'info' as const,
      title: 'No Updates Available',
      message: `You are on the latest version (Saywise v${app.getVersion()}).`,
      buttons: ['OK'],
    };
    await (win && !win.isDestroyed()
      ? dialog.showMessageBox(win, opts)
      : dialog.showMessageBox(opts));
    return { status: 'up-to-date', version: app.getVersion() };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}
