// Is a model server one of the operator's own, or someone else's?
//
// A hosted model is sent only the timeline's subtitles (hosted.js), so this
// errs that way: a server counts as local only when its address can be seen to
// be on this machine or a private network. Anything else is hosted, including a
// URL that cannot be read. AVE_LOCAL_MODEL_HOSTS (comma separated host names)
// names a server of your own that has a public-looking name.

// Loopback, private, link-local, and 100.64/10 (what Tailscale hands out).
function privateIpv4(host) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127) ||
    host === '0.0.0.0'
  )
}

// Loopback, unique local (fc00::/7) and link-local (fe80::/10).
const privateIpv6 = (host) => host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)

function namedLocal(host) {
  const listed = (process.env.AVE_LOCAL_MODEL_HOSTS || '')
    .toLowerCase()
    .split(',')
    .map((h) => h.trim())
  return listed.includes(host)
}

function localHost(host) {
  if (namedLocal(host)) return true
  if (host.startsWith('[')) return privateIpv6(host.slice(1, -1))
  if (privateIpv4(host)) return true
  // A name with no dot is a container, Kubernetes service or LAN name, and the
  // endings below are never given out on the public internet.
  return !host.includes('.') || /\.(localhost|local|internal|svc)$/.test(host)
}

// Ollama runs its "cloud" models on ollama.com, however local the server that
// takes the request: "gpt-oss:120b-cloud", "glm-4.6:cloud".
const cloudModel = (model) => /[:-]cloud$/i.test(String(model ?? ''))

export function isHosted({ url, model } = {}) {
  if (cloudModel(model)) return true
  try {
    return !localHost(new URL(url).hostname.toLowerCase())
  } catch {
    return true
  }
}
