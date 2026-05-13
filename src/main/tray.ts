/**
 * System tray icon + menú.
 *
 * Items:
 *  - Status: muestra/oculta la ventana de status
 *  - Pausar/Reanudar: toggle de config.paused
 *  - Configuración: abre la ventana en pestaña config
 *  - Ver logs: abre la carpeta de logs en explorer
 *  - Salir
 */
import { app, BrowserWindow, Menu, nativeImage, shell, Tray } from 'electron';
import { join } from 'node:path';
import { config } from './config.js';
import { getLogger } from './logger.js';

let tray: Tray | null = null;
let statusWindow: BrowserWindow | null = null;

export function createTray(getOrCreateStatusWindow: () => BrowserWindow): void {
  const iconPath = join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'resources', 'icon.ico');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    // Fallback: ícono vacío básico para que tray no falle si la imagen no está
    icon = nativeImage.createEmpty();
  }
  tray = new Tray(icon);
  tray.setToolTip('Cashi Desktop Scraper');

  refreshMenu(getOrCreateStatusWindow);

  tray.on('click', () => {
    const win = getOrCreateStatusWindow();
    if (win.isVisible()) win.hide(); else win.show();
  });
}

export function refreshTrayMenu(getOrCreateStatusWindow: () => BrowserWindow): void {
  if (!tray) return;
  refreshMenu(getOrCreateStatusWindow);
}

function refreshMenu(getOrCreateStatusWindow: () => BrowserWindow): void {
  if (!tray) return;
  const isPaused = config.get('paused');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Cashi Scraper',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Mostrar estado',
      click: () => {
        const win = getOrCreateStatusWindow();
        win.show();
        win.focus();
      },
    },
    {
      label: isPaused ? '▶ Reanudar' : '⏸ Pausar',
      click: () => {
        config.set('paused', !isPaused);
        statusWindow = getOrCreateStatusWindow();
        statusWindow.webContents.send('app:status', { paused: !isPaused });
        getLogger().info({ paused: !isPaused }, 'tray toggle paused');
        refreshMenu(getOrCreateStatusWindow);
      },
    },
    { type: 'separator' },
    {
      label: 'Ver carpeta de logs',
      click: () => {
        shell.openPath(join(app.getPath('userData'), 'logs'));
      },
    },
    {
      label: 'Configuración',
      click: () => {
        const win = getOrCreateStatusWindow();
        win.show();
        win.webContents.send('app:navigate', 'config');
      },
    },
    { type: 'separator' },
    {
      label: 'Salir',
      click: () => {
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}
