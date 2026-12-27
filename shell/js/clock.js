// The clock's format and the week's first day (settings.json clock.*): a choice, or "auto",
// which follows the system's locale (LC_TIME, else LANG) by its country, whatever the
// language of the interface. One table here instead of Qt's or Node's locale data, so the
// shell and `nagi locale` always say the same. No locale, C or POSIX, or one without a
// country: 24-hour, Monday. Plain JS, no Qt globals, no imports.

// from Unicode CLDR 48 (THIRD_PARTY.md): the countries that write 2:00 pm…
var HOUR12 = ("AE AG AL AR AS AU BB BD BH BM BN BO BS BT CA CL CO CR CU CY DJ DM DO DZ EC EG EH ER ET FJ FM GD GH GM GR GT GU "
  + "GY HK HN IN IQ JM JO KH KI KN KP KR KW KY LB LC LR LS LY MH MO MP MR MW MX MY NA NI NZ OM PA PE PG PH PK PR PS PW PY "
  + "QA SA SB SD SG SL SO SS SV SY SZ TC TD TN TO TT TW UM US UY VC VE VG VI VU WS YE ZM").split(" ")
// …but not in this language
var HOUR24_IN = ["fr_CA", "ku_SY"]
// the week's first day where it isn't Monday (0 = Sunday, as Date.getDay)
var SUNDAY = ("AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN IS JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE "
  + "PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW").split(" ")
var FRIDAY = ["MV"]
var SATURDAY = "AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY".split(" ")

var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

// the environment's LC_TIME and LANG → "pt_BR", or "" (none, C, POSIX)
function localeName(lcTime, lang) {
  const name = String(lcTime || lang || "").split(".")[0].split("@")[0]
  return name === "C" || name === "POSIX" ? "" : name
}

// what a locale uses → { hour12, firstDay }
function ofLocale(name) {
  const parts = String(name || "").split("_")
  const country = parts.length > 1 ? parts[parts.length - 1] : ""
  return {
    hour12: HOUR12.indexOf(country) >= 0 && HOUR24_IN.indexOf(name) < 0,
    firstDay: SUNDAY.indexOf(country) >= 0 ? 0 : SATURDAY.indexOf(country) >= 0 ? 6 : FRIDAY.indexOf(country) >= 0 ? 5 : 1
  }
}

// clock.format; anything but the two choices is "auto"
function hour12(format, locale) {
  return format === "12h" ? true : format === "24h" ? false : ofLocale(locale).hour12
}

// the time as every clock of Nagi writes it (Qt's format; the lock, the greeter, the toasts)
function timeFormat(hour12) {
  return hour12 ? "h:mm ap" : "HH:mm"
}

// the same without Qt (the launcher's backends): "16:45", "4:45 pm"
function timeText(date, hour12) {
  const h = date.getHours(), m = (date.getMinutes() < 10 ? "0" : "") + date.getMinutes()
  return hour12 ? (h % 12 || 12) + ":" + m + (h < 12 ? " am" : " pm") : (h < 10 ? "0" : "") + h + ":" + m
}

// clock.weekStart, as Date.getDay's number; anything but the two choices is "auto"
function firstDay(weekStart, locale) {
  return weekStart === "sunday" ? 0 : weekStart === "monday" ? 1 : ofLocale(locale).firstDay
}

// the settings page's lines: what Automatic is on this system
function automaticText(what, locale) {
  const o = ofLocale(locale)
  return "Automatic is " + (what === "clock" ? (o.hour12 ? "12-hour" : "24-hour") : DAYS[o.firstDay])
    + (locale === "" ? " (no system locale)" : " (" + locale + ")")
}
