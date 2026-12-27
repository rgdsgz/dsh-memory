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

// A recall question asks the assistant to recite what it already knows. It
// must not be fed back through automatic summarization as if the user had
// freshly asserted those facts again. The broad patterns below are used only
// together with `summarySkipReason`: explicit save requests always win.
const RECALL_QUESTION = /(?:回忆|回想)[^。！？\n]{0,40}(?:记忆|记得|要求|约定|偏好|习惯|规则|说过|提过|记过|记下)|^\s*(?:请|帮我)?(?:回忆|回想)[一下下]?\s*[。！？?]*\s*$|(?:你|您)?还记得|(?:你|您)记得|之前(?:说过|提过|要求过|让我|叫你|跟|告诉|吩咐|交代)|我(?:对|跟|给)你(?:有)?(?:过)?(?:什么|哪些|啥)?(?:要求|约定|规矩|偏好|习惯)|我有什么(?:要求|约定|规矩|偏好|习惯)|(?:有哪些|有什么|记得)(?:记忆|要求|约定|偏好|习惯)|(?:说说|说一下|讲讲|复述|列出|整理)[^。！？\n]{0,15}记忆|\b(?:do you|did you) (?:remember|recall)\b|\b(?:what|which) (?:do you (?:remember|recall)|did i (?:ask|tell|say|request|mention|instruct)|have i (?:asked|told|said|requested|mentioned|instructed)|are (?:my|your|the) (?:memories|preferences|requirements|instructions))\b|\b(?:what|which) (?:did|do|have) i (?:ask|tell|request|instruct)(?:ed)?(?: you)? to (?:remember|recall)\b|\b(?:list|show|tell me|recall|remember)\b[^.?!\n]{0,30}\b(?:memories|what i (?:asked|said|told|requested)|your memory)\b/i

export function isRecallQuestion(text) {
  return typeof text === 'string' && RECALL_QUESTION.test(text)
}

/**
 * Decide whether a completed turn must be kept out of automatic memory
 * summarization. `null` means normal summarization may proceed.
 *
 * - A turn that calls `memory_save` already handled its durable write through
 *   the explicit tool; summarizing it would create a second copy.
 * - A turn whose tool calls are exclusively memory tools is a memory lookup /
 *   recitation turn, not new work to remember.
 * - A turn made only of recall questions (and no explicit remember request)
 *   must never turn the assistant's recollection into fresh memories.
 *
 * Mixed work turns (memory lookup + coding tools) still summarize normally;
 * the summarizer prompt separately tells the model to ignore recited facts.
 */
export function summarySkipReason(events) {
  if (!Array.isArray(events)) return null
  const toolNames = []
  const userTexts = []
  for (const event of events) {
    if (!event || typeof event.type !== 'string') continue
    if (event.type === 'tool/call') {
      const name = event.data?.name
      if (typeof name === 'string') toolNames.push(name)
      continue
    }
    if (event.type !== 'user/message') continue
    const message = event.data
    if (message?.source?.kind !== 'user') continue
    const text = extractMessageText(message)
    if (text) userTexts.push(text)
  }
  if (toolNames.some(name => name === 'memory_save' || name.startsWith('memory_save_'))) return 'manual-save-turn'
  const memoryToolCalls = toolNames.filter(name => name.startsWith('memory_'))
  if (memoryToolCalls.length > 0 && memoryToolCalls.length === toolNames.length) return 'memory-lookup-turn'
  // Recall questions can themselves contain the word "remember" (for example
  // "What did I ask you to remember?"), so the recall shape wins here. Actual
  // save commands ("请记住…", "please remember…") are not recall questions.
  if (userTexts.length > 0 && userTexts.every(text => isRecallQuestion(text))) {
    return 'recall-question'
  }
  return null
}

export function clampTranscript(text, maxChars = 24_000) {
  if (text.length <= maxChars) return text
  const headLength = Math.min(4000, Math.floor(maxChars * 0.25))
  const tailLength = maxChars - headLength - 80
  return `${text.slice(0, headLength)}\n\n… (older transcript omitted) …\n\n${text.slice(text.length - tailLength)}`
}
