import { useState } from 'react'

/** Códigos dos emblemas oficiais no servidor do Discord. A chave é o desenho local, usado sem internet. */
const OFICIAIS: Record<string, string> = {
  'discordnitro.svg': '2ba85e8026a8614b640c2837bcdfe21b',
  'discordstaff.svg': '5e74e9b61934fc1f67c65515d1f7e60d',
  'discordpartner.svg': '3f9748e53446a137a052f3454e2de41e',
  'hypesquadevents.svg': 'bf01d1073931f921909045f3a39fd264',
  'hypesquadbravery.svg': '8a88d63823d8a71cd5e390baa45efa02',
  'hypesquadbrilliance.svg': '011940fd013da3f7fb926e4a1cd2e618',
  'hypesquadbalance.svg': '3aa41de486fa12454c3761e8e223442e',
  'discordbughunter1.svg': '2717692c7dca7289b35297368a940dd0',
  'discordbughunter2.svg': '848f79194d4be5ff5f81505cbd0ce1e6',
  'activedeveloper.svg': '6bdc42827a38498929a4920da12695d9',
  'discordbotdev.svg': '6df5892e0f35b051f8b61eace34f4967',
  'discordmod.svg': 'fee1624003e2fee35cb398e125dc479b',
  'discordearlysupporter.svg': '7060786766c9c840eb3019e725d2b358',
  'nitro-bronze.svg': '4f33c4a9c64ce221936bd256c356f91f',
  'nitro-prata.svg': '4514fab914bdbfb4ad2fa23df76121a6',
  'nitro-ouro.svg': '2895086c18d5531d499862e41d1155a6',
  'nitro-platina.svg': '0334688279c8359120922938dcb1d6f8',
  'nitro-diamante.svg': '0d61871f72bb9a33a7ae568c1fb4f20a',
  'nitro-esmeralda.svg': '11e2d339068b55d3a506cff34d3780f3',
  'nitro-rubi.svg': 'cd5e2cfd9d7f27a8cdcd3e8a8d5dc9f4',
  'nitro-opala.svg': '5b154df19c53dce2af92c9b61e6be5e2',
  'boost-1.svg': '51040c70d4f20a921ad6674ff86fc95c',
  'boost-2.svg': '0e4080d1d333bc7ad29ef6528b6f2fb7',
  'boost-3.svg': '72bed924410c304dbe3d00a6e593ff59',
  'boost-4.svg': 'df199d2050d3ed4ebf84d64ae83989f8',
  'boost-5.svg': '996b3e870e8a22ce519b3a50e6bdd52f',
  'boost-6.svg': '991c9f39ee33d7537d9f408c3e53141e',
  'boost-7.svg': 'cb3ae83c15e970e8f3d410bc62cb8b99',
  'boost-8.svg': '7142225d31238f6387d9f09efaa02759',
  'boost-9.svg': 'ec92202290b48d0879b7413d2dde3bab',
}

const LOCAL = '/emblemas/'

/** Emblema do Discord: tenta o oficial e, se não carregar, usa o desenho local. */
export function Emblema({ url, nome = '', className }: { url: string; nome?: string; className?: string }) {
  const codigo = url.startsWith(LOCAL) ? OFICIAIS[url.slice(LOCAL.length)] : undefined
  const fontes = codigo ? [`https://cdn.discordapp.com/badge-icons/${codigo}.png`, url] : [url]
  const [falhas, setFalhas] = useState(0)
  const src = fontes[falhas]
  if (!src) return null
  return <img src={src} alt={nome} title={nome || undefined} className={className} draggable={false} onError={() => setFalhas((n) => n + 1)} />
}
