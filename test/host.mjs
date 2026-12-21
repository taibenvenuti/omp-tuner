import { registerHooks } from 'node:module'
import { createHash } from 'node:crypto'

// OMP supplies these modules when it loads the single-file extension.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@oh-my-pi/pi-tui' || specifier === '@oh-my-pi/pi-tui/native/blobs') {
      return { url: import.meta.url, shortCircuit: true }
    }
    return next(specifier, context)
  },
})

export function signal(value) {
  const read = () => value
  read.set = next => { value = next }
  return read
}

export const jsx = (kind, props, key) => ({ kind, props, key })
export const blobs = new Map()
export function registerBlob(bytes) {
  const id = createHash('sha256').update(bytes).digest('hex')
  blobs.set(id, bytes)
  return id
}
export function releaseBlob(id) { blobs.delete(id) }

let connection
export function nativeTspConnection() { return connection }

export function host(tuner, native = false) {
  const hooks = {}
  const messages = []
  let input, widget, tool, command, render
  function listen(handler) {
    input = handler
    return () => { input = undefined }
  }
  connection = native ? { driver: { onInput: listen } } : undefined
  const ctx = {
    hasUI: true,
    cwd: process.cwd(),
    ui: {
      getEditorText: () => '',
      onTerminalInput: listen,
      setWidget: (_, factory) => { widget = factory?.() },
      notify(message, level) { if (level !== 'info') throw Error(message) },
    },
  }
  const schema = value => value
  tuner({
    typebox: { Type: { String: schema, Number: schema, Object: schema, Array: schema, Optional: schema } },
    registerTool: spec => { tool = spec },
    registerCommand: (_, spec) => { command = spec },
    registerMessageRenderer: (_, handler) => { render = handler },
    sendMessage: message => messages.push(message),
    on: (name, handler) => { hooks[name] = handler },
  })
  return {
    ctx, messages,
    get widget() { return widget },
    get input() { return input },
    slider(index = 0) {
      const { key, props } = widget.props.children[index + 1].props.children[0]
      return (ev, value) => {
        if (ev === 'input' && !props.input) return
        input({ type: 'tsp', verb: 'e', body: JSON.stringify({ ev, id: `dock/${key}`, value }) })
      }
    },
    preview: () => render(messages.at(-1)).props.children(),
    command: args => command.handler(args, ctx),
    call: async (args = {}) => (await tool.execute('test', args, undefined, undefined, ctx)).details,
    emit: (name, event) => hooks[name](event, ctx),
  }
}
