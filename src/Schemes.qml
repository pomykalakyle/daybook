import QtQuick

QtObject {
    required property string current
    readonly property var choices: [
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

    function scheme(name, base, panel, selection, accent, ink, alert) {
        return {name, base, panel, selection, accent, ink, alert}
    }
    readonly property int index: Math.max(0, choices.findIndex(s => s.name === current))
    readonly property var active: choices[index]
    function adjacent(step) {
        return choices[(index + step + choices.length) % choices.length].name
    }

    // Derive the quieter surfaces from the same pair of colors as the text.
    function mix(background: color, foreground: color, amount: real): color {
        return Qt.tint(background, Qt.rgba(foreground.r, foreground.g, foreground.b, amount))
    }
    readonly property color base: active.base
    readonly property color panel: active.panel
    readonly property color ink: active.ink
    readonly property color accent: active.accent
    readonly property color selected: active.selection
    readonly property color alert: active.alert
    readonly property color soft: mix(panel, ink, 0.72)
    readonly property color heading: mix(ink, accent, 0.27)
    readonly property color line: mix(panel, ink, 0.19)
    readonly property color stripe: mix(base, panel, 0.34)
    readonly property color header: mix(panel, ink, 0.045)
    readonly property color control: mix(panel, ink, 0.08)
    readonly property color hover: mix(panel, ink, 0.14)
    readonly property color highlight: mix(accent, "white", 0.3)
}
