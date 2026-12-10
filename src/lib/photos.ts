// Player cutouts (subject lifted out of the hero shoot in public/hero), matched by name.
// ponytail: a hard-coded list; add a photo_url column on players when organizers upload their own.
const PHOTOS: Record<string, string> = {
  'pablo virina': 'KI6A9757',
  'john michael ramos': 'KI6A9793',
  'lhans martinez': 'KI6A9805',
  'ico praico': 'KI6A9807',
  'zil hyde buenaventura': 'KI6A9815',
}

// Accents, case and extra spaces don't matter, so "Viriña" and "Virina" both match.
const key = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

export function playerPhoto(name: string): string | null {
  const file = PHOTOS[key(name)]
  return file ? `/hero/cutout/${file}.webp` : null
}
