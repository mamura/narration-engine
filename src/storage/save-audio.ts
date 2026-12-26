import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { readWavInfo } from '../audio/read-wav-info.ts';

export async function saveAudio(filePath: string, buffer: Buffer): Promise<void> {
  if (!filePath.trim()) {
    throw new Error('Audio file path is required.');
  }

  if (buffer.length === 0) {
    throw new Error('Audio buffer must not be empty.');
  }

  readWavInfo(buffer);

  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, buffer, { flag: 'wx' });
}
