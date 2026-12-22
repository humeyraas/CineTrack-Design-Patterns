import { Media, MediaDetails, WatchlistItem, WatchStatus } from "../core/models.js";
import { MediaFactorySelector } from "../core/factory.js";
import { IMediaCatalog, CastMember } from "./tmdb-adapter.js";
import { WatchlistStore } from "../core/watchlist.js";
import { CommandManager, AddMediaCommand, ChangeWatchStatusCommand, ChangeRatingCommand } from "../core/command.js";

/** Facade sonucunda detay ekranının ihtiyaç duyduğu tek veri yapısı. */
export interface MediaDetailView {
  media: Media;
  watchlistItem: WatchlistItem | null;
  castPromise: Promise<CastMember[]>;
}

/**
 * GoF Facade: dış katalog (Adapter), ürün üreticileri (Factory Method),
 * izleme listesi ve Command alt sistemlerini tek detay akışında birleştirir.
 * Arayüz bunların sırasını veya iç işleyişini bilmek zorunda değildir.
 */
export class CineTrackFacade {
  constructor(
    private readonly catalog: IMediaCatalog,
    private readonly factory: MediaFactorySelector,
    private readonly watchlist: WatchlistStore,
    private readonly commands: CommandManager
  ) {}

  /** Film/dizi modeli, kayıtlı liste bilgileri ve oyuncular tek çağrıyla hazırlanır. */
  prepareDetails(details: MediaDetails): MediaDetailView {
    const media = this.factory.create(details);
    return {
      media,
      watchlistItem: this.watchlist.getByKey(media.key) ?? null,
      // Promise ile oyuncular arkada yüklenirken detay ekranı anında açılabilir.
      castPromise: this.catalog.getCastMembers(media.kind, media.id)
    };
  }

  addToWatchlist(details: MediaDetails, defaultStatus: WatchStatus): boolean {
    return this.commands.execute(new AddMediaCommand(this.watchlist, details, defaultStatus));
  }

  updateStatus(key: string, status: WatchStatus): boolean {
    return this.commands.execute(new ChangeWatchStatusCommand(this.watchlist, key, status));
  }

  updateRating(key: string, rating: number | null): boolean {
    return this.commands.execute(new ChangeRatingCommand(this.watchlist, key, rating));
  }
}
