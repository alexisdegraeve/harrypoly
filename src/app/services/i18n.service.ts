import { Injectable, signal } from '@angular/core';
import en from '../../data/i18n/en.json';
import fr from '../../data/i18n/fr.json';
import { CARD_BY_ID, GROUP_BY_ID } from '../data/card-catalog';
import type {
  CardDef,
  Language,
  LocalizedName,
  LogEntry,
  LogParam,
} from '../models/game.models';

type Dictionary = Record<string, unknown>;

const STORAGE_KEY = 'harrypoly.lang';

/** Traductions FR/EN de l'interface et du journal de partie. */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly dictionaries: Record<Language, Dictionary> = {
    fr: fr as Dictionary,
    en: en as Dictionary,
  };

  readonly lang = signal<Language>(this.initialLanguage());

  constructor() {
    this.applyDocumentLang(this.lang());
  }

  setLang(lang: Language): void {
    this.lang.set(lang);
    this.applyDocumentLang(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* stockage indisponible : on reste en mémoire */
    }
  }

  toggleLang(): void {
    this.setLang(this.lang() === 'fr' ? 'en' : 'fr');
  }

  /** Traduit une clé pointée (`game.hand`) avec interpolation `{param}`. */
  t(key: string, params?: Record<string, string | number>): string {
    const raw = this.lookup(key) ?? key;
    if (!params) return raw;
    return raw.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name];
      return value === undefined ? match : String(value);
    });
  }

  /** Nom localisé d'une entité de données (carte, groupe...). */
  name(localized: LocalizedName | undefined): string {
    if (!localized) return '';
    return localized[this.lang()];
  }

  cardName(card: string | CardDef): string {
    const def = typeof card === 'string' ? CARD_BY_ID.get(card) : card;
    return def ? this.name(def.name) : '';
  }

  groupName(groupId: string): string {
    const group = GROUP_BY_ID.get(groupId);
    return group ? this.name(group.name) : groupId;
  }

  /** Traduit une entrée de journal en résolvant les références cartes/groupes. */
  formatLog(entry: LogEntry): string {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(entry.params ?? {})) {
      params[key] = this.resolveParam(value);
    }
    return this.t(entry.key, params);
  }

  private resolveParam(value: LogParam): string | number {
    if (typeof value !== 'object') return value;
    if ('card' in value) return this.cardName(value.card);
    return this.groupName(value.group);
  }

  private lookup(key: string): string | undefined {
    let node: unknown = this.dictionaries[this.lang()];
    for (const part of key.split('.')) {
      if (typeof node !== 'object' || node === null) return undefined;
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === 'string' ? node : undefined;
  }

  private initialLanguage(): Language {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'fr' || stored === 'en') return stored;
      }
      if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')) {
        return 'en';
      }
    } catch {
      /* accès refusé : langue par défaut */
    }
    return 'fr';
  }

  private applyDocumentLang(lang: Language): void {
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
  }
}
