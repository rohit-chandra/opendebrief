// Saves the meeting in the window as a Word file or a PDF, where the user says. The PDF is printed from a page out of
// sight, so it has the letters of every language this computer has fonts for.

import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { page } from '../export/page';
import { fileName, FORMATS, INK, NOBODY_INK, paper, type Format, type Paper, type Source } from '../export/paper';
import type { PageSize } from '../export/word';

/** file: the name of what was saved. why: it could not be. null: the user changed their mind, or the meeting is gone */
export type Exported = { file: string } | { why: string } | null;

/** the countries that print on Letter paper; everybody else has A4 */
const LETTER = new Set(['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'CR', 'GT', 'NI', 'PA', 'SV', 'DO', 'PR', 'BZ']);

export function exporter(o: { root: string; window(): BrowserWindow | undefined; meeting(): (Source & { dir: string }) | null }): void {
  let last: string | undefined;
  let busy = false;
  ipcMain.handle('export', async (_e, dir: unknown, format: unknown, parts: unknown): Promise<Exported> => {
    const m = o.meeting();
    const win = o.window();
    const want = parts as { summary?: unknown; transcript?: unknown } | null;
    if (busy || !win || !m || m.dir !== dir || !FORMATS.includes(format as Format)) return null;
    // as it is now: a call that begins meanwhile takes the meeting out of the window
    const it = paper(m, { summary: want?.summary === true, transcript: want?.transcript === true });
    if (!it.summary && !it.turns) return null;
    busy = true;
    try {
      const f = format as Format;
      const { filePath, canceled } = await dialog.showSaveDialog(win, {
        title: 'Export meeting',
        defaultPath: path.join(m.dir, fileName(it.title, m.startedAt, f)),
        filters: [f === 'docx' ? { name: 'Word document', extensions: ['docx'] } : { name: 'PDF', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) return null;
      // Linux doesn't add the ending when it is deleted
      const file = path.extname(filePath).toLowerCase() === `.${f}` ? filePath : `${filePath}.${f}`;
      const size: PageSize = LETTER.has(app.getLocaleCountryCode()) ? 'Letter' : 'A4';
      const bytes = f === 'pdf' ? await pdf(o.root, it, size) : await (await import('../export/word')).word(it, { size, ribbon: ribbon(it) });
      await fs.writeFile(file, bytes);
      last = file;
      return { file: path.basename(file) };
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      return { why: code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? 'The file can’t be written. If it is open in another program, close it there, or choose another folder.' : `It could not be saved: ${(e as Error).message}` };
    } finally {
      busy = false;
    }
  });
  // only what was just saved, never a path from the window
  ipcMain.handle('exported', (_e, what: unknown) => {
    if (!last) return;
    if (what === 'folder') shell.showItemInFolder(last);
    else void shell.openPath(last);
  });
}

const html = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

async function pdf(root: string, m: Paper, size: PageSize): Promise<Buffer> {
  const w = new BrowserWindow({ show: false, width: 800, height: 1100, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  try {
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await w.loadFile(path.join(root, 'ui', 'paper.html'));
    await w.webContents.executeJavaScript(`document.title = ${JSON.stringify(m.title)}; document.body.innerHTML = ${JSON.stringify(page(m))}; document.body.offsetHeight; document.fonts.ready.then(() => {})`);
    const soft = 'font: 8px sans-serif; color: #5b6480;';
    return await w.webContents.printToPDF({
      pageSize: size,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="${soft} width: 100%; margin: 0 0.75in; display: flex; justify-content: space-between; gap: 24px"><span dir="auto" style="overflow: hidden; white-space: nowrap; text-overflow: ellipsis">${html(m.title)}</span><span style="white-space: nowrap"><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
      margins: { top: 0.7, bottom: 0.8, left: 0.75, right: 0.75 },
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    });
  } finally {
    w.destroy();
  }
}

/** Who spoke when, as a picture for Word */
function ribbon(m: Paper): Buffer | null {
  if (!m.ribbon.length) return null;
  const [width, height] = [1800, 32];
  const row = Buffer.alloc(width * 4);
  const fill = (from: number, to: number, color: string) => {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16));
    for (let x = from; x < Math.min(width, to); x++) row.set([b, g, r, 255], x * 4);
  };
  fill(0, width, 'eceef6');
  for (const b of m.ribbon) fill(Math.floor(b.from * width), Math.max(Math.floor(b.from * width) + 3, Math.round(b.to * width)), b.hue === null ? NOBODY_INK : INK[b.hue]);
  return nativeImage.createFromBitmap(Buffer.concat(Array.from({ length: height }, () => row)), { width, height }).toPNG();
}
