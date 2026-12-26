/**
 * Convert immutable DSH session events to the plain-text transcript sent to
 * the user's memory model. Only direct human user messages are included;
 * synthetic user-role injections (system prompt context, tool output, etc.)
 * are deliberately filtered out by `source.kind === 'user'`.
 */

function textFromContent(content) {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
    .trim()
}

export function extractMessageText(message) {
  return textFromContent(message?.content)
}

export function extractTranscript(events) {
  if (!Array.isArray(events)) return ''
  const lines = []
  for (const event of events) {
    if (!event || typeof event.type !== 'string') continue
    if (event.type === 'user/message') {
      const message = event.data
      if (message?.source?.kind !== 'user') continue
      const text = extractMessageText(message)
      if (text) lines.push(`USER:\n${text}`)
      continue
    }
    if (event.type === 'assistant/message') {
      const message = event.data?.message
      const text = extractMessageText(message)
      if (text) lines.push(`ASSISTANT:\n${text}`)
    }
  }
  return lines.join('\n\n').trim()
}

// Best-effort detection of a direct user request to remember a fact. False
// positives only cost one extra summary call; false negatives fall back to the
// normal 120-character accumulation threshold.
const EXPLICIT_REMEMBER_REQUEST = /(?:请|帮我|麻烦|务必|一定|千万)?\s*(?:记住|记下|记一下|记下来|记着)|(?:请|帮我|务必|一定)\s*记得|(?:别|不要|勿)\s*(?:忘记|忘掉|忘了)|\b(?:please\s+)?remember\b|\b(?:don'?t|do not) forget\b|\bkeep (?:this|that|it) in mind\b|\bsave (?:this|that|it)(?:\s+(?:to|into|in|as)\s+(?:your\s+)?memory)?\b/i

export function hasExplicitRememberRequest(events) {
  if (!Array.isArray(events)) return false
  for (const event of events) {
    if (!event || event.type !== 'user/message') continue
    const message = event.data
    if (message?.source?.kind !== 'user') continue
    const text = extractMessageText(message)
    if (text && EXPLICIT_REMEMBER_REQUEST.test(text)) return true
  }
  return false
}

export function clampTranscript(text, maxChars = 24_000) {
  if (text.length <= maxChars) return text
  const headLength = Math.min(4000, Math.floor(maxChars * 0.25))
  const tailLength = maxChars - headLength - 80
  return `${text.slice(0, headLength)}\n\n… (older transcript omitted) …\n\n${text.slice(text.length - tailLength)}`
}
