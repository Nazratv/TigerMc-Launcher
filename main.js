const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Client, Authenticator } = require('minecraft-launcher-core');

const SERVER_HOST = 'tigermc.enzonic.dev';
const SERVER_PORT = 25565;
const MC_VERSION = '1.21.1';

let mainWindow;

function getUsersFile() {
  return path.join(app.getPath('userData'), 'tigermc-users.json');
}

function loadUsers() {
  const file = getUsersFile();
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function saveUsers(users) {
  fs.writeFileSync(getUsersFile(), JSON.stringify(users, null, 2), 'utf8');
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, original] = (stored || '').split(':');
  if (!salt || !original) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const origBuf = Buffer.from(original, 'hex');
  if (derived.length !== origBuf.length) return false;
  return crypto.timingSafeEqual(derived, origBuf);
}

function offlineUUID(username) {
  const md5 = crypto.createHash('md5').update(`OfflinePlayer:${username}`).digest();
  md5[6] = (md5[6] & 0x0f) | 0x30;
  md5[8] = (md5[8] & 0x3f) | 0x80;
  const hex = md5.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 920,
    height: 600,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  mainWindow.loadFile('index.html');
}

ipcMain.handle('auth:register', async (_, { username, password }) => {
  const clean = (username || '').trim();
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(clean)) {
    return { ok: false, error: 'Kullanıcı adı 3-16 karakter (harf, rakam, _) olmalı.' };
  }
  if (!password || password.length < 4) {
    return { ok: false, error: 'Şifre en az 4 karakter olmalı.' };
  }
  const users = loadUsers();
  const key = clean.toLowerCase();
  if (users[key]) {
    return { ok: false, error: 'Bu kullanıcı adı zaten kayıtlı.' };
  }
  users[key] = { username: clean, hash: hashPassword(password) };
  saveUsers(users);
  return { ok: true, username: clean };
});

ipcMain.handle('auth:login', async (_, { username, password }) => {
  const clean = (username || '').trim();
  const users = loadUsers();
  const record = users[clean.toLowerCase()];
  if (!record || !verifyPassword(password || '', record.hash)) {
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }
  return { ok: true, username: record.username };
});

ipcMain.handle('mc:launch', async (_, { username, ramMb }) => {
  const launcher = new Client();
  const gameDir = path.join(app.getPath('userData'), 'minecraft');
  const memoryMb = Math.max(2048, Number(ramMb) || 4096);

  const auth = {
    access_token: crypto.randomBytes(16).toString('hex'),
    client_token: crypto.randomBytes(16).toString('hex'),
    uuid: offlineUUID(username),
    name: username,
    user_properties: '{}'
  };

  const opts = {
    authorization: Authenticator.getAuth ? auth : auth,
    root: gameDir,
    version: { number: MC_VERSION, type: 'release' },
    memory: { max: `${memoryMb}M`, min: '1024M' },
    customArgs: ['--quickPlayMultiplayer', `${SERVER_HOST}:${SERVER_PORT}`]
  };

  launcher.on('debug', (e) => mainWindow?.webContents.send('mc:log', String(e)));
  launcher.on('progress', (e) => mainWindow?.webContents.send('mc:progress', e));
  launcher.on('close', () => mainWindow?.webContents.send('mc:closed'));

  try {
    await launcher.launch(opts);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('app:uninstall', async () => {
  const choice = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    buttons: ['Evet, Kaldır', 'İptal'],
    defaultId: 1,
    cancelId: 1,
    title: 'TigerMC Launcher Kaldır',
    message: 'TigerMC Launcher ve yerel oyun verileri bilgisayarından kaldırılacak. Devam etmek istiyor musun?'
  });

  if (choice.response !== 0) {
    return { ok: false, cancelled: true };
  }

  const exeDir = path.dirname(process.execPath);
  const uninstaller = path.join(exeDir, 'Uninstall TigerMC Launcher.exe');

  if (process.platform === 'win32' && fs.existsSync(uninstaller)) {
    spawn(uninstaller, [], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
    return { ok: true };
  }

  return {
    ok: false,
    error: 'Kaldırıcı dosyası bulunamadı (geliştirici modunda çalışıyor olabilirsin). Denetim Masası > Program Kaldır bölümünden silebilirsin.'
  };
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
