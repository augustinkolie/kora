// Données transmises par la page à son script autonome (îlot) : textes déjà dans la langue de la
// page et classes CSS (noms calculés par les modules CSS). Partagé par le serveur et les îlots.

export interface ApiMessages {
  networkError: string;
  errors: Record<string, string>;
}

export interface CheckoutData {
  lang: 'fr' | 'en';
  redirecting: string;
  messages: ApiMessages;
}

export interface RecoverData {
  messages: ApiMessages;
  copied: string;
}

export interface DownloadData {
  lang: 'fr' | 'en';
  texts: {
    recommended: string;
    detected: string;
    button: string;
    version: string;
    others: string;
    file: string;
    fileSize: string;
    checksum: string;
    none: string;
    unavailable: string;
    mac: string;
    mobile: string;
    megabytes: string;
    ia32Note: string;
    systems: Record<string, string>;
  };
  classes: Record<
    | 'section'
    | 'sectionTitle'
    | 'notice'
    | 'release'
    | 'muted'
    | 'button'
    | 'primary'
    | 'mono'
    | 'tableWrap'
    | 'table',
    string
  >;
}

/** Identifiant du bloc JSON des données de la page. */
export const ISLAND_DATA_ID = 'island-data';
