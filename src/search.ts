import { MODELS } from './catalog';

export type Bike = { name: string; note: string; brand: string; ids: number[] }; // ids: indexes in MODELS, one per size
export type Hit = { bike: Bike; best: number; fits: Set<number> }; // best: the size to open by default; fits: sizes for the height

const ABC: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
/** Lower-case Latin words, so that «риот» finds Riot and "kukisvum" finds Кукисвумчорр. */
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[а-я]/g, (c) => ABC[c]!).replace(/(\d)[,.](\d)/g, '$1.$2').replace(/(20)(\d\d)–(\d\d)/g, '$1$2 $1$3').replace(/['’]/g, '').split(/[^a-z0-9.]+/).filter(Boolean);
const SAID: Record<string, string> = { Shulz: 'шульц шульз', Outleap: 'аутлип оутлип', Surly: 'сурли серли', Cube: 'куб кьюб', Kona: 'кона', Woom: 'вум', Benno: 'бенно', Strida: 'страйда стрида', Omnium: 'омниум омниюм', 'Riese & Müller': 'ризе мюллер мюлер muller mueller мультичарджер' };

export const BIKES: readonly Bike[] = [...new Set(MODELS.map((m) => m.bike))].map((name) => {
  const ids = MODELS.flatMap((m, i) => (m.bike === name ? [i] : [])).sort((a, b) => MODELS[a]!.base.seatTube - MODELS[b]!.base.seatTube); // MODELS is append-only, so a size may come later
  return { name, note: MODELS[ids[0]!]!.note, brand: /^(Riese & Müller|\S+)/.exec(name)![0], ids };
}).sort((a, b) => a.brand.localeCompare(b.brand));
const TEXT = new Map(BIKES.map((b) => [b, words(`${b.name} ${b.note} ${SAID[b.brand] ?? ''} ${b.ids.map((i) => MODELS[i]!.size).join(' ')}`)]));

/** Every word of the query must start a word of the bike or its sizes; with a height, only bikes with a size for it stay. */
export function search(query: string, height?: number): Hit[] {
  const q = words(query);
  return BIKES.flatMap((bike) => {
    if (!q.every((w) => TEXT.get(bike)!.some((t) => t.startsWith(w)))) return [];
    const fits = new Set(height ? bike.ids.filter((i) => { const t = MODELS[i]!.tall; return t && height >= t[0] && height <= t[1]; }) : []);
    if (height && !fits.size) return [];
    // The size named in the query wins, then the one whose height range has the rider closest to its middle, then the middle one.
    const score = (i: number) => {
      const { size, tall } = MODELS[i]!, named = words(size).filter((w) => q.includes(w)).length;
      return named * 1000 + (fits.has(i) ? 100 - Math.abs(height! - (tall![0] + tall![1]) / 2) : 0) - Math.abs(bike.ids.indexOf(i) - Math.floor(bike.ids.length / 2)) / 10;
    };
    return [{ bike, fits, best: bike.ids.reduce((a, b) => (score(b) > score(a) ? b : a)) }];
  });
}
