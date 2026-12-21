const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

type ClippingMetadata = {
  page?: string;
  location?: { from: number; to: number; display: string };
  createdDate?: Date;
};

/**
 * Reads the line under the title in My Clippings, e.g.
 * "- Seu destaque na página 12 | posição 218-219 | Adicionado: sexta-feira, 18 de dezembro de 2026 15:35:10"
 *
 * The clippings library mixes up page and location when only one is present in Portuguese, and
 * reads every Portuguese month as January.
 */
export const parseClippingMetadata = (line: string): ClippingMetadata => {
  const text = line.normalize('NFC').toLowerCase();

  const location =
    /(?:posi[çc][ãa]o|location|loc\.|posici[óo]n|emplacement|posizione)\s+(\d+)(?:\s*-\s*(\d+))?/.exec(
      text
    );
  const page = /(?:p[áa]gina|page)\s+([\divxlcdm]+)/.exec(text)?.[1];
  const date = /(\d{1,2}) de ([a-zç]+) de (\d{4})\D+(\d{1,2})\D+(\d{2})(?:\D+(\d{2}))?/.exec(
    text
  );
  const month = date ? MONTHS.indexOf(date[2]) : -1;

  return {
    page,
    location: location
      ? {
          from: Number(location[1]),
          to: Number(location[2] ?? location[1]),
          display: location[1],
        }
      : undefined,
    createdDate:
      month >= 0
        ? new Date(+date[3], month, +date[1], +date[4], +date[5], +(date[6] ?? 0))
        : undefined,
  };
};

/** The library stores the Kindle's local time as if it were UTC, which can shift the day */
export const utcToLocal = (date: Date | undefined): Date | undefined =>
  date &&
  new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds()
  );

/** "Bostrom, Nick" → "Nick Bostrom"; other formats and several authors in one name stay as is */
export const authorInReadingOrder = (author: string | undefined): string | undefined =>
  author
    ?.normalize('NFC')
    .split(';')
    .map((name) => {
      const parts = name.split(',').map((p) => p.trim());
      const isPair = parts.length === 2 && parts[0] !== '' && parts[1] !== '';
      const twoFullNames = isPair && parts.every((p) => p.includes(' '));
      return isPair && !twoFullNames ? `${parts[1]} ${parts[0]}` : name.trim();
    })
    .filter((name) => name !== '')
    .join('; ');
