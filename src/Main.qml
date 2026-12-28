import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtCore

ApplicationWindow {
    id: win
    width: 1280
    height: 800
    minimumWidth: 480
    minimumHeight: 470
    visible: true
    title: "Daybook"
    Schemes { id: colors; current: prefs.schemeName }
    color: colors.base
    Material.theme: Material.Dark
    Material.accent: colors.accent
    Material.background: colors.panel
    Material.foreground: colors.ink

    readonly property int unit: Math.max(14, Math.round(win.font.pointSize * 1.3))
    readonly property bool stacked: width < 810
    readonly property var states: ["open", "waiting", "later", "done", "dismissed"]
    readonly property var tabs: [qsTr("Open"), qsTr("Waiting"), qsTr("Later"), qsTr("Done"), qsTr("Dismissed")]
    property int tab: 0
    property var groups: [[], [], [], [], []]
    property var rows: []
    property int selected: -1
    readonly property var task: rows[selected] || null
    property var positions: ({})
    property date today: new Date()
    property var undo: null
    property var redo: null
    Settings {
        id: prefs
        property string schemeName: "Dusk"
        property bool explain: false
        property real ratio: 0.59
        property real vertical: 0.5
    }

    function cycleScheme(step) {
        prefs.schemeName = colors.adjacent(step)
    }

    function dateLabel(value, relative) {
        if (!value) return ""
        const dt = Date.fromLocaleString(Qt.locale("en_US"), value, "yyyy-MM-dd")
        if (relative && dt.toDateString() === today.toDateString()) return qsTr("Today")
        const tomorrow = new Date(today)
        tomorrow.setDate(today.getDate() + 1)
        if (relative && dt.toDateString() === tomorrow.toDateString()) return qsTr("Tomorrow")
        return Qt.formatDate(dt, dt.getFullYear() === today.getFullYear() ? "MMM d" : "MMM d, yyyy")
    }
    function showTab(index) {
        if (index === tab || index < 0 || index >= tabs.length) return
        positions[tab] = {key: task?.id, list: table.contentY, detail: details.contentY}
        tab = index
        refresh(positions[index] || {list: 0, detail: 0})
    }
    function refresh(saved) {
        const old = saved || {key: task?.id, list: table.contentY, detail: details.contentY}
        const previousIndex = selected
        const all = backend.tasks
        today = new Date()
        groups = states.map(s => all.filter(t => t.status === s))
        for (let i = 1; i < groups.length; ++i) {
            if (i === 2)
                groups[i].sort((a,b) => (a.available || "9999").localeCompare(b.available || "9999"))
            else if (i >= 3)
                groups[i].sort((a,b) => b.history[0].at.localeCompare(a.history[0].at))
        }
        rows = groups[tab]
        let idx = rows.findIndex(t => t.id === old.key)
        if (idx < 0) idx = saved ? 0 : Math.max(0, previousIndex)
        selected = Math.min(idx, rows.length-1)
        const key = task?.id
        Qt.callLater(() => {
            if (task?.id !== key) return
            table.contentY = Math.min(old.list, Math.max(0, table.contentHeight-table.height))
            details.contentY = key === old.key ? Math.min(old.detail, Math.max(0,details.contentHeight-details.height)) : 0
        })
    }
    Component.onCompleted: refresh()
    onActiveChanged: if (active) { today = new Date(); backend.refresh() }
    Connections { target: backend; function onChanged() { win.refresh() } }
    function select(index) {
        if (index < 0 || index >= rows.length || selected === index) return
        selected = index
        details.contentY = 0
        const y = index * grid.rh
        if (y < table.contentY) table.contentY = y
        else if (y + grid.rh > table.contentY + table.height)
            table.contentY = y + grid.rh - table.height
    }
    function change(action) {
        if (!task) return
        const id = task.id
        if (backend.act(id, action)) {
            const updated = backend.tasks.find(t => t.id === id)
            undo = action === "reopen" ? null : {id, action, rev: updated.revision}
            redo = null
        }
    }
    function reverse(isRedo) {
        const entry = isRedo ? redo : undo
        if (!entry || backend.tasks.find(t => t.id === entry.id)?.revision !== entry.rev) return
        if (backend.act(entry.id, isRedo ? entry.action : "undo")) {
            entry.rev = backend.tasks.find(t => t.id === entry.id).revision
            undo = isRedo ? entry : null
            redo = isRedo ? null : entry
        }
    }

    component Copy: Text {
        color: colors.ink
        font.pixelSize: win.unit
        textFormat: Text.PlainText
        verticalAlignment: Text.AlignVCenter
        elide: Text.ElideRight
    }
    component Cmd: AbstractButton {
        id: button
        property bool primary: false
        padding: 9
        horizontalPadding: 14
        hoverEnabled: true
        implicitHeight: win.unit+20
        implicitWidth: contentItem.implicitWidth + 2 * horizontalPadding
        focusPolicy: Qt.NoFocus
        contentItem: Copy {
            text: button.text
            horizontalAlignment: Text.AlignHCenter
            color: button.primary ? colors.base : colors.ink
            font.weight: Font.Medium
        }
        background: Rectangle {
            color: button.primary ? (button.hovered ? colors.highlight : colors.accent)
                                  : (button.hovered ? colors.hover : colors.control)
            radius: Math.min(4,theme.radius)
            border.color: button.primary ? "transparent" : colors.line
        }
    }
    Shortcut { sequence: "T"; enabled: !help.visible; autoRepeat: false; onActivated: win.cycleScheme(1) }
    Shortcut { sequence: "Shift+T"; enabled: !help.visible; autoRepeat: false; onActivated: win.cycleScheme(-1) }
    Shortcut { sequence: "Q"; onActivated: Qt.quit() }
    Shortcut { sequence: "?"; onActivated: help.visible ? help.close() : help.open() }
    Shortcut { sequences: ["N", "Down"]; enabled: !help.visible; onActivated: win.select(win.selected + 1) }
    Shortcut { sequences: ["E", "Up"]; enabled: !help.visible; onActivated: win.select(win.selected - 1) }
    Shortcut { sequences: ["M", "Left"]; enabled: !help.visible; onActivated: win.showTab(win.tab - 1) }
    Shortcut { sequences: ["I", "Right"]; enabled: !help.visible; onActivated: win.showTab(win.tab + 1) }
    Shortcut { sequence: "Space"; enabled: !help.visible; onActivated: primary.clicked() }
    Shortcut { sequence: "D"; enabled: !help.visible && win.tab < 3; onActivated: win.change("dismiss") }
    Shortcut { sequence: "R"; enabled: !help.visible && win.tab === 0; onActivated: prefs.explain = !prefs.explain }
    Shortcut { sequences: [StandardKey.Undo]; enabled: !help.visible; onActivated: win.reverse(false) }
    Shortcut { sequences: [StandardKey.Redo]; enabled: !help.visible; onActivated: win.reverse(true) }
    Popup {
        id: help
        objectName: "help"
        anchors.centerIn: parent
        focus: true
        modal: true
        padding: 22
        background: Rectangle { color: colors.panel; border.color: colors.line }
        contentItem: Copy {
            lineHeight: 1.75
            text: qsTr("N / E    Next / previous task\nM / I    Previous / next tab\nSpace    Complete or reopen\nD    Dismiss\nR    Show or hide ranking\nT / Shift+T    Next / previous color scheme\nCtrl+Z / Ctrl+Shift+Z    Undo / redo completion or dismissal\n?    Shortcuts\nQ    Quit")
        }
    }
    ColumnLayout {
        anchors.fill: parent
        LayoutMirroring.enabled: Qt.locale().textDirection === Qt.RightToLeft
        LayoutMirroring.childrenInherit: true
        spacing: 0
        Rectangle {
            color: colors.panel
            Layout.fillWidth: true
            implicitHeight: win.unit+38
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: win.stacked ? 5 : 18
                anchors.rightMargin: 12
                spacing: 0
                Image { visible: !win.stacked; source: "qrc:/daybook.svg"; sourceSize: Qt.size(25,25) }
                Copy {
                    visible: !win.stacked
                    text: "Daybook"
                    Layout.leftMargin: 9
                    Layout.rightMargin: 24
                    font.pixelSize: win.unit+3
                    font.weight: Font.DemiBold
                    color: colors.heading
                }
                Repeater {
                    model: win.tabs
                    delegate: AbstractButton {
                        id: nav
                        required property int index
                        required property string modelData
                        objectName: "nav" + index
                        readonly property bool active: win.tab === index
                        Layout.fillHeight: true
                        implicitWidth: label.implicitWidth + (win.width < 540 ? 10 : win.width < 970 ? 15 : 30)
                        hoverEnabled: true
                        focusPolicy: Qt.NoFocus
                        onClicked: win.showTab(index)
                        contentItem: Row {
                            id: label
                            spacing: 6
                            leftPadding: win.width < 540 ? 5 : win.width < 970 ? 7 : 15
                            Copy {
                                height: parent.height
                                text: nav.modelData
                                color: nav.active ? colors.accent : colors.ink
                                font.weight: nav.active ? Font.DemiBold : Font.Normal
                            }
                            Copy {
                                height: parent.height
                                visible: win.width >= 650
                                text: win.groups[nav.index].length
                                color: nav.active ? colors.accent : colors.soft
                            }
                        }
                        background: Rectangle {
                            color: nav.hovered ? colors.control : "transparent"
                            Rectangle { anchors.bottom: parent.bottom; width: parent.width; height: 2; visible: nav.active; color: colors.accent }
                        }
                    }
                }
                Item { Layout.fillWidth: true }
                Copy { visible: win.width >= 1030; text: Qt.formatDate(win.today,"ddd, MMM d"); color: colors.soft; Layout.rightMargin: 14 }
                RowLayout {
                    Layout.rightMargin: 10
                    spacing: 0
                    component Cycle: Cmd {
                        id: cycle
                        required property int step
                        objectName: step < 0 ? "previousScheme" : "nextScheme"
                        text: step < 0 ? "‹" : "›"
                        horizontalPadding: 10
                        Accessible.name: step < 0 ? qsTr("Previous color scheme") : qsTr("Next color scheme")
                        ToolTip.visible: hovered
                        ToolTip.delay: 350
                        ToolTip.text: step < 0 ? qsTr("Previous color scheme (Shift+T)") : qsTr("Next color scheme (T)")
                        onClicked: win.cycleScheme(step)
                        contentItem: Copy {
                            text: cycle.text
                            font.pixelSize: win.unit+6
                            horizontalAlignment: Text.AlignHCenter
                        }
                    }
                    Cycle { step: -1 }
                    Rectangle {
                        Layout.preferredWidth: win.width < 570 ? 55 : 88
                        Layout.preferredHeight: win.unit+20
                        color: colors.base
                        Row {
                            anchors.centerIn: parent
                            spacing: 6
                            Row {
                                visible: win.width >= 570
                                anchors.verticalCenter: parent.verticalCenter
                                Rectangle { width: 5; height: 14; color: colors.selected }
                                Rectangle { width: 5; height: 14; color: colors.accent }
                                Rectangle { width: 5; height: 14; color: colors.ink }
                            }
                            Copy {
                                objectName: "schemeName"
                                text: colors.active.name
                                font.pixelSize: win.unit-1
                                font.weight: Font.Medium
                                color: colors.accent
                            }
                        }
                    }
                    Cycle { step: 1 }
                }
                Cmd { text: "?"; horizontalPadding: 9; onClicked: help.open() }
            }
        }
        Copy { visible: !!text; Layout.fillWidth: true; text: backend.error; color: colors.alert; padding: 10; wrapMode: Text.Wrap }
        SplitView {
            id: split
            Layout.fillWidth: true
            Layout.fillHeight: true
            orientation: win.stacked ? Qt.Vertical : Qt.Horizontal
            onResizingChanged: if (!resizing && width && height) {
                if (win.stacked) prefs.vertical = grid.height / height
                else prefs.ratio = grid.width / width
            }
            handle: Rectangle {
                objectName: "divider"
                implicitWidth: 9
                implicitHeight: 9
                color: colors.panel
                Rectangle {
                    anchors.centerIn: parent
                    width: win.stacked ? parent.width : (parent.SplitHandle.pressed ? 3 : 1)
                    height: win.stacked ? (parent.SplitHandle.pressed ? 3 : 1) : parent.height
                    color: parent.SplitHandle.pressed ? colors.soft : colors.line
                }
            }
            Item {
                id: grid
                objectName: "grid"
                SplitView.preferredWidth: split.width * prefs.ratio
                SplitView.preferredHeight: split.height * prefs.vertical
                SplitView.minimumWidth: win.stacked ? 0 : 390
                SplitView.minimumHeight: win.stacked ? 160 : 0
                readonly property int rh: win.unit + 25
                readonly property bool open: win.tab === 0
                readonly property bool showImpact: open && width >= 405
                readonly property bool showUrgency: open && width >= 475
                readonly property bool showEffort: open && width >= 535
                readonly property bool showNext: width >= (open ? 940 : 740) && win.tab < 3
                component Cell: Copy {
                    required property var lineData
                    color: lineData.header ? colors.soft : lineData.active ? colors.accent : colors.ink
                    font.pixelSize: win.unit - (lineData.header ? 1 : 0)
                    horizontalAlignment: Text.AlignHCenter
                    Layout.preferredWidth: grid.width < 670 ? 62 : 74
                    font.weight: lineData.active ? Font.DemiBold : Font.Normal
                    ToolTip.visible: tip.hovered && truncated
                    ToolTip.delay: 300
                    ToolTip.text: text
                    HoverHandler { id: tip }
                }
                component Line: RowLayout {
                    id: row
                    property var entry: null
                    property int rank: -1
                    property bool active: false
                    readonly property bool header: !entry
                    readonly property string stamp: header ? "" : win.tab >= 3 ? Qt.formatDate(new Date(entry.history[0].at), "yyyy-MM-dd")
                        : win.tab === 2 ? entry.available || "" : entry.due || ""
                    spacing: 0
                    Cell { lineData: row; visible: grid.open; Layout.preferredWidth: grid.width < 670 ? 31 : 42; text: row.header ? "#" : row.rank+1; color: row.active ? colors.accent : colors.soft }
                    Cell { lineData: row; Layout.leftMargin: grid.open ? 0 : 16; Layout.fillWidth: !grid.showNext; Layout.preferredWidth: grid.showNext ? Math.min(440, row.width*0.32) : 180; horizontalAlignment: Text.AlignLeft; text: row.header ? qsTr("Task") : row.entry.title }
                    Cell { lineData: row
                        Layout.preferredWidth: grid.width < 670 ? 94 : 110
                        text: row.header ? [qsTr("Due"), qsTr("Due"), qsTr("Available"), qsTr("Completed"), qsTr("Dismissed")][win.tab] : win.dateLabel(row.stamp,true)
                        color: row.stamp && win.tab < 2 && row.stamp <= Qt.formatDate(win.today,"yyyy-MM-dd") ? colors.alert : (row.active ? colors.accent : colors.soft)
                    }
                    Cell { lineData: row; visible: grid.showImpact; text: row.header ? qsTr("Impact") : row.entry.impact }
                    Cell { lineData: row; visible: grid.showUrgency; text: row.header ? qsTr("Urgency") : row.entry.urgency }
                    Cell { lineData: row; visible: grid.showEffort; text: row.header ? qsTr("Effort") : row.entry.effort }
                    Cell { lineData: row
                        visible: grid.showNext
                        Layout.leftMargin: 14
                        Layout.fillWidth: true
                        Layout.preferredWidth: 250
                        text: row.header ? (win.tab === 1 ? qsTr("Waiting for") : qsTr("Next step")) : row.entry.next
                        horizontalAlignment: Text.AlignLeft
                        color: colors.soft
                    }
                }
                Rectangle {
                    id: titles
                    width: parent.width
                    height: grid.rh
                    color: colors.header
                    Line { anchors.fill: parent; anchors.rightMargin: 9 }
                }
                Flickable {
                    id: table
                    anchors { top: titles.bottom; bottom: parent.bottom; left: parent.left; right: parent.right }
                    contentHeight: body.height
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar {}
                    Column {
                        id: body
                        width: table.width
                        Repeater {
                            model: win.rows
                            delegate: Rectangle {
                                id: stripe
                                required property var modelData
                                required property int index
                                objectName: "task"+index
                                width: body.width
                                height: grid.rh
                                readonly property bool chosen: index === win.selected
                                color: chosen ? colors.selected : over.hovered ? colors.hover : index % 2 ? colors.stripe : colors.base
                                Rectangle { height: parent.height; width: 3; visible: stripe.chosen; color: colors.accent }
                                Line { anchors.fill: parent; anchors.rightMargin: 9; entry: stripe.modelData; rank: stripe.index; active: stripe.chosen }
                                HoverHandler { id: over; cursorShape: Qt.PointingHandCursor }
                                TapHandler { onTapped: win.select(stripe.index) }
                            }
                        }
                    }
                    Copy { anchors.centerIn: parent; visible: !win.rows.length; text: qsTr("No tasks here"); color: colors.soft }
                }
            }
            Rectangle {
                id: side
                objectName: "side"
                SplitView.fillWidth: !win.stacked
                SplitView.fillHeight: win.stacked
                SplitView.minimumWidth: win.stacked ? 0 : 345
                SplitView.minimumHeight: win.stacked ? 190 : 0
                color: colors.panel
                Flickable {
                    id: details
                    anchors.fill: parent
                    contentHeight: page.height + 40
                    clip: true
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar {}
                    ColumnLayout {
                        id: page
                        readonly property var t: win.task || {}
                        readonly property bool reopen: win.tab >= 3 || win.tab === 2
                        visible: !!win.task
                        x: 20
                        y: 18
                        width: Math.min(details.width - 40, 960)
                        spacing: 15
                        Copy {
                            objectName: "heading"
                            text: page.t.title || ""
                            Layout.fillWidth: true
                            color: colors.heading
                            font.pixelSize: win.unit+6
                            font.weight: Font.DemiBold
                            wrapMode: Text.Wrap
                            elide: Text.ElideNone
                        }
                        Flow {
                            Layout.fillWidth: true
                            spacing: 16
                            visible: !!(page.t.due || page.t.repeatDays || page.t.available)
                            Copy {
                                visible: !!page.t.due
                                color: colors.alert
                                text: qsTr("Due %1").arg(win.dateLabel(page.t.due,false))
                            }
                            Copy {
                                visible: !!page.t.repeatDays
                                text: qsTr("Every %1 days").arg(page.t.repeatDays || 0)
                                color: colors.soft
                            }
                            Copy {
                                visible: !!page.t.available && win.tab === 2
                                text: qsTr("Available %1").arg(win.dateLabel(page.t.available,false))
                                color: colors.soft
                            }
                        }
                        ColumnLayout {
                            visible: !!page.t.next && win.tab < 3
                            Layout.fillWidth: true
                            spacing: 5
                            Copy { text: win.tab === 1 ? qsTr("Waiting for") : qsTr("Next step"); color: colors.soft }
                            Copy {
                                text: page.t.next || ""
                                Layout.fillWidth: true
                                wrapMode: Text.Wrap
                                elide: Text.ElideNone
                                lineHeight: 1.25
                                font.pixelSize: win.unit+1
                            }
                        }
                        RowLayout {
                            spacing: 9
                            Cmd {
                                id: primary
                                objectName: "primary"
                                primary: true
                                text: page.t.canUndo ? qsTr("Undo completion") : page.reopen ? qsTr("Reopen") : qsTr("Mark done")
                                onClicked: win.change(page.reopen ? "reopen" : "done")
                            }
                            Cmd { visible: win.tab < 3; text: qsTr("Dismiss"); onClicked: win.change("dismiss") }
                        }
                        Rectangle { Layout.fillWidth: true; implicitHeight: 1; color: colors.line }
                        RowLayout {
                            visible: grid.open && !grid.showEffort
                            Layout.fillWidth: true
                            spacing: 10
                            Repeater {
                                model: [qsTr("Impact"), qsTr("Urgency"), qsTr("Effort")]
                                delegate: ColumnLayout {
                                    required property int index
                                    required property string modelData
                                    spacing: 3
                                    Layout.preferredWidth: 90
                                    Copy { text: modelData; color: colors.soft; font.pixelSize: win.unit-1 }
                                    Copy {
                                        text: (page.t[["impact","urgency","effort"][index]] || 0) + " / 5"
                                        font.weight: Font.DemiBold
                                        font.pixelSize: win.unit+1
                                    }
                                }
                            }
                        }
                        Rectangle { visible: grid.open && !grid.showEffort; Layout.fillWidth: true; implicitHeight: 1; color: colors.line }
                        Copy {
                            text: qsTr("History")
                            color: colors.heading
                            font.pixelSize: win.unit+2
                            font.weight: Font.DemiBold
                        }
                        Repeater {
                            model: page.t.history || []
                            delegate: RowLayout {
                                id: changeRow
                                required property var modelData
                                Layout.fillWidth: true
                                spacing: 14
                                readonly property date instant: new Date(modelData.at)
                                Copy {
                                    text: Qt.formatDate(changeRow.instant,"MMM d")
                                    color: colors.soft
                                    Layout.preferredWidth: 57
                                    Layout.alignment: Qt.AlignTop
                                    ToolTip.visible: hover.hovered
                                    ToolTip.text: Qt.formatDateTime(changeRow.instant, changeRow.instant.getHours() === 0 && changeRow.instant.getMinutes() === 0 ? "MMM d, yyyy" : "MMM d, yyyy h:mm AP")
                                    HoverHandler { id: hover }
                                }
                                ColumnLayout {
                                    Layout.fillWidth: true
                                    spacing: 4
                                    Copy {
                                        text: changeRow.modelData.text
                                        Layout.fillWidth: true
                                        wrapMode: Text.Wrap
                                        elide: Text.ElideNone
                                        lineHeight: 1.2
                                    }
                                    Copy {
                                        visible: !!text
                                        Layout.fillWidth: true
                                        color: colors.soft
                                        font.pixelSize: win.unit-1
                                        text: changeRow.modelData.source || ""
                                    }
                                }
                            }
                        }
                        Rectangle { visible: grid.open; Layout.fillWidth: true; implicitHeight: 1; color: colors.line }
                        AbstractButton {
                            id: disclosure
                            objectName: "ranking"
                            Layout.fillWidth: true
                            implicitHeight: win.unit+12
                            visible: grid.open && !!page.t.reason
                            focusPolicy: Qt.NoFocus
                            hoverEnabled: true
                            contentItem: Copy {
                                color: disclosure.hovered ? colors.ink : colors.accent
                                text: (prefs.explain ? "▾  " : "▸  ") + qsTr("Why this ranking")
                            }
                            onClicked: prefs.explain = !prefs.explain
                        }
                        Copy {
                            visible: disclosure.visible && prefs.explain
                            text: (page.t.reason || "") + (page.t.urgency > page.t.baseUrgency ?
                                "\n" + qsTr("The deadline raised urgency from %1 to %2.").arg(page.t.baseUrgency).arg(page.t.urgency) : "")
                            wrapMode: Text.Wrap
                            Layout.fillWidth: true
                            elide: Text.ElideNone
                            lineHeight: 1.2
                        }
                    }
                }
            }
        }
    }
}
