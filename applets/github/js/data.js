// GitHub applet: what `gh` answers → review requests, my pull requests, notifications.
// Plain JS, no Qt globals, no imports (bin/nagi-extra-applets.mjs loads it too).

function parseTime(iso) {
  const t = Date.parse(iso || "")
  return isNaN(t) ? 0 : t
}

function pad(n) {
  return (n < 10 ? "0" : "") + n
}

// a review request's age: "14 min", "2 h", "9 d"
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

const KINDS = { PullRequest: "pull request", Issue: "issue", CheckSuite: "workflow", Release: "release",
  Discussion: "discussion", Commit: "commit" }

function notifications(list) {
  return (Array.isArray(list) ? list : []).map(n => ({
    title: String((n.subject && n.subject.title) || ""), repo: String((n.repository && n.repository.name) || ""),
    kind: KINDS[n.subject && n.subject.type] || "", unread: n.unread === true,
    url: pageUrl(n), updatedAt: String(n.updated_at || "") }))
}

// `gh search prs --json title,number,repository,url,updatedAt`
function reviews(list) {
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
