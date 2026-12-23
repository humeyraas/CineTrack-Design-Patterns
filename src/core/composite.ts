import { MediaDetails } from "./models.js";

/** Composite - Component: tek yapım ve iç içe koleksiyon aynı sözleşmeyi uygular. */
export interface ICollectionNode {
  readonly id: string;
  readonly name: string;
  getMediaKeys(): string[];
  getItemCount(): number;
}

export type SerializedCollectionNode =
  | { type: "media"; id: string; media: MediaDetails }
  | { type: "collection"; id: string; name: string; children: SerializedCollectionNode[] };

/** Composite - Leaf: alt öğesi olmayan tek bir film veya dizi. */
export class MediaItemLeaf implements ICollectionNode {
  readonly name: string;
  constructor(public readonly id: string, public readonly media: MediaDetails) {
    this.name = media.title;
  }
  getMediaKeys(): string[] { return [`${this.media.kind}:${this.media.id}`]; }
  getItemCount(): number { return 1; }
  toJSON(): SerializedCollectionNode { return {type: "media", id: this.id, media: { ...this.media }}; }
}

/** Composite - Composite: hem MediaItemLeaf hem başka MediaCollection içerebilir. */
export class MediaCollection implements ICollectionNode {
  private readonly nodes: ICollectionNode[] = [];
  constructor(public readonly id: string, public readonly name: string) {}
  getChildren(): readonly ICollectionNode[] { return [...this.nodes]; }
  add(node: ICollectionNode): boolean {
    // Aynı düğüm iki kez eklenemez ve bir koleksiyon kendi içine taşınamaz.
    if (node.id === this.id || this.nodes.some(item => item.id === node.id)) return false;
    if (node instanceof MediaCollection && node.findCollection(this.id)) return false;
    this.nodes.push(node);
    return true;
  }
  remove(id: string): boolean {
    const position = this.nodes.findIndex(node => node.id === id);
    if (position !== -1) { this.nodes.splice(position, 1); return true; }
    for (const node of this.nodes) {
      if (node instanceof MediaCollection && node.remove(id)) return true;
    }
    return false;
  }
  findCollection(id: string): MediaCollection | undefined {
    if (this.id === id) return this;
    for (const node of this.nodes) {
      if (node instanceof MediaCollection) {
        const match = node.findCollection(id);
        if (match) return match;
      }
    }
    return undefined;
  }
  /** Alt koleksiyonlar özyinelemeli gezilir; yapımlar tek sefer sayılır. */
  getMediaKeys(): string[] {
    return [...new Set(this.nodes.flatMap(node => node.getMediaKeys()))];
  }
  getItemCount(): number { return this.getMediaKeys().length; }
  toJSON(): SerializedCollectionNode {
    return {
      type: "collection", id: this.id, name: this.name,
      children: this.nodes.map(node => node instanceof MediaCollection ? node.toJSON() : (node as MediaItemLeaf).toJSON())
    };
  }
}

export interface CollectionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Koleksiyon ağacını tarayıcıya kaydeder ve yönetir. */
export class CollectionStore {
  private readonly storageKey = "cinetrack-collections-v1";
  private roots: MediaCollection[] = [];
  constructor(private readonly storage: CollectionStorage) {
    this.load();
  }
  getRoots(): readonly MediaCollection[] { return [...this.roots]; }
  getAllCollections(): Array<{ id: string; name: string; depth: number }> {
    const all: Array<{ id: string; name: string; depth: number }> = [];
    const visit = (group: MediaCollection, depth: number) => {
      all.push({id: group.id, name: group.name, depth});
      for (const node of group.getChildren()) if (node instanceof MediaCollection) visit(node, depth + 1);
    };
    for (const root of this.roots) visit(root, 0);
    return all;
  }
  createCollection(name: string, parentId: string | null = null): boolean {
    const clean = name.trim();
    if (!clean || clean.length > 55) return false;
    const parent = parentId ? this.findCollection(parentId) : null;
    if (parentId && !parent) return false;
    const siblings = parent ? parent.getChildren() : this.roots;
    if (siblings.some(node => node instanceof MediaCollection && node.name.toLocaleLowerCase("tr-TR") === clean.toLocaleLowerCase("tr-TR"))) return false;
    const group = new MediaCollection(crypto.randomUUID(), clean);
    if (parent) parent.add(group);
    else this.roots.push(group);
    this.save();
    return true;
  }
  addMedia(collectionId: string, media: MediaDetails): boolean {
    const group = this.findCollection(collectionId);
    if (!group || !media || !Number.isSafeInteger(media.id) || media.id <= 0 ||
        (media.kind !== 'movie' && media.kind !== 'tv') || !media.title?.trim()) return false;
    const key = `${media.kind}:${media.id}`;
    // Aynı alt koleksiyon içine aynı yapım iki kez yazılmaz.
    if (group.getChildren().some(node => node instanceof MediaItemLeaf && node.getMediaKeys()[0] === key)) return false;
    const copy = {...media, genreIds: [...media.genreIds]};
    group.add(new MediaItemLeaf(crypto.randomUUID(), copy));
    this.save();
    return true;
  }
  removeNode(id: string): boolean {
    const rootIndex = this.roots.findIndex(group => group.id === id);
    if (rootIndex !== -1) {this.roots.splice(rootIndex, 1);this.save();return true;}
    for (const root of this.roots) {
      if (root.remove(id)) { this.save(); return true; }
    }
    return false;
  }
  findCollection(id: string): MediaCollection | undefined {
    for (const root of this.roots) {
      const found = root.findCollection(id);
      if (found) return found;
    }
    return undefined;
  }
  findMedia(key: string): MediaDetails | undefined {
    const walk = (node: ICollectionNode): MediaDetails | undefined => {
      if (node instanceof MediaItemLeaf) {
        return node.getMediaKeys()[0] === key ? {...node.media} : undefined;
      }
      if (node instanceof MediaCollection) {
        for (const child of node.getChildren()) {
          const found = walk(child);
          if (found) return found;
        }
      }
      return undefined;
    };
    for (const root of this.roots) { const found = walk(root); if (found) return found; }
    return undefined;
  }
  private save(): void {
    try {this.storage.setItem(this.storageKey, JSON.stringify(this.roots.map(root => root.toJSON())));}
    catch { /* Depolama izni yoksa aynı oturumda çalışmaya devam eder. */ }
  }
  private load(): void {
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(this.storageKey) ?? '[]');
      if (!Array.isArray(parsed)) return;
      const read = (value: unknown, depth: number): ICollectionNode | null => {
        if (!value || typeof value !== 'object' || depth > 8) return null;
        const obj = value as Partial<SerializedCollectionNode>;
        if (typeof obj.id !== 'string' || !obj.id || obj.id.length > 100) return null;
        if (obj.type === 'media') {
          const m = obj.media;
          if (!m || !Number.isSafeInteger(m.id) || m.id <= 0 ||
              (m.kind !== 'movie' && m.kind !== 'tv') || typeof m.title !== 'string') return null;
          return new MediaItemLeaf(obj.id, {
            id:m.id,kind:m.kind,title:m.title,overview:typeof m.overview === 'string' ? m.overview : '',
            releaseDate:typeof m.releaseDate === 'string' ? m.releaseDate : '',
            posterPath:typeof m.posterPath === 'string' ? m.posterPath : null,
            backdropPath:typeof m.backdropPath === 'string' ? m.backdropPath : null,
            voteAverage:typeof m.voteAverage === 'number' ? m.voteAverage : 0,
            genreIds:Array.isArray(m.genreIds) ? m.genreIds.filter(x=>typeof x === 'number') : []
          });
        }
        if (obj.type !== 'collection' || typeof obj.name !== 'string' || !Array.isArray(obj.children)) return null;
        const group = new MediaCollection(obj.id, obj.name);
        for (const child of obj.children.slice(0, 200)) {
          const node = read(child, depth + 1);
          if (node) group.add(node);
        }
        return group;
      };
      this.roots = parsed.slice(0, 100).map(value => read(value, 0)).filter((n):n is MediaCollection => n instanceof MediaCollection);
    } catch {this.roots = [];}
  }
}
