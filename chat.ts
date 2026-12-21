import { execFile } from 'node:child_process'
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { ExtensionAPI, ExtensionContext } from '@oh-my-pi/pi-coding-agent'
import { jsx, nativeTspConnection, signal } from '@oh-my-pi/pi-tui'
import { registerBlob, releaseBlob } from '@oh-my-pi/pi-tui/native/blobs'

const run = promisify(execFile)
const filters = { saturation: 100, brightness: 100, contrast: 100, hue: 0 }
const renderImage = `
import json, sys
from PIL import Image, ImageEnhance
p = json.loads(sys.argv[2])
with Image.open(sys.argv[1], formats=['PNG','JPEG','WEBP']) as source:
    if source.width * source.height > 33554432:
        sys.exit('Texture exceeds 32 megapixels')
    source.thumbnail((520, 260))
    image = source.convert('RGBA')
for key, effect in [('saturation', ImageEnhance.Color), ('brightness', ImageEnhance.Brightness), ('contrast', ImageEnhance.Contrast)]:
    if p[key] != 100:
        image = effect(image).enhance(p[key] / 100)
if p['hue']:
    h, s, v = image.convert('RGB').convert('HSV').split()
    h = h.point([(n + round(p['hue'] * 256 / 360)) % 256 for n in range(256)])
    rgb = Image.merge('HSV', (h,s,v)).convert('RGB')
    rgb.putalpha(image.getchannel('A'))
    image = rgb
image.save(sys.stdout.buffer, 'PNG')`

type Control = { key: string; min?: number; max?: number; step?: number }
type Values = Record<string, number>
type PreviewRequest = 'input' | 'change' | 'retry'
const text = (value: () => string) => jsx('text', { spans: () => [{ t: value() }] })

function numbers(value: unknown, path = '', result: Values = Object.create(null)): Values {
  if (typeof value === 'number' && Number.isFinite(value)) result[path] = value
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key.includes('.') || !key) throw Error('JSON keys must be nonempty and contain no dots.')
      numbers(item, path ? `${path}.${key}` : key, result)
    }
  }
  return result
}

export default function tuner(pi: ExtensionAPI) {
  const T = pi.typebox.Type
  let auto = false
  let active: { id: string; path: string; values: () => Values; dispose: () => void } | undefined
  const preview = signal<{ id: string; blob?: string; w?: number; h?: number; caption: string }>({ id: '', caption: '' })

  pi.registerMessageRenderer<{ id: string }>('tuner', message => {
    const id = message.details?.id
    return jsx('col', { children: () => {
      const frame = preview()
      if (id !== frame.id) return text(() => String(message.content) + ' · closed')
      return [frame.blob && jsx('image', {
        blob: frame.blob, alt: message.content, w: frame.w, h: frame.h, term: { max: { h: '10lines' } },
      }), text(() => frame.caption)]
    } })
  })

  function close(ctx: ExtensionContext) {
    active?.dispose()
    active = undefined
    preview.set({ id: '', caption: '' })
    ctx.ui.setWidget('tuner', undefined)
  }

  async function open(ctx: ExtensionContext, file: string, controls?: Control[]) {
    const connection = nativeTspConnection()
    if (!ctx.hasUI) throw Error('Open an interactive OMP chat to tune values.')
    const root = await realpath(ctx.cwd)
    const path = await realpath(resolve(root, file))
    const rel = relative(root, path)
    if (isAbsolute(rel) || /^\.\.(?:[\\/]|$)/.test(rel)) throw Error('Choose a file inside this workspace.')
    const info = await stat(path)
    const json = extname(path).toLowerCase() === '.json'
    if (!info.isFile() || info.size > (json ? 1048576 : 33554432)) throw Error('Expected a regular file up to 1 MiB JSON or 32 MiB image.')
    if (!json && !/\.(png|jpe?g|webp)$/i.test(path)) throw Error('Choose PNG, JPEG, WebP or JSON.')
    const defaults = json ? numbers(JSON.parse(await readFile(path, 'utf8'))) : filters
    const chosen: Control[] = controls?.length ? controls : Object.keys(defaults).slice(0, 4).map(key => ({ key }))
    if (!chosen.length || chosen.length > 4 || new Set(chosen.map(c => c.key)).size !== chosen.length) throw Error('Choose one to four distinct numeric values.')
    const sliders = chosen.map(({ key, min, max, step }) => {
      if (!Object.hasOwn(defaults, key)) throw Error(`Unknown value: ${key}`)
      const value = defaults[key]
      const span = Math.max(1, Math.abs(value))
      min ??= json ? value - span : key === 'hue' ? -180 : 0
      max ??= json ? value + span : key === 'hue' ? 180 : 250
      step ??= json ? (max - min) / 200 : 1
      if (![min, max, step].every(Number.isFinite) || min >= max || value < min || value > max || step <= 0 || step > max - min) throw Error(`Invalid range for ${key}`)
      return { key, min, max, step, unit: json ? '' : key === 'hue' ? '°' : '%' }
    })
    const initial = Object.fromEntries(sliders.map(({ key }) => [key, defaults[key]]))
    const values = signal(initial)
    const id = crypto.randomUUID()
    const title = basename(path)
    let timer: NodeJS.Timeout | undefined
    let queued: PreviewRequest | undefined
    let rendering = false
    let rendered: Values | undefined
    let pending: AbortController | undefined
    let blob: string | undefined
    async function draw(next: Values) {
      if (connection) delayPreview()
      const controller = pending = new AbortController()
      const caption = `${title}  ·  ` + Object.entries(next).map(([k,v]) => `${k}: ${v}`).join('   ')
      const bytes = json ? undefined : (await run('python', ['-E', '-P', '-c', renderImage, path, JSON.stringify({ ...filters, ...next })], {
        encoding: 'buffer', signal: controller.signal, windowsHide: true, maxBuffer: 1048576,
      })).stdout
      if (controller.signal.aborted) return
      const previous = blob
      blob = bytes && registerBlob(bytes, 'image/png')
      // The terminal image painter needs the PNG's IHDR dimensions.
      preview.set({ id, blob, caption, w: bytes?.readUInt32BE(16), h: bytes?.readUInt32BE(20) })
      rendered = next
      if (previous && previous !== blob) releaseBlob(previous)
    }
    function delayPreview() {
      timer = setTimeout(() => {
        timer = undefined
        flush()
      }, 100)
    }
    function sameValues(a: Values, b: Values | undefined) {
      return sliders.every(({ key }) => a[key] === b?.[key])
    }
    // A drag must not keep restarting a slow Pillow process. Both the timer
    // and the current render must finish before we sample the latest values.
    async function flush() {
      if (!queued || timer || rendering || active?.id !== id) return
      const request = queued
      queued = undefined
      const next = values()
      if (sameValues(next, rendered)) return
      rendering = true
      try {
        await draw(next)
      } catch (error) {
        if (error.name !== 'AbortError' && active?.id === id) {
          // Returning to the failed values queues their retry, not a fresh attempt.
          if (queued ? sameValues(next, values()) : request === 'change') queued = 'retry'
          ctx.ui.notify(String(error), 'error')
        }
      } finally {
        rendering = false
        if (queued) flush()
      }
    }
    function change(next: Values, request: PreviewRequest = 'input') {
      values.set(next)
      queued = request
      if (connection) {
        flush()
      } else {
        pending?.abort()
        clearTimeout(timer)
        delayPreview()
      }
    }
    function adjust(index: number, direction: number) {
      const { key, min, max, step } = sliders[index]
      const current = values()[key]
      const next = Math.min(max, Math.max(min, current + direction * step))
      if (next !== current) change({ ...values(), [key]: Number(next.toPrecision(14)) })
    }
    function done() {
      pi.sendMessage({
        customType: 'tuner-values',
        content: `Apply these accepted values to the real implementation, not a temporary copy. Verify it uses them.\n${rel}: ${JSON.stringify(values())}`,
        display: true,
      })
      close(ctx)
    }
    close(ctx)
    const selected = signal(0)
    // OMP 19.7's event decoder drops numeric change events without an item.
    // Read only this widget's short Tern slider frames, never keyboard input.
    const prefix = `tuner-${id}-`
    let unsubscribe = connection?.driver.onInput(event => {
      if (event.type !== 'tsp' || event.verb !== 'e' || !event.body.includes(prefix)) return
      let frame
      try { frame = JSON.parse(event.body) } catch { return }
      if (frame?.ev !== 'input' && frame?.ev !== 'change') return
      if (typeof frame.id !== 'string' || !Number.isFinite(frame.value)) return
      const control = sliders.find((_, i) => frame.id.endsWith(`/${prefix}${i}`))
      if (!control || frame.value < control.min || frame.value > control.max) return
      const current = values()
      if (current[control.key] !== frame.value) {
        change({ ...current, [control.key]: frame.value }, frame.ev)
      } else if (frame.ev === 'change' && current !== rendered) {
        // Before the first attempt, reserve a retry. Otherwise the release is the retry.
        if (queued === 'input') queued = 'change'
        else if (!queued) change(current, 'retry')
      }
    })
    active = { id, path: rel, values, dispose() {
      unsubscribe?.()
      clearTimeout(timer)
      pending?.abort()
      if (blob) releaseBlob(blob)
    } }
    try { await draw(initial) } catch (error) {
      if (active?.id === id) close(ctx)
      throw error
    }
    if (active?.id !== id) return
    pi.sendMessage({ customType: 'tuner', content: `Tuning ${rel}`, details: { id }, display: true })
    if (!connection) {
      unsubscribe = ctx.ui.onTerminalInput(data => {
        if (ctx.ui.getEditorText()) return
        const index = selected()
        switch (data) {
          case '\x1b[A': case '\x1bOA': selected.set((index + sliders.length - 1) % sliders.length); break
          case '\x1b[B': case '\x1bOB': selected.set((index + 1) % sliders.length); break
          case '\x1b[D': case '\x1bOD': adjust(index, -1); break
          case '\x1b[C': case '\x1bOC': adjust(index, 1); break
          case '\x1b[H': case '\x1bOH': case '\x1b[1~': change(initial); break
          case '\r': case '\n': case '\x1b[13u': done(); break
          case '\x1b': case '\x1b[27u': close(ctx); break
          default: return
        }
        return { consume: true }
      })
      ctx.ui.setWidget('tuner', () => jsx('col', { children: [
        text(() => `${title}  ↑↓ select  ←→ adjust  Home reset  Enter done  Esc close`),
        ...sliders.map(({ key, min, max, unit }, index) => text(() => {
          const value = values()[key]
          const filled = Math.round(16 * (value - min) / (max - min))
          return `${selected() === index ? '›' : ' '} ${key}  ${'━'.repeat(filled)}${'─'.repeat(16 - filled)}  ${value}${unit}`
        })),
      ] }), { placement: 'aboveEditor' })
      return
    }
    const button = (label: string, click: () => void) => jsx('button', { text: label, size: 'sm', actions: { click: label }, onAction: click })
    ctx.ui.setWidget('tuner', () => jsx('col', { children: [
      jsx('row', { children: [text(() => title), button('Reset', () => change(initial)), button('Done', done)] }),
      ...sliders.map(({ key, ...range }, index) => jsx('row', { children: [
        jsx('slider', { ...range, input: true, flex: 1, label: key, value: () => values()[key] }, `${prefix}${index}`),
        button('−', () => adjust(index, -1)),
        button('+', () => adjust(index, 1)),
      ] })),
    ] }), { placement: 'aboveEditor' })
  }

  pi.registerTool({
    name: 'tune', label: 'Tune in chat', loadMode: 'essential', approval: 'read',
    description: 'When asked to tune a value, open native sliders above the composer and a linked in-chat preview. Pass the texture (saturation, brightness, contrast in %, hue in degrees) or JSON file (dot-separated numeric keys) used by the real implementation. Omit controls to infer up to four. Call without path to read current values. This tool only previews. After Done, incorporate the accepted values into the real implementation and verify the result.',
    parameters: T.Object({ path: T.Optional(T.String()), controls: T.Optional(T.Array(T.Object({
      key: T.String(), min: T.Optional(T.Number()), max: T.Optional(T.Number()), step: T.Optional(T.Number()),
    }))) }),
    async execute(_id, args, _signal, _update, ctx) {
      if (args.path) await open(ctx, args.path, args.controls)
      const result = active ? { path: active.path, values: active.values() } : null
      return { content: [{ type: 'text', text: JSON.stringify(result) }], details: result }
    },
  })
  pi.registerCommand('tune', {
    description: 'Tune a texture or numeric JSON: /tune path | auto | off | close',
    async handler(args, ctx) {
      const file = args.trim()
      if (file === 'close') return close(ctx)
      if (file === 'auto' || file === 'off') {
        auto = file === 'auto'
        ctx.ui.notify(`Automatic tuning ${auto ? 'on' : 'off'}`, 'info')
      } else if (file) await open(ctx, file)
      else ctx.ui.notify('Use /tune path, /tune auto, /tune off or /tune close', 'info')
    },
  })
  pi.on('tool_result', async (event, ctx) => {
    if (!auto || event.isError || active || !ctx.hasUI) return
    const path = event.toolName === 'codex_generate_image' ? event.details?.path : event.toolName === 'write' ? event.input.path : undefined
    if (typeof path === 'string' && /\.(png|jpe?g|webp|json)$/i.test(path)) {
      try { await open(ctx, path) } catch (error) { ctx.ui.notify(String(error), 'warning') }
    }
  })
  pi.on('session_shutdown', (_event, ctx) => { auto = false; close(ctx) })
}
