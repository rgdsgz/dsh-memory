// Loads the browser client module under Node and renders its WorkspacePicker
// with a tiny hooks runtime. No browser, DOM library, or runtime dependency is
// required: the harness only implements the hooks the component uses.
import fs from 'node:fs'

const CLIENT_URL = new URL('../../client.js', import.meta.url)

export function loadClient() {
  const source = fs.readFileSync(CLIENT_URL, 'utf8')
  let definition = null
  const window = { __ModuleLoader__: { load(value) { definition = value } } }
  // eslint-disable-next-line no-new-func
  new Function('window', source)(window)
  const client = definition.factory(name => {
    if (name === 'react') return miniReact
    throw new Error('unexpected require: ' + name)
  })
  return client
}

function isThenable(value) {
  return value instanceof Promise || (value && typeof value.then === 'function')
}

// A single-component React substitute: hooks are stored per instance, state
// setters schedule a synchronous re-render, and effects run after rendering
// whenever their dependency array changes.
function miniReactFactory() {
  let runtime = null

  function createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.length === 0 ? undefined : children.length === 1 ? children[0] : children } }
  }

  function useState(initial) {
    const rt = runtime
    const index = rt.cursor++
    if (!(index in rt.hooks)) rt.hooks[index] = typeof initial === 'function' ? initial() : initial
    const setState = next => {
      const value = typeof next === 'function' ? next(rt.hooks[index]) : next
      if (!Object.is(value, rt.hooks[index])) {
        rt.hooks[index] = value
        rt.dirty = true
      }
    }
    return [rt.hooks[index], setState]
  }

  function useRef(initial) {
    const rt = runtime
    const index = rt.cursor++
    if (!(index in rt.hooks)) rt.hooks[index] = { current: initial }
    return rt.hooks[index]
  }

  function useEffect(effect, deps) {
    const rt = runtime
    const index = rt.cursor++
    const previous = rt.hooks[index]
    const list = Array.isArray(deps) ? deps : null
    const changed = !previous || !list || !previous.deps || list.length !== previous.deps.length || list.some((item, i) => !Object.is(item, previous.deps[i]))
    if (!changed) return
    rt.hooks[index] = { deps: list, effect, cleanup: previous ? previous.cleanup : undefined, pending: true }
    rt.pending.push(rt.hooks[index])
  }

  return { createElement, useState, useRef, useEffect, __setRuntime(rt) { runtime = rt } }
}

const miniReact = miniReactFactory()

function matches(selector, element) {
  if (selector.startsWith('.')) {
    return element.type === '#host' && typeof element.props.className === 'string' && element.props.className.split(/\s+/).includes(selector.slice(1))
  }
  const m = /^\[([a-z-]+)="([^"]*)"\]$/.exec(selector)
  if (!m || element.type !== '#host') return false
  return String(element.props[m[1]]) === m[2]
}

function resolve(node, rt) {
  if (node === null || node === undefined || node === false || node === true) return null
  if (typeof node === 'string' || typeof node === 'number') return node
  if (Array.isArray(node)) return node.map(child => resolve(child, rt)).filter(child => child !== null)
  if (typeof node.type === 'function') {
    return resolve(node.type({ ...node.props, children: undefined }), rt)
  }
  const host = {
    type: '#host',
    tag: node.type,
    props: node.props,
    text: null,
    children: [],
    contains(target) {
      if (target === host) return true
      return host.children.some(child => child && typeof child === 'object' && typeof child.contains === 'function' && child.contains(target))
    },
    querySelector(selector) {
      for (const child of host.children) {
        if (!child || typeof child !== 'object') continue
        if (matches(selector, child)) return child
        const found = child.querySelector(selector)
        if (found) return found
      }
      return null
    },
    scrollIntoView() { rt.scrolled.push(host) },
  }
  const ref = node.props && node.props.ref
  if (ref && typeof ref === 'object') ref.current = host
  const children = node.props === undefined ? undefined : node.props.children
  const list = Array.isArray(children) ? children : [children]
  for (const child of list) {
    const resolved = resolve(child, rt)
    if (resolved === null || resolved === undefined) continue
    if (Array.isArray(resolved)) host.children.push(...resolved)
    else host.children.push(resolved)
  }
  return host
}

export function createMount(Component, initialProps) {
  const rt = {
    hooks: [],
    cursor: 0,
    dirty: false,
    pending: [],
    guard: 0,
    scrolled: [],
    props: { ...initialProps },
  }
  let tree = null
  let mounted = false
  miniReact.__setRuntime(rt)

  const renderPass = () => {
    miniReact.__setRuntime(rt)
    rt.cursor = 0
    rt.pending = []
    rt.dirty = false
    tree = resolve(Component(rt.props), rt)
    const effects = rt.pending
    rt.pending = []
    for (const effect of effects) {
      if (effect.cleanup) effect.cleanup()
      const result = effect.effect()
      effect.cleanup = typeof result === 'function' ? result : undefined
    }
  }

  const flush = () => {
    let guard = 0
    renderPass()
    while (rt.dirty) {
      if (++guard > 50) throw new Error('render loop did not settle')
      renderPass()
    }
  }

  return {
    get tree() { return tree },
    get props() { return rt.props },
    get scrolled() { return rt.scrolled },
    mount() { mounted = true; flush() },
    update(nextProps) {
      rt.props = { ...rt.props, ...nextProps }
      if (!mounted) return
      rt.dirty = true
      flush()
    },
    flush() { if (mounted) flush() },
    unmount() {
      if (!mounted) return
      mounted = false
      for (const hook of rt.hooks) {
        if (hook && typeof hook === 'object' && typeof hook.cleanup === 'function') hook.cleanup()
        if (hook && typeof hook === 'object' && 'current' in hook) hook.current = null
      }
      tree = null
    },
    root() { return tree },
    find(predicate) {
      const out = []
      const walk = node => {
        if (!node || typeof node !== 'object') return
        if (predicate(node)) out.push(node)
        for (const child of node.children || []) walk(child)
      }
      walk(tree)
      return out
    },
    fire(node, handler, event) {
      if (!node || !node.props || typeof node.props[handler] !== 'function') {
        throw new Error(`missing handler ${handler}`)
      }
      miniReact.__setRuntime(rt)
      const result = node.props[handler](event)
      if (isThenable(result)) throw new Error('handlers must be synchronous in tests')
      flush()
      return result
    },
  }
}

export function createDocument() {
  const listeners = new Map()
  return {
    listeners,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(handler)
    },
    removeEventListener(type, handler) {
      if (listeners.has(type)) listeners.get(type).delete(handler)
    },
    dispatch(type, event) {
      for (const handler of [...(listeners.get(type) || [])]) handler(event)
    },
    count(type) { return (listeners.get(type) || new Set()).size },
  }
}

export function fakeKey(key) {
  return {
    key,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true },
    stopPropagation() { this.stopped = true },
  }
}

// Collects the text label of every node with an exact className match.
export function queryByClass(mount, className) {
  return mount.find(node => typeof node.props.className === 'string' && node.props.className.split(/\s+/).includes(className))
}

export function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return (node.children || []).map(textOf).join('')
}
