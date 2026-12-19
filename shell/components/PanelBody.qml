import QtQuick
import qs

// Common body of an applet panel ("empty" style: no border, background and space only).
// Applets use it through AppletPanel (`applet: true`); dialogs use it directly.
//   header:  PanelHeader: title + kanji, PixelSwitch (optional); `headerContent` items sit
//            left of the switch
//   content: the panel's own items (default property), contentWidth wide
//   footer:  PanelFooter: the link `settingsLabel`, shown when `settingsPage` names a
//            Settings page: a click emits settingsLinkClicked(page); the applet panel's
//            host (applets/PanelHost) closes the panel and runs `nagi settings open <page>`.
//            Nothing here imports qs.applets: the greeter's copy carries components/
//            without applets/ (40a2: a greeter that didn't start).
//            `footerContent` items sit on the footer's left; the link then moves right.
//            `footerVisible: false` drops the footer (the system menu 凪 has none)
// `applet` (35b, the panels' one grammar, tokens.md "applet.*"): applet.width (bodyWidth
// overrides it: Notifications), padding applet.paddingTop / paddingX / paddingBottom, header
// · body · footer applet.zoneGap apart, the body's sections stacked with no gap of their own
// (PanelSection brings its divider). Title applet.titleSize, kanji applet.kanjiSize, the
// header switch applet.switch*; footer: the light action (12) left, the settings link (13)
// right.
// Dialogs (`applet: false`): panel.width / dialog.width, panel.padding all round,
// space.md between the zones and between the body's items, title size.text.
// `dimmed` (the switch is off) greys the title (color.off); the panel greys its own items.
Item {
  id: root

  property bool applet: false
  property string title: ""
  property string kanji: ""
  property bool switchVisible: true
  property bool switchChecked: false
  property bool dimmed: false
  signal switchToggled()
  property string settingsLabel: "Settings"
  property string settingsPage: ""
  signal settingsLinkClicked(string page)
  // a link of the panel's own in the same place ("Admin console"): click: externalClicked
  property string externalLabel: ""
  signal externalClicked()
  property bool footerVisible: true

  default property alias content: body.data
  // items placed in the header, left of the switch
  property alias headerContent: header.content
  // items placed in the footer, left; the settings link then sits on the right
  property alias footerContent: footer.content
  // applet.width / panel.width; dialogs pass dialog.width, Notifications its own
  property real bodyWidth: applet ? Theme.applet.width : Theme.panel.width
  // layout.dialog "akane": the dialogs' own padding, gaps and title (dialog.*)
  readonly property bool dialogLook: !applet && Theme.layout.dialog === "akane"
  readonly property real padX: applet ? Theme.applet.paddingX : dialogLook ? Theme.dialog.paddingX : Theme.panel.padding
  readonly property real padTop: applet ? Theme.applet.paddingTop : dialogLook ? Theme.dialog.paddingY : Theme.panel.padding
  readonly property real padBottom: applet ? Theme.applet.paddingBottom : dialogLook ? Theme.dialog.paddingY : Theme.panel.padding
  readonly property real contentWidth: bodyWidth - 2 * padX

  implicitWidth: bodyWidth
  implicitHeight: column.implicitHeight + padTop + padBottom

  Rectangle {
    anchors.fill: parent
    radius: Theme.radius.panel
    color: Theme.color.bgAlt

    SurfaceBorder {}
  }

  Column {
    id: column
    x: root.padX
    y: root.padTop
    width: root.contentWidth
    spacing: root.applet ? Theme.applet.zoneGap : root.dialogLook ? Theme.dialog.zoneGap : Theme.space.md

    PanelHeader {
      id: header
      width: parent.width
      applet: root.applet
      dialogLook: root.dialogLook
      title: root.title
      kanji: root.kanji
      switchVisible: root.switchVisible
      switchChecked: root.switchChecked
      dimmed: root.dimmed
      onSwitchToggled: root.switchToggled()
    }

    Column {
      id: body
      width: parent.width
      spacing: root.applet ? 0 : root.dialogLook ? Theme.dialog.bodyGap : Theme.space.md
    }

    PanelFooter {
      id: footer
      visible: root.footerVisible
      width: parent.width
      applet: root.applet
      linkText: root.settingsPage !== "" ? root.settingsLabel : root.externalLabel
      onLinkClicked: root.settingsPage !== "" ? root.settingsLinkClicked(root.settingsPage) : root.externalClicked()
    }
  }
}
