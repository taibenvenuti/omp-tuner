import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { blobs, host } from './host.mjs'
import tuner from '../chat.ts'

const path = 'test/material.json'
const key = 'material.roughness'

test('keyboard bursts update readback immediately but preview only after the last edit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner)
  const opened = await app.call({ path, controls: [{ key, min: 0, max: 1, step: 0.1 }] })
  const caption = () => app.preview()[1].props.spans()[0].t
  app.ctx.ui.getEditorText = () => 'draft'
  assert.equal(app.input('\x1b[C'), undefined)
  assert.equal((await app.call()).values[key], 0.6)
  app.ctx.ui.getEditorText = () => ''
  app.input('\x1b[C')
  t.mock.timers.tick(80)
  app.input('\x1b[C')
  t.mock.timers.tick(80)
  assert.match(caption(), /roughness: 0\.6$/)
  assert.equal((await app.call()).values[key], 0.8)
  t.mock.timers.tick(20)
  assert.match(caption(), /roughness: 0\.8$/)
  app.input('\x1b[H')
  assert.equal((await app.call()).values[key], 0.6)
  app.input('\x1b[C')
  app.input('\r')
  const accepted = app.messages.at(-1).content
  assert.match(accepted, /apply .*real implementation/i)
  assert.ok(accepted.includes(`${opened.path}: {"material.roughness":0.7}`))
  assert.equal(app.input, undefined)
  assert.equal(await app.call(), null)
})

test('a held drag previews intermediate values and keeps the final release', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.call({ path, controls: [{ key }] })
  const send = app.slider()
  const caption = () => app.preview()[1].props.spans()[0].t
  send('input', 0.1)
  t.mock.timers.tick(99)
  assert.equal((await app.call()).values[key], 0.1)
  assert.match(caption(), /roughness: 0\.6$/)
  t.mock.timers.tick(1)
  assert.match(caption(), /roughness: 0\.1$/)
  for (const value of [0.2, 0.3, 0.4]) {
    t.mock.timers.tick(30)
    send('input', value)
  }
  assert.equal((await app.call()).values[key], 0.4)
  assert.match(caption(), /roughness: 0\.1$/)
  t.mock.timers.tick(10)
  assert.match(caption(), /roughness: 0\.4$/)
  send('input', 0.5)
  send('change', 0.7)
  assert.equal((await app.call()).values[key], 0.7)
  t.mock.timers.tick(100)
  assert.match(caption(), /roughness: 0\.7$/)
  await app.command('close')
})

test('a successful input and its release use only one render slot', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.command(path)
  const send = app.slider()
  t.mock.timers.tick(100)
  send('input', 0.2)
  send('change', 0.2)
  assert.equal((await app.call()).values[key], 0.2)
  t.mock.timers.tick(100)
  send('input', 0.3)
  assert.match(app.preview()[1].props.spans()[0].t, /roughness: 0\.3/)
  await app.command('close')
})

test('dragging away and back before release leaves the next texture render slot free', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.command('test/swatch.png')
  const send = app.slider()
  let frame = Promise.withResolvers()
  t.mock.method(blobs, 'set', function (id, bytes) {
    frame.resolve()
    return Map.prototype.set.call(this, id, bytes)
  })

  t.mock.timers.tick(100)
  send('input', 0)
  send('input', 40)
  send('input', 0)
  send('change', 0)
  await frame.promise
  assert.equal((await app.call()).values.saturation, 0)
  assert.match(app.preview()[1].props.spans()[0].t, /saturation: 0 /)

  frame = Promise.withResolvers()
  t.mock.timers.tick(100)
  send('input', 40)
  await frame.promise
  assert.match(app.preview()[1].props.spans()[0].t, /saturation: 40 /)
  await app.command('close')
})

test('slow texture previews finish in order without rendering every drag step', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.command('test/swatch.png')
  const send = app.slider()
  const first = Promise.withResolvers()
  const last = Promise.withResolvers()
  let nextFrame = first
  const frames = t.mock.method(blobs, 'set', function (id, bytes) {
    nextFrame.resolve(id)
    nextFrame = last
    return Map.prototype.set.call(this, id, bytes)
  })
  t.mock.timers.tick(100)
  send('input', 0)
  t.mock.timers.tick(100)
  send('input', 40)
  send('input', 80)
  send('change', 80)
  const firstBlob = await first.promise
  assert.match(app.preview()[1].props.spans()[0].t, /saturation: 0 /)
  assert.notEqual(await last.promise, firstBlob)
  assert.match(app.preview()[1].props.spans()[0].t, /saturation: 80 /)
  assert.equal(frames.mock.callCount(), 2)
  await app.command('close')
})

for (const timing of ['while queued', 'while rendering', 'after failure']) {
  test(`release ${timing} retries the selected value if its preview fails`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const app = host(tuner, true)
    await app.command('test/swatch.png')
    const send = app.slider()
    const failed = Promise.withResolvers()
    const recovered = Promise.withResolvers()
    app.ctx.ui.notify = failed.resolve
    const queued = timing === 'while queued'
    const failedFrame = queued ? 2 : 1
    let frame = 0
    t.mock.method(blobs, 'set', function (id, bytes) {
      if (++frame === failedFrame) throw Error('Preview unavailable')
      if (frame > failedFrame) recovered.resolve()
      return Map.prototype.set.call(this, id, bytes)
    })

    t.mock.timers.tick(100)
    if (queued) {
      send('input', 40)
      t.mock.timers.tick(100)
    }
    send('input', 0)
    if (timing !== 'after failure') send('change', 0)
    assert.match(await failed.promise, /Preview unavailable/)
    assert.equal((await app.call()).values.saturation, 0)
    assert.ok(app.preview()[1].props.spans()[0].t.includes(`saturation: ${queued ? 40 : 100} `))
    if (timing === 'after failure') send('change', 0)
    t.mock.timers.tick(100)
    await recovered.promise
    assert.match(app.preview()[1].props.spans()[0].t, /saturation: 0 /)
    await app.command('close')
  })
}

for (const timing of ['while queued', 'after dragging back', 'after dragging back and failing']) {
  test(`release ${timing} retries only once, leaving the next render slot free`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const app = host(tuner, true)
    await app.command('test/swatch.png')
    const send = app.slider()
    const first = Promise.withResolvers()
    const retry = Promise.withResolvers()
    const next = Promise.withResolvers()
    let failures = 0
    app.ctx.ui.notify = () => (++failures === 1 ? first : retry).resolve()
    t.mock.method(blobs, 'set', function (id, bytes) {
      if (failures < 2) throw Error('Preview unavailable')
      next.resolve()
      return Map.prototype.set.call(this, id, bytes)
    })

    if (timing === 'while queued') {
      send('input', 0)
      send('change', 0)
      t.mock.timers.tick(100)
    } else {
      t.mock.timers.tick(100)
      send('input', 0)
      send('input', 40)
      send('input', 0)
      if (timing === 'after dragging back and failing') await first.promise
      send('change', 0)
    }
    await first.promise
    t.mock.timers.tick(100)
    await retry.promise
    t.mock.timers.tick(100)
    send('input', 40)
    await next.promise
    assert.match(app.preview()[1].props.spans()[0].t, /saturation: 40 /)
    await app.command('close')
  })
}

test('native events are scoped to one slider and one tuning session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.command(path)
  const send = app.slider()
  send('change', 99)
  assert.equal((await app.call()).values[key], 0.6)
  send('change', 0.35)
  assert.equal((await app.call()).values[key], 0.35)
  t.mock.timers.tick(100)
  assert.match(app.preview()[1].props.spans()[0].t, /roughness: 0\.35/)
  await app.command(path)
  send('change', 0.7)
  t.mock.timers.tick(100)
  assert.equal((await app.call()).values[key], 0.6)
  assert.match(app.preview()[1].props.spans()[0].t, /roughness: 0\.6/)
  await app.emit('session_shutdown', {})
  assert.equal(app.input, undefined)
})

test('automatic opening is opt-in and does not replace active values', async () => {
  const app = host(tuner)
  const write = { toolName: 'write', input: { path }, isError: false }
  await app.emit('tool_result', write)
  assert.equal(await app.call(), null)
  await app.command('auto')
  await app.emit('tool_result', { ...write, isError: true })
  assert.equal(await app.call(), null)
  await app.emit('tool_result', write)
  assert.equal((await app.call()).values['layers.0.opacity'], 1)
  app.input('\x1b[B')
  app.input('\x1b[D')
  await app.emit('tool_result', write)
  assert.equal((await app.call()).values['material.metallic'], 0.19)
  app.input('\x1b[27u')
  assert.equal(app.widget, undefined)
  assert.ok(!app.messages.some(message => message.customType === 'tuner-values'))
  await app.command('off')
  await app.emit('tool_result', write)
  assert.equal(await app.call(), null)
})

test('invalid requests are rejected without replacing the open preview', async () => {
  const app = host(tuner)
  await app.command(path)
  await assert.rejects(app.call({ path, controls: [{ key }, { key }] }), /distinct/)
  await assert.rejects(app.call({ path, controls: [{ key, max: 0.1 }] }), /Invalid range/)
  await assert.rejects(app.call({ path, controls: [{ key: 'enabled' }] }), /Unknown value/)
  app.ctx.cwd = 'test'
  await assert.rejects(app.call({ path: '../package.json' }), /inside this workspace/)
  assert.equal((await app.call()).values[key], 0.6)
  await app.command('close')
})

test('Pillow renders an inline PNG with dimensions and leaves the source intact', async () => {
  const app = host(tuner)
  const image = 'test/swatch.png'
  const original = await readFile(image)
  await app.call({ path: image, controls: [{ key: 'saturation' }] })
  const { blob, w, h } = app.preview()[0].props
  assert.deepEqual([w, h], [2, 1])
  const pixel = execFileSync('python', ['-c', 'import sys,io; from PIL import Image; print(Image.open(io.BytesIO(sys.stdin.buffer.read())).getpixel((0,0)))'], { input: blobs.get(blob) })
  assert.equal(pixel.toString().trim(), '(255, 127, 80, 255)')
  await app.command('close')
  assert.equal(blobs.has(blob), false)
  assert.deepEqual(await readFile(image), original)
})
