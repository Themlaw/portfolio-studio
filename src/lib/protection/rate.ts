/**
 * Limite de débit des images (lot 140) : compteur en mémoire par adresse, fenêtre glissante d'une minute.
 *
 * Fenêtre glissante approchée par deux tranches d'une minute (la tranche en cours plus la part restante de la précédente) :
 * deux entiers par adresse. Mémoire bornée : les entrées périmées sont purgées, et au-delà de MAX_KEYS les plus anciennes sont écartées.
 */
const WINDOW_MS = 60_000;
export const MAX_KEYS = 50_000;
const PURGE_AT = 20_000;

type Entry = { win: number; count: number; prev: number };

export class RateLimiter {
  private entries = new Map<string, Entry>();
  private purgedWin = -1;

  /**
   * Enregistre une demande. `limit` : demandes par minute (0 = pas de limite).
   * Refusée (allowed false) : elle n'est pas comptée, et `retryAfter` donne un délai en secondes.
   */
  hit(key: string, limit: number, nowMs: number = Date.now()): { allowed: boolean; retryAfter: number } {
    if (limit <= 0) return { allowed: true, retryAfter: 0 };
    const win = Math.floor(nowMs / WINDOW_MS);
    let e = this.entries.get(key);
    if (!e) {
      // Au plus un parcours complet par fenêtre : sinon chaque nouvelle adresse parcourrait toute la table.
      if (this.entries.size >= MAX_KEYS) this.evict();
      else if (this.entries.size >= PURGE_AT && this.purgedWin !== win) this.purge(win);
      e = { win, count: 0, prev: 0 };
      this.entries.set(key, e);
    } else if (e.win !== win) {
      e.prev = e.win === win - 1 ? e.count : 0;
      e.count = 0;
      e.win = win;
    }
    const elapsed = (nowMs % WINDOW_MS) / WINDOW_MS;
    const estimate = e.prev * (1 - elapsed) + e.count;
    if (estimate + 1 > limit) {
      const retryAfter = Math.min(60, Math.max(1, Math.ceil((WINDOW_MS - (nowMs % WINDOW_MS)) / 1000)));
      return { allowed: false, retryAfter };
    }
    e.count++;
    return { allowed: true, retryAfter: 0 };
  }

  private purge(win: number) {
    this.purgedWin = win;
    for (const [k, e] of this.entries) if (e.win < win - 1) this.entries.delete(k);
    if (this.entries.size >= MAX_KEYS) this.evict();
  }

  /** Plafond dur : les entrées les plus anciennes (ordre d'insertion) sont écartées jusqu'à la moitié du plafond. */
  private evict() {
    let drop = this.entries.size - Math.floor(MAX_KEYS / 2);
    for (const k of this.entries.keys()) {
      if (drop-- <= 0) break;
      this.entries.delete(k);
    }
  }

  get size(): number {
    return this.entries.size;
  }
}

/** Limiteur du processus (partagé entre les modules d'un même processus). */
export const mediaLimiter: RateLimiter = ((globalThis as { __mediaLimiter?: RateLimiter }).__mediaLimiter ??= new RateLimiter());
