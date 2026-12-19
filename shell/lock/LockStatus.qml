import QtQuick
import Quickshell
import Quickshell.Networking
import qs
import qs.components
import qs.services

// Akane's status line at the lock screen's bottom left (the canvas's Lock): the battery
// (icon, "82%"), the network (its icon, the Wi-Fi's name), "N new" for the notifications that
// wait, and the keyboard layout, lowercase. In the display font, lock.statusSize, the items
// lock.statusGap apart; an item with nothing to say (no battery, no network, no news) is left out.
// Nothing here is a control: the lock screen has none but the password field.
Row {
  id: root

  property var screen: null

  spacing: Theme.lock.statusGap

  readonly property var wifiDevice: (Networking.devices ? Networking.devices.values : [])
                                      .find(d => d.type === DeviceType.Wifi) ?? null
  readonly property string ssid: {
    if (!Networking.wifiEnabled || root.wifiDevice === null) return ""
    const n = root.wifiDevice.networks.values.find(n => n.connected)
    return n ? n.name : ""
  }

  Row {
    visible: Battery.present
    spacing: Theme.space.sm

    BatteryIcon {
      anchors.verticalCenter: parent.verticalCenter
      level: Battery.level
      charging: Battery.charging
      color: Battery.charging ? Theme.color.charging : Theme.color.fg
      knockout: Theme.color.bg
    }

    StatusText { text: Battery.percent + "%" }
  }

  Row {
    visible: netWidget.status === Loader.Ready && !(netWidget.item && netWidget.item.hidden === true)
    spacing: Theme.space.sm

    // the bar's own network widget (its icon says wired / Wi-Fi / off), from the repo
    Loader {
      id: netWidget
      anchors.verticalCenter: parent.verticalCenter
      Component.onCompleted: setSource("file://" + Quickshell.shellDir + "/../applets/network/Widget.qml", {
        backendData: null, settings: { muted: true }, theme: Theme, screen: root.screen, panelOpen: false
      })
      onStatusChanged: if (status === Loader.Error) console.warn("lock: network widget failed to load")
    }

    StatusText { visible: root.ssid !== ""; text: root.ssid }
  }

  Row {
    visible: Notifications.unreadCount > 0
    spacing: Theme.space.sm

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: "bell"
      size: Theme.lock.statusIcon
      color: Theme.color.fg
    }

    StatusText { text: Notifications.unreadCount + " new" }
  }

  StatusText {
    visible: text !== ""
    color: Theme.color.fgMuted
    text: keyboard.code.toLowerCase()
  }

  KeyboardLayout { id: keyboard }
}
