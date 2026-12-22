import test from 'node:test';
import assert from 'node:assert/strict';
import { CineTrackFacade } from '../dist/src/services/cinetrack-facade.js';
import { MediaFactorySelector, MovieFactory, SeriesFactory } from '../dist/src/core/factory.js';
import { CommandManager } from '../dist/src/core/command.js';
import { WatchlistStore } from '../dist/src/core/watchlist.js';

const media = { id: 157336, kind: 'movie', title: 'Interstellar', overview:'', releaseDate:'2014-11-05', posterPath:null, backdropPath:null, voteAverage:8.5, genreIds:[] };
const storage = () => {const values = new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};};
const build = () => {
  const store = new WatchlistStore(storage());
  const commands = new CommandManager();
  const catalog = {getCastMembers:async()=>[{name:'Matthew McConaughey',character:'Cooper',profilePath:null}]};
  const factory = new MediaFactorySelector(new MovieFactory(),new SeriesFactory());
  return {facade:new CineTrackFacade(catalog,factory,store,commands),store,commands};
};
test('Facade: film, oyuncu ve kişisel liste bilgileri tek akışta birleştirilir',async()=>{
  const {facade} = build();
  const detail = facade.prepareDetails(media);
  assert.equal(detail.media.getTypeLabel(),'Film');
  assert.equal(detail.watchlistItem,null);
  assert.equal((await detail.castPromise)[0].character,'Cooper');
});
test('Facade: detay ekranından ekle, durum değiştir ve puanla; Command undo çalışır',()=>{
  const {facade,commands,store} = build();
  assert.equal(facade.addToWatchlist(media,'watching'),true);
  assert.equal(facade.addToWatchlist(media,'watching'),false);
  assert.equal(facade.updateStatus('movie:157336','completed'),true);
  assert.equal(facade.updateRating('movie:157336',9),true);
  assert.equal(facade.prepareDetails(media).watchlistItem.personalRating,9);
  assert.equal(commands.undo(),true);
  assert.equal(store.getByKey('movie:157336').personalRating,null);
  assert.equal(commands.undo(),true);
  assert.equal(store.getByKey('movie:157336').status,'watching');
});
