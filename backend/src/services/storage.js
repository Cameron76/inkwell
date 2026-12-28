import fs from 'node:fs/promises';
import path from 'node:path';

export class JsonStorage {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.imagesDir = path.join(this.dataDir, 'images');
    this.dbFile = path.join(this.dataDir, 'kb.json');
  }

  async init() {
    await fs.mkdir(this.imagesDir, { recursive: true });
    try {
      await fs.access(this.dbFile);
    } catch {
      const empty = { articles: [], tasks: [], updatedAt: new Date().toISOString() };
      await this.write(empty);
    }
  }

  async read() {
    await this.init();
    const raw = await fs.readFile(this.dbFile, 'utf-8');
    return JSON.parse(raw);
  }

  async write(payload) {
    const data = {
      articles: Array.isArray(payload.articles) ? payload.articles : [],
      tasks: Array.isArray(payload.tasks) ? payload.tasks : [],
      updatedAt: new Date().toISOString(),
    };
    const tmp = `${this.dbFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmp, this.dbFile);
    return data;
  }
}
