// The private account file lists each email on a line followed by its password.
// Read only the selected entry and never cache the contents in browser storage.
export function passwordForAccount(text: string, email: string): string | undefined {
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex(line => line.trim().toLowerCase() === email.toLowerCase());
  const password = lines[index + 1];
  if (index < 0 || !password?.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(password)) return;
  return password;
}

type AccountHandle = FileSystemFileHandle & {
  requestPermission(): Promise<PermissionState>;
};

type PickerWindow = Window & {
  showOpenFilePicker?: (options: { id: string }) => Promise<AccountHandle[]>;
};

// Remember the file handle only. The browser still enforces read permission.
async function accountHandle(action: 'load' | 'save' | 'forget', handle?: AccountHandle) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('restaurant-local-quick-fill', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<AccountHandle | undefined>((resolve, reject) => {
      const tx = db.transaction('files', action === 'load' ? 'readonly' : 'readwrite');
      const files = tx.objectStore('files');
      const read = action === 'load' ? files.get('accounts') : undefined;
      if (action === 'save') files.put(handle, 'accounts');
      if (action === 'forget') files.delete('accounts');
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

let currentFile: File | AccountHandle | undefined;

export async function forgetAccounts() {
  currentFile = undefined;
  await accountHandle('forget').catch(() => undefined);
}

function chooseTextFile() {
  return new Promise<File>((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt';
    input.onchange = () => resolve(input.files![0]);
    input.oncancel = () => reject(new DOMException('Cancelled', 'AbortError'));
    input.click();
  });
}

export async function readDemoPassword(email: string) {
  const browser = window as PickerWindow;
  if (!currentFile && browser.showOpenFilePicker) {
    currentFile = await accountHandle('load').catch(() => undefined);
  }
  const selecting = !currentFile;
  if (!currentFile) {
    currentFile = browser.showOpenFilePicker
      ? (await browser.showOpenFilePicker({ id: 'restaurant-accounts' }))[0]
      : await chooseTextFile();
  }
  try {
    const handle = currentFile instanceof File ? undefined : currentFile;
    if (handle && await handle.requestPermission() !== 'granted') {
      throw new Error('Permission denied');
    }
    const file = currentFile instanceof File ? currentFile : await currentFile.getFile();
    if (file.size > 64 * 1024) throw new Error('Unexpected file size');
    const password = passwordForAccount(await file.text(), email);
    if (!password) throw new Error('Missing account');
    if (selecting && handle) await accountHandle('save', handle).catch(() => undefined);
    return password;
  } catch (error) {
    await forgetAccounts();
    throw error;
  }
}
