// GitHub applet: what `gh` answers → review requests, unread notifications, my pull requests,
// the issues assigned to me; and the words the panel says about them.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

// what one query brings at most (the API's own limit for notifications): this many may be more
var LIMIT = 50
// the rows a section of the panel shows
var ROWS = 5

// where "N more on GitHub" goes
var PAGES = {
  review: "https://github.com/pulls/review-requested",
  notifications: "https://github.com/notifications?query=is%3Aunread",
  mine: "https://github.com/pulls",
  issues: "https://github.com/issues/assigned"
}

function parseTime(iso) {
  const t = Date.parse(iso || "")
  return isNaN(t) ? 0 : t
}

function pad(n) {
  return (n < 10 ? "0" : "") + n
}

// the age of a review request or an issue: "14 min", "2 h", "9 d"
function age(iso, now) {
  const t = parseTime(iso)
  if (!t) return ""
  const min = Math.max(1, Math.floor((now - t) / 60000))
  if (min < 60) return min + " min"
  if (min < 1440) return Math.floor(min / 60) + " h"
  return Math.floor(min / 1440) + " d"
}

// a notification's moment: today "18:42", "yesterday", else "9 d"
function when(iso, now) {
  const t = parseTime(iso)
  if (!t) return ""
  const d = new Date(t), n = new Date(now)
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000)
  if (days <= 0) return pad(d.getHours()) + ":" + pad(d.getMinutes())
  return days === 1 ? "yesterday" : days + " d"
}

// only github.com pages are ever opened
function validUrl(u) {
  return /^https:\/\/github\.com\/[A-Za-z0-9_.\/#?=&%-]*$/.test(String(u || ""))
}

// the page of a notification (its subject carries an API URL, or none)
function pageUrl(n) {
  const repo = "https://github.com/" + ((n.repository && n.repository.full_name) || "")
  const api = String((n.subject && n.subject.url) || "")
  const type = (n.subject && n.subject.type) || ""
  const m = /\/repos\/[^/]+\/[^/]+\/(pulls|issues|commits)\/([0-9a-f]+)$/.exec(api)
  let url = repo
  if (m) url = repo + "/" + (m[1] === "pulls" ? "pull" : m[1] === "commits" ? "commit" : "issues") + "/" + m[2]
  else if (type === "CheckSuite") url = repo + "/actions"
  else if (type === "Discussion") url = repo + "/discussions"
  else if (type === "Release") url = repo + "/releases"
  return validUrl(url) ? url : "https://github.com/notifications"
}

// GitHub's reasons that don't read well on their own; any other one goes without its "_"
const REASONS = { review_requested: "review", ci_activity: "workflow", assign: "assigned" }

function reasonText(reason) {
  const r = String(reason || "")
  return Object.prototype.hasOwnProperty.call(REASONS, r) ? REASONS[r] : r.replace(/_/g, " ").trim()
}

// `notifications` (the unread ones). id: the thread's, for `nagi github read`
function notifications(list) {
  return (Array.isArray(list) ? list : []).map(n => ({
    id: String(n.id || ""), title: String((n.subject && n.subject.title) || ""),
    repo: String((n.repository && n.repository.name) || ""), reason: String(n.reason || ""),
    url: pageUrl(n), updatedAt: String(n.updated_at || "") }))
}

function validId(id) {
  return /^[0-9]+$/.test(String(id || ""))
}

// "2026-12-05T10:00:00Z" (or with an offset, or a fraction) → the same in UTC and whole seconds;
// "" when it is no such moment (30 February, 25:00)
function moment(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)$/.exec(String(iso || ""))
  if (!m) return ""
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  const t = Date.parse(m[0])
  if (isNaN(t) || day.getUTCMonth() !== +m[2] - 1 || day.getUTCDate() !== +m[3]) return ""
  return new Date(t).toISOString().replace(/\.\d+Z$/, "Z")
}

// how far a reading of the notifications goes: the newest one's time and 1 s, by GitHub's own
// clock. What comes later is not part of it. "" with none
function reach(list) {
  const newest = list.reduce((t, n) => Math.max(t, parseTime(n.updatedAt)), 0)
  return newest ? moment(new Date(newest + 1000).toISOString()) : ""
}

// "3", or "50+" when the query came back full
function count(n) {
  return n >= LIMIT ? LIMIT + "+" : String(n)
}

// the panel's header: "3 unread · 1 review"
function summary(unread, reviews) {
  return [unread ? count(unread) + " unread" : "", reviews ? count(reviews) + (reviews === 1 ? " review" : " reviews") : ""]
    .filter(s => s).join(" · ")
}

// the line under a section's rows, "" when they are all there
function more(total) {
  return total > ROWS ? (total - ROWS) + (total >= LIMIT ? "+" : "") + " more on GitHub" : ""
}

// `gh search prs|issues --json title,number,repository,url,updatedAt`
function found(list) {
  return (Array.isArray(list) ? list : []).filter(p => validUrl(p.url)).map(p => ({
    title: String(p.title || ""), repo: String((p.repository && p.repository.name) || ""), number: p.number,
    url: p.url, updatedAt: String(p.updatedAt || "") }))
}

// the GraphQL search of my open pull requests (bin/nagi-extra-applets.mjs), with the checks
function mine(json) {
  const nodes = (json && json.data && json.data.search && json.data.search.nodes) || []
  return nodes.filter(p => p && validUrl(p.url)).map(p => {
    const commit = p.commits && p.commits.nodes && p.commits.nodes[0] && p.commits.nodes[0].commit
    const state = commit && commit.statusCheckRollup ? commit.statusCheckRollup.state : ""
    return { title: String(p.title || ""), repo: String((p.repository && p.repository.name) || ""), number: p.number,
      url: p.url, draft: p.isDraft === true,
      checks: state === "SUCCESS" ? "pass" : state === "FAILURE" || state === "ERROR" ? "fail" : state ? "pending" : "" }
  })
}

function prMeta(p) {
  if (p.draft) return "draft"
  return p.checks === "pass" ? "checks ✓" : p.checks === "fail" ? "checks ✕" : p.checks === "pending" ? "checks …" : ""
}
