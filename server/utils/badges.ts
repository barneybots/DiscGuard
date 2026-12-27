
export interface Badge {
  name: string
  url: string
  tooltip: string
}

const LOCAL_ICON_OVERRIDE: Record<string, string> = {
  staff: '/emblemas/discordstaff.svg',
  partner: '/emblemas/discordpartner.svg',
  hypesquad: '/emblemas/hypesquadevents.svg',
  bug_hunter_level_1: '/emblemas/discordbughunter1.svg',
  bug_hunter_level_2: '/emblemas/discordbughunter2.svg',
  hypesquad_house_1: '/emblemas/hypesquadbravery.svg',
  hypesquad_house_2: '/emblemas/hypesquadbrilliance.svg',
  hypesquad_house_3: '/emblemas/hypesquadbalance.svg',
  early_supporter: '/emblemas/discordearlysupporter.svg',
  verified_developer: '/emblemas/discordbotdev.svg',
  certified_moderator: '/emblemas/discordmod.svg',
  active_developer: '/emblemas/activedeveloper.svg',
}

export function processProfileBadges(
  profileBadges: Array<{ id: string; description: string; icon: string; link?: string | null }>,
  _premiumSince?: string | null,
  _premiumGuildSince?: string | null,
): Badge[] {
  return profileBadges.map((b) => ({
    name: b.id,
    url: LOCAL_ICON_OVERRIDE[b.id] ?? `https://cdn.discordapp.com/badge-icons/${b.icon}.png`,
    tooltip: b.description,
  }))
}

const FLAG_BADGES: Record<number, Badge> = {
  1: { name: 'Staff', url: '/emblemas/discordstaff.svg', tooltip: 'Discord Staff' },
  2: { name: 'Partner', url: '/emblemas/discordpartner.svg', tooltip: 'Discord Partner' },
  4: { name: 'HypeSquad', url: '/emblemas/hypesquadevents.svg', tooltip: 'HypeSquad Events' },
  8: { name: 'BugHunter1', url: '/emblemas/discordbughunter1.svg', tooltip: 'Bug Hunter Level 1' },
  64: { name: 'HypeSquadBravery', url: '/emblemas/hypesquadbravery.svg', tooltip: 'HypeSquad Bravery' },
  128: { name: 'HypeSquadBrilliance', url: '/emblemas/hypesquadbrilliance.svg', tooltip: 'HypeSquad Brilliance' },
  256: { name: 'HypeSquadBalance', url: '/emblemas/hypesquadbalance.svg', tooltip: 'HypeSquad Balance' },
  512: { name: 'EarlySupporter', url: '/emblemas/discordearlysupporter.svg', tooltip: 'Early Supporter' },
  16384: { name: 'BugHunter2', url: '/emblemas/discordbughunter2.svg', tooltip: 'Bug Hunter Level 2' },
  131072: { name: 'VerifiedDeveloper', url: '/emblemas/discordbotdev.svg', tooltip: 'Early Verified Bot Developer' },
  262144: { name: 'CertifiedModerator', url: '/emblemas/discordmod.svg', tooltip: 'Discord Certified Moderator' },
  4194304: { name: 'ActiveDeveloper', url: '/emblemas/activedeveloper.svg', tooltip: 'Active Developer' },
}

const FLAG_ORDER = [1, 2, 4, 8, 16384, 64, 128, 256, 512, 131072, 262144, 4194304]

export function decodeBadges(publicFlags?: number, premiumType?: number): Badge[] {
  const badges: Badge[] = []

  if (premiumType && premiumType > 0) {
    badges.push({ name: 'Nitro', url: '/emblemas/discordnitro.svg', tooltip: 'Nitro' })
  }

  if (publicFlags) {
    for (const flag of FLAG_ORDER) {
      if ((publicFlags & flag) === flag && FLAG_BADGES[flag]) {
        badges.push(FLAG_BADGES[flag])
      }
    }
  }

  return badges
}
