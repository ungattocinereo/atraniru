type LocalizedText = { en: string; ru: string };

type AtraniStatistic = {
  id: 'buildings' | 'residents' | 'area' | 'cars' | 'beach';
  value: number;
  decimals: number;
  unit: LocalizedText;
  label: LocalizedText;
  source: string;
  year: number;
  url: string;
};

export const atraniStatistics = [
  {
    id: 'buildings',
    // Census variable E3, six sections of comune 065011: 91 + 26 + 3 + 1 + 2 + 1.
    value: 124,
    decimals: 0,
    unit: { en: '', ru: '' },
    label: { en: 'Residential buildings', ru: 'Жилые здания' },
    source: 'ISTAT · Censimento permanente, E3',
    year: 2021,
    url: 'https://www.istat.it/notizia/basi-territoriali-e-variabili-censuarie/',
  },
  {
    id: 'residents',
    value: 751,
    decimals: 0,
    unit: { en: '', ru: '' },
    label: { en: 'Residents on 1 January (estimate)', ru: 'Жители на 1 января (оценка)' },
    source: 'ISTAT · Popolazione residente al 1° gennaio',
    year: 2026,
    url: 'https://demo.istat.it/data/posas/POSAS_2026_it_065_Salerno.zip',
  },
  {
    id: 'area',
    // The regional municipal profile gives 120,042 m².
    value: 0.12,
    decimals: 2,
    unit: { en: 'km²', ru: 'км²' },
    label: { en: 'Municipal area', ru: 'Площадь коммуны' },
    source: 'Regione Campania · Scheda climatica comunale',
    year: 2024,
    url: 'https://prfesr2127.regione.campania.it/phocadownloadpap/userupload/SA/Salerno%20-%20Atrani.pdf',
  },
  {
    id: 'cars',
    value: 324,
    decimals: 0,
    unit: { en: '', ru: '' },
    label: { en: 'Registered passenger cars', ru: 'Зарегистрированные легковые автомобили' },
    source: 'ACI · Autoritratto, tav. 45',
    year: 2025,
    url: 'https://aci.gov.it/app/uploads/2026/06/Autoritratto-2025-OD.rar',
  },
  {
    id: 'beach',
    // PAD E.1, usable public-domain beach area after the shoreline and other exclusions.
    value: 3233,
    decimals: 0,
    unit: { en: 'm²', ru: 'м²' },
    label: { en: 'Usable beach area', ru: 'Полезная площадь пляжей' },
    source: 'Comune di Atrani · PAD, tav. E.1',
    year: 2025,
    url: 'https://mycity.s3.sbg.io.cloud.ovh.net/4868869/06_R06_AMBITI---PROPOSTA-PROGETTUALE.pdf#page=13',
  },
] as const satisfies readonly AtraniStatistic[];
