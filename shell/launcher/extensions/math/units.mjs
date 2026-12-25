// The units Math knows (47b): what a person may type (English and Portuguese, symbols), the
// name `qalc` gets, the symbol shown and the dimension, so that a conversion is checked
// before and after qalc. Exact spelling first ("Mb" is a megabit), then in lower case ("mb":
// megabyte). A name may be two things ("pounds": weight or money): the other side decides.

// dimension: { base: exponent }
const D = (s) => Object.fromEntries(s.split(" ").filter(Boolean).map(p => {
  const [k, n] = p.split("^")
  return [k, n ? Number(n) : 1]
}))
const LEN = D("L"), AREA = D("L^2"), VOL = D("L^3"), MASS = D("M"), TIME = D("T"), TEMP = D("K"), INFO = D("B"),
  SPEED = D("L T^-1"), FORCE = D("M L T^-2"), ENERGY = D("M L^2 T^-2"), POWER = D("M L^2 T^-3"),
  PRESS = D("M L^-1 T^-2"), FREQ = D("T^-1"), ANGLE = D("A"), CURR = D("I"), VOLT = D("M L^2 T^-3 I^-1"), RATE = D("B T^-1")
const MONEY = D("$")

const exact = new Map()
const lower = new Map()
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
const add = (map, given, u) => {
  const name = fold(given)
  if (!map.has(name)) map.set(name, [])
  if (!map.get(name).includes(u)) map.get(name).push(u)
}
export const units = []
// how qalc writes a unit, where it is none of the names above ("kW·h")
export const written = new Map()
function unit(q, symbol, dim, names, more = {}) {
  const u = { q, symbol, dim, ...more }
  units.push(u)
  for (const n of [symbol, ...names.split(",").map(x => x.trim()).filter(Boolean)]) {
    add(exact, n, u)
    add(lower, n.toLowerCase(), u)
  }
  for (const n of more.out || []) written.set(n, u)
  return u
}

// length
unit("mm", "mm", LEN, "millimeter,millimeters,millimetre,millimetres,milimetro,milimetros")
unit("cm", "cm", LEN, "centimeter,centimeters,centimetre,centimetres,centimetro,centimetros")
unit("dm", "dm", LEN, "decimeter,decimeters,decimetro,decimetros")
unit("km", "km", LEN, "kms,kilometer,kilometers,kilometre,kilometres,quilometro,quilometros")
unit("m", "m", LEN, "meter,meters,metre,metres,metro,metros,mts")
unit("um", "µm", LEN, "um,μm,micron,microns,micrometer,micrometers,micrometro,micrometros")
unit("nm", "nm", LEN, "nanometer,nanometers,nanometro,nanometros")
unit("inch", "in", LEN, "inch,inches,polegada,polegadas,pol,″,\"")
unit("foot", "ft", LEN, "foot,feet,pe,pes,′")
unit("yard", "yd", LEN, "yard,yards,yds,jarda,jardas")
unit("mile", "mi", LEN, "mile,miles,milha,milhas")
unit("nautical_mile", "nmi", LEN, "nauticalmile,milhanautica")
unit("lightyear", "ly", LEN, "lightyear,lightyears,anoluz")
unit("au", "au", LEN, "AU")
// area, volume
unit("hectare", "ha", AREA, "hectare,hectares")
unit("acre", "acre", AREA, "acres")
unit("mL", "ml", VOL, "mL,milliliter,milliliters,millilitre,millilitres,mililitro,mililitros")
unit("cL", "cl", VOL, "cL,centiliter,centiliters,centilitro,centilitros")
unit("dL", "dl", VOL, "dL,deciliter,deciliters,decilitro,decilitros")
unit("L", "l", VOL, "L,liter,liters,litre,litres,litro,litros,lt,lts")
unit("gallon", "gal", VOL, "gallon,gallons,galao,galoes")
unit("liq_qt", "qt", VOL, "quart,quarts", { out: ["liq_qt"] })
unit("liq_pt", "pint", VOL, "pt,pints", { out: ["liq_pt"] })
const cup = unit("cup", "cup", VOL, "cups,xicara,xicaras")
unit("fl_oz", "fl oz", VOL, "floz", { out: ["fl_oz"] })
unit("tablespoon", "tbsp", VOL, "tablespoon,tablespoons")
unit("teaspoon", "tsp", VOL, "teaspoon,teaspoons")
// weight
unit("mg", "mg", MASS, "milligram,milligrams,miligrama,miligramas")
unit("ug", "µg", MASS, "ug,μg,mcg,microgram,micrograms,micrograma,microgramas")
unit("kg", "kg", MASS, "kgs,kilo,kilos,quilo,quilos,kilogram,kilograms,quilograma,quilogramas")
unit("g", "g", MASS, "gram,grams,gramme,grammes,grama,gramas,gr")
unit("tonne", "t", MASS, "ton,tons,tonne,tonnes,tonelada,toneladas")
const lb = unit("pound", "lb", MASS, "lbs,pound,pounds,libra,libras")
unit("ounce", "oz", MASS, "ounce,ounces,onca,oncas")
unit("stone", "st", MASS, "stone,stones")
unit("carat", "ct", MASS, "carat,carats,quilate,quilates")
// time
unit("ns", "ns", TIME, "nanosecond,nanoseconds,nanossegundo,nanossegundos")
unit("us", "µs", TIME, "us,μs,microsecond,microseconds,microssegundo,microssegundos")
unit("ms", "ms", TIME, "millisecond,milliseconds,milissegundo,milissegundos")
unit("s", "s", TIME, "sec,secs,second,seconds,seg,segs,segundo,segundos")
unit("minute", "min", TIME, "mins,minute,minutes,minuto,minutos")
unit("hour", "h", TIME, "hr,hrs,hour,hours,hora,horas")
unit("day", "d", TIME, "day,days,dia,dias")
unit("week", "wk", TIME, "week,weeks,wks,semana,semanas")
unit("month", "month", TIME, "months,mo,mes,meses")
unit("year", "year", TIME, "years,yr,yrs,ano,anos,y", { out: ["a_j"] })
// temperature
unit("°C", "°C", TEMP, "C,celsius,centigrade,ºC,oC,degC")
unit("°F", "°F", TEMP, "F,fahrenheit,ºF,oF,degF")
unit("K", "K", TEMP, "kelvin,kelvins")
// data
unit("bit", "bit", INFO, "bits,b")
for (const [p, en] of [["k", "kilo"], ["M", "mega"], ["G", "giga"], ["T", "tera"], ["P", "peta"]]) {
  unit(p + "B", p + "B", INFO, (p === "k" ? "KB," : "") + en + "byte," + en + "bytes")
  unit(p + "bit", p + "bit", INFO, p + "b," + en + "bit," + en + "bits")
  unit(p + "bit/s", p + "bit/s", RATE, p + "bps")
  unit(p + "B/s", p + "B/s", RATE, p + "Bps")
}
for (const [p, en] of [["Ki", "kibi"], ["Mi", "mebi"], ["Gi", "gibi"], ["Ti", "tebi"], ["Pi", "pebi"]])
  unit(p + "B", p + "B", INFO, en + "byte," + en + "bytes")
unit("byte", "B", INFO, "byte,bytes")
// speed, force, energy, power, pressure, frequency, angle, electricity
unit("km/hour", "km/h", SPEED, "kmh,kph,kmph")
unit("mile/hour", "mph", SPEED, "mph")
unit("m/s", "m/s", SPEED, "mps")
unit("knot", "kn", SPEED, "knot,knots,kt,kts,no,nos")
unit("N", "N", FORCE, "newton,newtons")
unit("kN", "kN", FORCE, "")
unit("J", "J", ENERGY, "joule,joules")
unit("kJ", "kJ", ENERGY, "kilojoule,kilojoules,quilojoule,quilojoules")
unit("MJ", "MJ", ENERGY, "megajoule,megajoules")
unit("kcal", "kcal", ENERGY, "kilocalorie,kilocalories,quilocaloria,quilocalorias", { out: ["kcal_th"] })
unit("cal", "cal", ENERGY, "calorie,calories,caloria,calorias", { out: ["cal_th"] })
unit("Wh", "Wh", ENERGY, "", { out: ["W·h"] })
unit("kWh", "kWh", ENERGY, "", { out: ["kW·h"] })
unit("Btu", "Btu", ENERGY, "BTU,btus")
unit("eV", "eV", ENERGY, "electronvolt,electronvolts")
unit("mW", "mW", POWER, "milliwatt,milliwatts")
unit("W", "W", POWER, "watt,watts")
unit("kW", "kW", POWER, "kilowatt,kilowatts,quilowatt,quilowatts")
unit("MW", "MW", POWER, "megawatt,megawatts")
unit("horsepower", "hp", POWER, "horsepower")
unit("Pa", "Pa", PRESS, "pascal,pascals")
unit("hPa", "hPa", PRESS, "")
unit("kPa", "kPa", PRESS, "")
unit("MPa", "MPa", PRESS, "")
unit("bar", "bar", PRESS, "bars")
unit("mbar", "mbar", PRESS, "", { out: ["millibar"] })
unit("psi", "psi", PRESS, "")
unit("atm", "atm", PRESS, "")
unit("mmHg", "mmHg", PRESS, "")
unit("Hz", "Hz", FREQ, "hertz")
unit("kHz", "kHz", FREQ, "")
unit("MHz", "MHz", FREQ, "")
unit("GHz", "GHz", FREQ, "")
unit("deg", "°", ANGLE, "deg,degs,degree,degrees,grau,graus,º")
unit("rad", "rad", ANGLE, "radian,radians,radiano,radianos")
unit("A", "A", CURR, "amp,amps,ampere,amperes")
unit("mA", "mA", CURR, "")
unit("V", "V", VOLT, "volt,volts")
unit("mV", "mV", VOLT, "")
unit("kV", "kV", VOLT, "")

// money: code → what people type in any case, the symbol; the others by their code, in capitals
// (or in lower case where it isn't a word)
const CURRENCIES = {
  USD: ["$", "US$,U$,dollar,dollars,dolar,dolares,bucks"], EUR: ["€", "euro,euros"], BRL: ["R$", "real,reais"],
  GBP: ["£", "sterling,quid"], JPY: ["¥", "yen,yens,iene,ienes"], BTC: ["₿", "bitcoin,bitcoins"],
  CAD: ["CA$", "C$"], AUD: ["A$", "AU$"], CHF: ["", ""], CNY: ["", "yuan,yuans,rmb"], INR: ["₹", "rupee,rupees"], MXN: ["MX$", ""],
  ARS: ["", ""], CLP: ["", ""], COP: ["", ""], PEN: ["", ""], UYU: ["", ""], PYG: ["₲", ""], BOB: ["", ""], KRW: ["₩", "won"],
  SEK: ["", ""], NOK: ["", ""], DKK: ["", ""], PLN: ["zł", "zloty"], CZK: ["Kč", ""], HUF: ["", ""], RON: ["", ""], TRY: ["₺", "lira,liras"],
  ILS: ["₪", "shekel,shekels"], ZAR: ["", ""], NZD: ["NZ$", ""], SGD: ["", ""], HKD: ["HK$", ""], THB: ["฿", ""], IDR: ["", ""],
  MYR: ["", ""], PHP: ["₱", ""], RUB: ["₽", "ruble,rubles"], UAH: ["₴", ""], AED: ["", ""], SAR: ["", ""], TWD: ["", ""], VND: ["₫", ""], EGP: ["", ""], ISK: ["", ""]
}
for (const [code, [symbol, names]] of Object.entries(CURRENCIES)) {
  const u = unit(code, code, MONEY, names, { currency: true, sign: symbol })
  if (symbol !== "") add(exact, symbol, u)
}
const gbp = exact.get("GBP")[0]
for (const n of ["pound", "pounds", "libra", "libras"]) for (const m of [exact, lower]) add(m, n, gbp)
void cup; void lb

// what a name can be: [unit] ([] unknown)
export function lookup(name) {
  const n = fold(String(name))
  return exact.get(n) || lower.get(n.toLowerCase()) || []
}

export function times(a, b, n = 1) {
  const out = { ...a }
  for (const k of Object.keys(b)) {
    out[k] = (out[k] || 0) + b[k] * n
    if (out[k] === 0) delete out[k]
  }
  return out
}

export function sameDim(a, b) {
  const ka = Object.keys(a), kb = Object.keys(b)
  return ka.length === kb.length && ka.every(k => a[k] === b[k])
}
