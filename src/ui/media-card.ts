import { Media, MediaDetails } from '../core/models.js';
import { MediaFactorySelector } from '../core/factory.js';
import { WatchlistStore } from '../core/watchlist.js';
import { ICollectionNode, MediaCollection, MediaItemLeaf } from '../core/composite.js';

/** HTML metinlerini güvenli biçimde gösteren ortak arayüz yardımcıları. */
export const escapeHTML = (value: string): string => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
export const toKey = (m: MediaDetails): string => `${m.kind}:${m.id}`;
export const imgUrl = (path: string | null): string | null => path && /^\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(path) ? `https://image.tmdb.org/t/p/w500${path}` : null;
export const year = (date: string): string => /^\d{4}/.test(date) ? date.slice(0, 4) : 'Yıl bilinmiyor';


/** Bağımlılıklar tek sefer alınır; kart üretimi DOM değiştirmez. */
export function createMediaCardRenderer(factory: MediaFactorySelector, watchlist: WatchlistStore) {
return function mediaCard(details: MediaDetails, listMode: boolean): string {
  const media: Media = factory.create(details); // Factory Method oluşturma süreci aktif kullanılır
  const item = watchlist.getByKey(media.key);
  const poster = imgUrl(details.posterPath);
  const color = media.kind === 'movie' ? 'movie' : 'series';
  const image = poster
    ? `<img class="poster-image" src="${poster}" alt="${escapeHTML(media.title)} afişi" loading="lazy" referrerpolicy="no-referrer" />`
    : `<div class="poster-fallback ${color}"><span>${media.kind === 'movie' ? '◈' : '▣'}</span><strong>${escapeHTML(media.title)}</strong></div>`;
  const actions = listMode
    ? `<div class="card-actions"><select aria-label="${escapeHTML(media.title)} izleme durumu" data-action="status" data-key="${media.key}"><option value="planned" ${item?.status === 'planned' ? 'selected' : ''}>İzleyeceğim</option><option value="watching" ${item?.status === 'watching' ? 'selected' : ''}>İzliyorum</option><option value="completed" ${item?.status === 'completed' ? 'selected' : ''}>Tamamladım</option></select>
      <select aria-label="${escapeHTML(media.title)} kişisel puanı" data-action="rating" data-key="${media.key}"><option value="">Puan ver</option>${Array.from({ length: 10 }, (_, index) => `<option value="${index + 1}" ${item?.personalRating === index + 1 ? 'selected' : ''}>${index + 1}/10</option>`).join('')}</select>
      <button class="remove-btn" data-action="remove" data-key="${media.key}" title="Listeden çıkar" aria-label="Listeden çıkar">✕</button></div>`
    : `<button class="add-btn ${item ? 'already' : ''}" data-action="add" data-key="${media.key}" ${item ? 'disabled' : ''}>${item ? '✓ Listemde' : '+ Listeme ekle'}</button>`;
  return `<article class="media-card" data-key="${media.key}">
    <button class="poster-click" data-action="details" data-key="${media.key}" aria-label="${escapeHTML(media.title)} detayları"><div class="poster">${image}<span class="kind-pill">${media.getTypeLabel()}</span></div></button>
    <div class="card-body"><div class="card-meta"><span>${escapeHTML(year(details.releaseDate))}</span><span class="rating">★ ${Number.isFinite(details.voteAverage) ? details.voteAverage.toFixed(1) : '–'}</span></div>
    <button class="title-click" data-action="details" data-key="${media.key}">${escapeHTML(media.title)}</button><p>${escapeHTML(details.overview || 'Açıklama yok.')}</p>${actions}</div></article>`;
}
}

export function collectionNodeHTML(node: ICollectionNode): string {
  if (node instanceof MediaItemLeaf) {
    const key = toKey(node.media);
    return `<div class="collection-leaf"><button class="collection-film" data-action="details" data-key="${key}" title="Yapım detayını aç">${escapeHTML(node.name)}</button><span>${node.media.kind === 'movie' ? 'Film' : 'Dizi'}</span><button class="collection-delete" data-collection-delete="${node.id}" aria-label="Koleksiyondan çıkar">✕</button></div>`;
  }
  if (node instanceof MediaCollection) {
    return `<div class="collection-group"><div class="collection-group-head"><div>📁 <strong>${escapeHTML(node.name)}</strong><small>${node.getItemCount()} yapım (alt koleksiyonlar dâhil)</small></div><button class="collection-delete" data-collection-delete="${node.id}" aria-label="Koleksiyonu sil">Sil</button></div><div class="collection-children">${node.getChildren().length ? node.getChildren().map(collectionNodeHTML).join('') : '<p class="empty-small">Bu koleksiyon henüz boş.</p>'}</div></div>`;
  }
  return '';
}
