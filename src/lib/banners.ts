export type TeamBannerTheme = 'pythons' | 'stallions' | 'default'

const THEMES: Record<string, TeamBannerTheme> = {
  pythons: 'pythons',
  stallions: 'stallions',
}

const ASSETS: Partial<Record<TeamBannerTheme, string>> = {
  pythons: '/banners/python-scales.webp',
}

const key = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ')

export function teamBannerTheme(teamName: string | null | undefined): TeamBannerTheme {
  if (!teamName) return 'default'
  return THEMES[key(teamName)] ?? 'default'
}

export function teamBannerAsset(theme: TeamBannerTheme): string | null {
  return ASSETS[theme] ?? null
}
