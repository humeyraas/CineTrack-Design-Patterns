import { MediaDetails, WatchlistItem, WatchStatus } from "./models.js";
import { WatchlistStore } from "./watchlist.js";

/** GoF Command / Command rolü: her kullanıcı işlemi çalıştırılabilir ve geri alınabilir. */
export interface IWatchlistCommand {
  readonly description: string;
  execute(): boolean;
  undo(): boolean;
}

/** ConcreteCommand: yapımı listeye ekler; geri alırken aynı yapımı siler. */
export class AddMediaCommand implements IWatchlistCommand {
  readonly description = "Listeye ekle";
  constructor(private readonly receiver: WatchlistStore, private readonly media: MediaDetails, private readonly status: WatchStatus = "planned") {}
  execute(): boolean { return this.receiver.add(this.media, this.status); }
  undo(): boolean { return this.receiver.remove(`${this.media.kind}:${this.media.id}`); }
}

/** ConcreteCommand: silmeden önce kaydı korur; geri alırken durum/puan/tarih kaybolmaz. */
export class RemoveMediaCommand implements IWatchlistCommand {
  readonly description = "Listeden çıkar";
  private removed?: WatchlistItem;
  private originalIndex = -1;
  constructor(private readonly receiver: WatchlistStore, private readonly key: string) {}
  execute(): boolean {
    const items = this.receiver.getItems();
    const index = items.findIndex(item => `${item.media.kind}:${item.media.id}` === this.key);
    if (index < 0) return false;
    this.removed = items[index];
    this.originalIndex = index;
    return this.receiver.remove(this.key);
  }
  undo(): boolean {
    return !!this.removed && this.receiver.restore(this.removed, this.originalIndex);
  }
}

/** ConcreteCommand: önceki izleme durumunu saklar. */
export class ChangeWatchStatusCommand implements IWatchlistCommand {
  readonly description = "İzleme durumunu değiştir";
  private previous?: WatchStatus;
  constructor(private readonly receiver: WatchlistStore, private readonly key: string, private readonly next: WatchStatus) {}
  execute(): boolean {
    const item = this.receiver.getByKey(this.key);
    if (!item) return false;
    this.previous = item.status;
    return this.receiver.setStatus(this.key, this.next);
  }
  undo(): boolean {
    return this.previous !== undefined && this.receiver.setStatus(this.key, this.previous);
  }
}

/** ConcreteCommand: kişisel puanı önceki değere döndürebilir. */
export class ChangeRatingCommand implements IWatchlistCommand {
  readonly description = "Puanı değiştir";
  private previous: number | null = null;
  private hasPrevious = false;
  constructor(private readonly receiver: WatchlistStore, private readonly key: string, private readonly next: number | null) {}
  execute(): boolean {
    const item = this.receiver.getByKey(this.key);
    if (!item) return false;
    this.previous = item.personalRating;
    this.hasPrevious = true;
    return this.receiver.setRating(this.key, this.next);
  }
  undo(): boolean {
    return this.hasPrevious && this.receiver.setRating(this.key, this.previous);
  }
}

/** Invoker: arayüz hangi somut işlem olduğuna bakmadan yürütür / geçmişi yönetir. */
export class CommandManager {
  private readonly past: IWatchlistCommand[] = [];
  private readonly future: IWatchlistCommand[] = [];

  execute(command: IWatchlistCommand): boolean {
    if (!command.execute()) return false;
    this.past.push(command);
    this.future.length = 0; // Geri aldıktan sonra yeni işlem yapılırsa yineleme zinciri silinir.
    return true;
  }
  undo(): boolean {
    const command = this.past[this.past.length - 1];
    if (!command || !command.undo()) return false;
    this.past.pop();
    this.future.push(command);
    return true;
  }
  redo(): boolean {
    const command = this.future[this.future.length - 1];
    if (!command || !command.execute()) return false;
    this.future.pop();
    this.past.push(command);
    return true;
  }
  canUndo(): boolean { return this.past.length > 0; }
  canRedo(): boolean { return this.future.length > 0; }
}
