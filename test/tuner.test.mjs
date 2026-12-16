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
  await app.call({ path, controls: [{ key, min: 0, max: 1, step: 0.1 }] })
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
  app.input('\r')
  assert.match(app.messages.at(-1).content, /"material.roughness":0\.6/)
  assert.equal(app.input, undefined)
  assert.equal(await app.call(), null)
})

test('native events are scoped to one slider and one tuning session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const app = host(tuner, true)
  await app.command(path)
  const slider = app.widget.props.children[1].props.children[0]
  const send = value => app.input({ type: 'tsp', verb: 'e', body: JSON.stringify({ ev: 'change', id: `dock/${slider.key}`, value }) })
  send(99)
  assert.equal((await app.call()).values[key], 0.6)
  send(0.35)
  assert.equal((await app.call()).values[key], 0.35)
  await app.command(path)
  send(0.7)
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
