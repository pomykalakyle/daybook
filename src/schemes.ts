function scheme(name: string, base: string, panel: string, selected: string, accent: string, ink: string, alert: string) {
  return { name, base, panel, selected, accent, ink, alert }
}

const markers = ["#62cdff", "#ffbb55", "#cd98ff", "#59e6a0", "#ff799f"]
const extraMarkers = ["#f1ef73", "#839aff", "#ff9064", "#55ede3"]
const goldenAngle = 180 * (3 - Math.sqrt(5))

export function goalColors(goals: readonly { id: string }[]) {
  const colors = new Map<string, string>()
  const used = new Set<number>()
  for (const { id } of goals) {
    if (colors.size >= markers.length) {
      const index = colors.size - markers.length
      colors.set(id, extraMarkers[index] ?? `hsl(${index * goldenAngle % 360}deg 74% 73%)`)
      continue
    }
    // Start at the goal's preferred swatch and take the next free one on a collision.
    let hash = 0
    for (const letter of id) hash = (Math.imul(31, hash) + letter.charCodeAt(0)) >>> 0
    let index = hash % markers.length
    while (used.has(index)) index = (index + 1) % markers.length
    used.add(index)
    colors.set(id, markers[index])
  }
  return colors
}

export const schemes = [
  scheme("Dusk",   "#101221", "#1c2038", "#41406a", "#ffcf77", "#f1f0ff", "#ff9d98"),
  scheme("Fjord",  "#0b1b26", "#152f40", "#194863", "#8ddcff", "#edf9ff", "#ffb583"),
  scheme("Ember",  "#21120f", "#351d17", "#592c21", "#ff9c78", "#fff0e6", "#ffdf88"),
  scheme("Iris",   "#181229", "#281f40", "#473069", "#d4b1ff", "#f5efff", "#ffb18d"),
  scheme("Moss",   "#151b0f", "#26301a", "#3b501f", "#c1ef82", "#f4f9e7", "#ffb58a"),
  scheme("Ink",    "#090909", "#191919", "#414141", "#ffffff", "#efefef", "#ffb092"),
  scheme("Ruby",   "#240e18", "#391625", "#60233a", "#ff9cb8", "#ffeff2", "#ffda8b"),
  scheme("Lagoon", "#071e21", "#113336", "#105054", "#72ede4", "#e4fbfa", "#ffbe91"),
  scheme("Clay",   "#21190f", "#352a1d", "#51412b", "#eed4a0", "#fff6e5", "#ffa18d"),
  scheme("Cobalt", "#0a1128", "#142452", "#1c3983", "#97bcff", "#f0f5ff", "#ffad80"),
  scheme("Orchid", "#200f26", "#351a3d", "#582c5b", "#f3a6fc", "#ffedff", "#ffcb92"),
  scheme("Pine",   "#0b1c16", "#142f23", "#214c34", "#83e6a5", "#e9f9eb", "#ffc17c")
]
