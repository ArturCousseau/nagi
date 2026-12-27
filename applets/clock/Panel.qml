pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs
import qs.components

// Calendar panel (opens centred under the bar: the clock sits in the center section).
// 35b: the panels' one grammar.
//   header: "Calendar" 暦, no switch
//   today:  the day number, big (font.display, applet.valueSize, fg), then on its baseline
//           the date in words: "Saturday, December 2026" (applet.secondarySize, fgSubtle)
//           (layout.headline stacked: the day bigger, in the gradient; the date at the right)
//   a divider, then
//   nav:    ‹ month › over the full width: the shown month ("December"; the year is
//           added when it isn't the current one: "February 2027"), applet.itemSize
//   grid:   a row of day initials (textSmall, fgSubtle), then the weeks that hold the
//           month (4 to 6 rows); only the month's own days, the rest blank. Seven equal
//           columns, numbers in font.display, centred. Today = the stamp (color.active
//           filling the cell, number in activeFg). Scroll over the grid changes month.
//           settings.json clock.weekStart: "auto" (the locale's, default) | "sunday" | "monday".
//   footer: "Today" on the left (back to the current month), "Date & time settings"
//           on the right (`nagi settings open datetime`).
// The day turning over with the panel open moves the stamp and the big date (and the
// shown month, when it was the current one).
AppletPanel {
  id: root

  readonly property var locale: Qt.locale("en_US")
  readonly property int firstDay: Settings.clock.firstDay // 0 = Sunday

  // now: the system clock; `offsetMs` shifts it, for testing the day turning over
  // without touching the system date
  property real offsetMs: 0
  // test only (visual shots): NAGI_FIXED_TIME="2026-12-16T19:37:00" in the nested session
  // freezes this clock, so a shot never depends on the width of the time
  readonly property string _fixed: Quickshell.env("NAGI_NESTED") === "1" ? Quickshell.env("NAGI_FIXED_TIME") : ""
  readonly property date shownDate: _fixed !== "" ? new Date(_fixed) : clock.date
  readonly property date now: new Date(shownDate.getTime() + offsetMs)
  readonly property int todayYear: now.getFullYear()
  readonly property int todayMonth: now.getMonth()
  readonly property int todayDay: now.getDate()

  // the shown month
  property int viewYear: todayYear
  property int viewMonth: todayMonth
  readonly property bool onToday: viewYear === todayYear && viewMonth === todayMonth

  // follow the day turning over when the current month was the one shown
  property int _lastYear: todayYear
  property int _lastMonth: todayMonth
  onTodayMonthChanged: _followToday()
  onTodayYearChanged: _followToday()
  function _followToday() {
    if (viewYear === _lastYear && viewMonth === _lastMonth) {
      viewYear = todayYear
      viewMonth = todayMonth
    }
    _lastYear = todayYear
    _lastMonth = todayMonth
  }

  function shiftMonth(n) {
    const d = new Date(viewYear, viewMonth + n, 1)
    viewYear = d.getFullYear()
    viewMonth = d.getMonth()
  }

  function goToday() {
    viewYear = todayYear
    viewMonth = todayMonth
  }

  // [{ day, today }] (day 0 = blank), whole weeks only, from the week that holds day 1
  // to the one that holds the month's last day
  readonly property var days: {
    const first = new Date(viewYear, viewMonth, 1)
    const lead = (first.getDay() - firstDay + 7) % 7
    const length = new Date(viewYear, viewMonth + 1, 0).getDate()
    const cells = Math.ceil((lead + length) / 7) * 7
    const list = []
    for (let i = 0; i < cells; i++) {
      const day = i - lead + 1
      const inMonth = day >= 1 && day <= length
      list.push({ day: inMonth ? day : 0, today: inMonth && onToday && day === todayDay })
    }
    return list
  }

  readonly property var initials: {
    const days = ["S", "M", "T", "W", "T", "F", "S"]
    return days.slice(firstDay).concat(days.slice(0, firstDay))
  }

  title: "Calendar"
  kanji: "暦"
  switchVisible: false
  settingsLabel: "Date & time settings"
  settingsPage: "datetime"

  SystemClock {
    id: clock
    precision: SystemClock.Minutes
  }

  // ------------------------------------------------------------ today, big
  // layout.headline stacked (Akane): the day big with the theme's gradient (ValueText), the
  // date at the right end, on its baseline
  readonly property bool stacked: root.theme.layout.headline === "stacked"

  Item {
    id: stackedHead
    visible: root.stacked
    width: root.contentWidth

    readonly property string weekday: root.now.toLocaleString(root.locale, "dddd")
    readonly property string monthYear: root.now.toLocaleString(root.locale, "MMMM yyyy")
    // the date in the day's font, smaller; it doesn't fit beside the day: two lines (never elided)
    readonly property bool two: stackedDay.implicitWidth + root.theme.space.md + oneLine.implicitWidth > width
    // the date block's baseline (its last line), and how far the day sits below the head's top
    readonly property real dateBase: two ? weekdayLine.implicitHeight + monthLine.baselineOffset : oneLine.baselineOffset
    readonly property real dayY: Math.max(0, dateBase - stackedDay.baselineOffset)

    height: visible ? dayY + stackedDay.baselineOffset : 0

    ValueText {
      id: stackedDay
      y: stackedHead.dayY
      text: root.todayDay
    }

    // the one-line date; also measures it for the choice above
    ValueText {
      id: oneLine
      visible: !stackedHead.two
      anchors.right: parent.right
      y: stackedHead.dayY + stackedDay.baselineOffset - baselineOffset
      text: stackedHead.weekday + ", " + stackedHead.monthYear
      pixelSize: root.theme.applet.headlineDateSize
    }

    Column {
      visible: stackedHead.two
      anchors.right: parent.right
      y: stackedHead.dayY + stackedDay.baselineOffset - stackedHead.dateBase

      ValueText {
        id: weekdayLine
        x: parent.width - width
        text: stackedHead.weekday
        pixelSize: root.theme.applet.headlineDateSize
      }

      ValueText {
        id: monthLine
        x: parent.width - width
        text: stackedHead.monthYear
        pixelSize: root.theme.applet.headlineDateSize
      }
    }
  }

  Row {
    visible: !root.stacked
    spacing: root.theme.space.md

    Label {
      id: bigDay
      text: root.todayDay
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.applet.valueSize
      // digits have no descent: the row ends on the baseline
      height: baselineOffset
    }

    // on the big number's baseline
    Label {
      y: bigDay.baselineOffset - baselineOffset
      text: root.now.toLocaleString(root.locale, "dddd, MMMM yyyy")
      font.pixelSize: root.theme.applet.secondarySize
      color: root.theme.color.fgSubtle
    }
  }

  // ------------------------------------------------------------ divider
  PanelSection {
    divider: true
  }

  // ------------------------------------------------------------ month + grid
  Item {
    id: grid
    width: root.contentWidth
    height: column.implicitHeight

    readonly property real cellWidth: width / 7

    Column {
      id: column
      width: parent.width

      // ‹ month ›
      Item {
        width: parent.width
        height: root.theme.size.chip

        Label {
          anchors.centerIn: parent
          text: new Date(root.viewYear, root.viewMonth, 1)
            .toLocaleString(root.locale, root.viewYear === root.todayYear ? "MMMM" : "MMMM yyyy")
          font.pixelSize: root.theme.applet.itemSize
        }

        Repeater {
          model: [{ text: "‹", step: -1 }, { text: "›", step: 1 }]

          Item {
            id: arrow
            required property var modelData
            x: modelData.step < 0 ? 0 : parent.width - width
            width: root.theme.size.chip
            height: parent.height

            Label {
              anchors.centerIn: parent
              text: arrow.modelData.text
              font.family: root.theme.font.display
              color: arrowArea.containsMouse ? root.theme.color.fg : root.theme.color.fgSubtle
            }

            MouseArea {
              id: arrowArea
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: root.shiftMonth(arrow.modelData.step)
            }
          }
        }
      }

      Item { width: 1; height: root.theme.space.md }

      // day initials
      Row {
        Repeater {
          model: root.initials
          Label {
            required property string modelData
            width: grid.cellWidth
            horizontalAlignment: Text.AlignHCenter
            text: modelData
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.off
          }
        }
      }

      Grid {
        columns: 7

        Repeater {
          model: root.days

          Item {
            id: cell
            required property var modelData
            width: grid.cellWidth
            height: root.theme.applet.dayHeight

            // the stamp, filling the cell (space.xs / 2 in from each side)
            Rectangle {
              anchors.fill: parent
              anchors.margins: root.theme.space.xs / 2
              visible: cell.modelData.today
              radius: root.theme.radius.chip
              color: root.theme.color.active
            }

            Label {
              anchors.centerIn: parent
              visible: cell.modelData.day > 0
              text: cell.modelData.day
              font.family: root.theme.font.display
              font.weight: root.theme.font.displayWeight
              color: cell.modelData.today ? root.theme.color.activeFg : root.theme.color.fg
            }
          }
        }
      }
    }

    // scroll changes month: down / right = next. One step per 120 units (a wheel
    // notch); touchpads add up their small deltas.
    MouseArea {
      anchors.fill: parent
      acceptedButtons: Qt.NoButton
      property real acc: 0
      onWheel: wheel => {
        const d = wheel.angleDelta.y !== 0 ? -wheel.angleDelta.y : wheel.angleDelta.x
        acc += d
        while (acc >= 120) { acc -= 120; root.shiftMonth(1) }
        while (acc <= -120) { acc += 120; root.shiftMonth(-1) }
      }
    }
  }

  // ------------------------------------------------------------ footer: Today
  footerContent: FooterLink {
    text: "Today"
    onClicked: root.goToday()
  }
}
