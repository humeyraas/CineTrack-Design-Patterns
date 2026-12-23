import { MediaDetails } from '../core/models.js';
import { CineTrackFacade } from '../services/cinetrack-facade.js';
import { escapeHTML, imgUrl, year } from './media-card.js';

const element = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`HTML öğesi bulunamadı: ${id}`);
  return found as T;
};

/** Detay diyaloğunun HTML ve asenkron oyuncu yükleme sorumluluğu. */
export class DetailsController {
  private requestId = 0;
  constructor(
    private readonly facade: CineTrackFacade,
    private readonly find: (key: string) => MediaDetails | undefined,
    private readonly notice: (message: string) => void
  ) {}
  async open(key: string): Promise<void> {
  const details = this.find(key);
  if (!details) return this.notice('Yapım bulunamadı.');
  const requestId = ++this.requestId;
  // Facade: model, liste üyeliği ve oyuncu isteği tek yerden hazırlanır.
  const { media, watchlistItem, castPromise } = this.facade.prepareDetails(details);
  const poster = imgUrl(details.posterPath);
  const savedControls = watchlistItem
    ? `<div class="detail-watchlist"><strong>Listemde</strong>
      <label>İzleme durumu <select data-action="detail-status" data-key="${media.key}">
        <option value="planned" ${watchlistItem.status === 'planned' ? 'selected' : ''}>İzleyeceğim</option>
        <option value="watching" ${watchlistItem.status === 'watching' ? 'selected' : ''}>İzliyorum</option>
        <option value="completed" ${watchlistItem.status === 'completed' ? 'selected' : ''}>Tamamladım</option>
      </select></label>
      <label>Puanım <select data-action="detail-rating" data-key="${media.key}">
        <option value="">Puan yok</option>
        ${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${watchlistItem.personalRating === i + 1 ? 'selected' : ''}>${i + 1}/10</option>`).join('')}
      </select></label></div>`
    : `<button class="primary-btn" data-action="detail-add" data-key="${media.key}">+ Listeme ekle</button>`;
  element('details-content').innerHTML = `<div class="detail-layout"><div class="detail-poster">${poster ? `<img src="${poster}" alt="${escapeHTML(media.title)} afişi" />` : `<div class="poster-fallback ${media.kind === 'movie' ? 'movie' : 'series'}"><span>◈</span><strong>${escapeHTML(media.title)}</strong></div>`}</div><div class="detail-text"><span class="eyebrow">${media.getTypeLabel().toUpperCase()} · ${media.getDateLabel().toUpperCase()} ${escapeHTML(year(details.releaseDate))}</span><h2>${escapeHTML(media.title)}</h2><span class="detail-rating">★ ${Number.isFinite(details.voteAverage) ? details.voteAverage.toFixed(1) : '–'} / 10</span><p>${escapeHTML(details.overview)}</p>${savedControls}<h3>Oyuncular</h3><div id="cast-list" class="cast-list">Oyuncular yükleniyor…</div></div></div>`;
  const dialog = element<HTMLDialogElement>('details-modal');
  if (!dialog.open) dialog.showModal();
  try {
    const cast = await castPromise;
    if (requestId !== this.requestId || !dialog.open) return;
    element('cast-list').innerHTML = cast.length
      ? `<div class="cast-grid">${cast.map(actor => {
          const photo = actor.profilePath && /^\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(actor.profilePath)
            ? `https://image.tmdb.org/t/p/w185${actor.profilePath}` : null;
          return `<div class="cast-member">${photo ? `<img src="${photo}" alt="${escapeHTML(actor.name)}" loading="lazy" />` : '<div class="cast-placeholder">★</div>'}<strong>${escapeHTML(actor.name)}</strong><small>${escapeHTML(actor.character)}</small></div>`;
        }).join('')}</div>`
      : 'Oyuncu bilgisi bulunamadı.';
  } catch {
    if (requestId === this.requestId && dialog.open) element('cast-list').textContent = 'Oyuncu bilgisi alınamadı.';
  }
}
}
