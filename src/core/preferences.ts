import { WatchStatus } from "./models.js";

/** Kullanıcı tercihlerini saklamak için gerekli en küçük depolama sözleşmesi. */
export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type ThemePreference = "dark" | "light";
export type SortPreference = "newest" | "rating" | "title";
export interface PreferenceSnapshot {
  theme: ThemePreference;
  defaultStatus: WatchStatus;
  sort: SortPreference;
}

const DEFAULTS: PreferenceSnapshot = {
  theme: "dark",
  defaultStatus: "planned",
  sort: "newest"
};

/**
 * GoF Singleton: uygulamada tek bir UserPreferences nesnesi bulunur.
 * Private constructor ile dışarıdan `new` engellenir; tek örnek getInstance ile alınır.
 * Bütün ekranlar aynı tema, varsayılan liste ve sıralama tercihlerini kullanır.
 * Kullanıcının tercihleri tarayıcının localStorage alanına yazılır.
 */
export class UserPreferences {
  private static instance: UserPreferences | null = null;
  private readonly storageKey = "cinetrack-preferences-v1";
  private state: PreferenceSnapshot;

  private constructor(private readonly storage: PreferenceStorage) {
    this.state = this.load();
  }

  static getInstance(storage?: PreferenceStorage): UserPreferences {
    if (UserPreferences.instance === null) {
      if (!storage) throw new Error("İlk getInstance çağrısında depolama belirtilmeli.");
      UserPreferences.instance = new UserPreferences(storage);
    }
    return UserPreferences.instance;
  }

  /** Dışarıya kopya verilir, böylece sınıf dışından durum değiştirilemez. */
  getSnapshot(): PreferenceSnapshot { return { ...this.state }; }

  setTheme(theme: ThemePreference): void {
    if (theme !== "dark" && theme !== "light") return;
    this.save({ ...this.state, theme });
  }

  setDefaultStatus(defaultStatus: WatchStatus): void {
    if (!["planned", "watching", "completed"].includes(defaultStatus)) return;
    this.save({ ...this.state, defaultStatus });
  }

  setSort(sort: SortPreference): void {
    if (!["newest", "rating", "title"].includes(sort)) return;
    this.save({ ...this.state, sort });
  }

  private save(next: PreferenceSnapshot): void {
    this.state = next;
    try { this.storage.setItem(this.storageKey, JSON.stringify(next)); }
    catch { /* Tarayıcı depolamayı engellese bile tercihler bu oturumda çalışır. */ }
  }

  private load(): PreferenceSnapshot {
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(this.storageKey) ?? "null");
      if (!parsed || typeof parsed !== "object") return { ...DEFAULTS };
      const value = parsed as Partial<PreferenceSnapshot>;
      return {
        theme: value.theme === "light" || value.theme === "dark" ? value.theme : DEFAULTS.theme,
        defaultStatus: value.defaultStatus === "planned" || value.defaultStatus === "watching" || value.defaultStatus === "completed"
          ? value.defaultStatus : DEFAULTS.defaultStatus,
        sort: value.sort === "newest" || value.sort === "rating" || value.sort === "title" ? value.sort : DEFAULTS.sort
      };
    } catch { return { ...DEFAULTS }; }
  }
}
