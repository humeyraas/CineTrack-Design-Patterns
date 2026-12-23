import { CollectionStore } from '../core/composite.js';
import { WatchlistStore } from '../core/watchlist.js';
import { collectionNodeHTML, escapeHTML, toKey } from './media-card.js';

const element = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`HTML öğesi bulunamadı: ${id}`);
  return found as T;
};

/** Composite ağacının DOM görünümünü ve seçim listelerini günceller. */
export function renderCollectionView(collections: CollectionStore, watchlist: WatchlistStore): void {
  const roots = collections.getRoots();
  element('collection-tree').innerHTML = roots.length
    ? roots.map(collectionNodeHTML).join('')
    : '<p class="empty-small">Henüz bir koleksiyonun yok. Örneğin “Bilim Kurgu” oluşturabilirsin.</p>';
  const options = collections.getAllCollections();
  element<HTMLSelectElement>('collection-parent').innerHTML = '<option value="">Ana koleksiyon</option>' + options.map(c => `<option value="${c.id}">${'— '.repeat(c.depth)}${escapeHTML(c.name)}</option>`).join('');
  element<HTMLSelectElement>('collection-target').innerHTML = options.length
    ? options.map(c => `<option value="${c.id}">${'— '.repeat(c.depth)}${escapeHTML(c.name)}</option>`).join('')
    : '<option value="">Önce koleksiyon oluştur</option>';
  const items = watchlist.getItems();
  element<HTMLSelectElement>('collection-media').innerHTML = items.length
    ? items.map(item => `<option value="${toKey(item.media)}">${escapeHTML(item.media.title)} (${item.media.kind === 'movie' ? 'Film' : 'Dizi'})</option>`).join('')
    : '<option value="">Önce Listem bölümüne yapım ekle</option>';
  element<HTMLButtonElement>('collection-add-media').disabled = !options.length || !items.length;
  element('collection-count').textContent = String(roots.reduce((total, c) => total + c.getItemCount(), 0));
}

