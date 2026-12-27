const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// Called only by the isolated Phase 2 HTTP fixture. Cookies stay in the temporary browser profile.
async function capture(origin, cookie) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('Screenshots require a local test server')
  const browser = process.env.PHASE4_BROWSER || [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].find(p => fs.existsSync(p))
  if (!browser) throw Error('Set PHASE4_BROWSER to a Chrome or Edge executable')
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dealcrm-browser-'))
  const output = path.resolve('.phase4-artifacts')
  fs.mkdirSync(output, { recursive: true })
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  let ws
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Browser startup timed out')), 20000)
      child.on('error', e => { clearTimeout(timer); reject(e) })
      child.stderr.on('data', chunk => {
        const match = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (match) { clearTimeout(timer); resolve(match[1]) }
      })
    })
    const port = new URL(endpoint).port
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
    ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
    let id = 0
    const pending = new Map()
    ws.onmessage = event => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id); pending.delete(message.id)
        message.error ? reject(Error(message.error.message)) : resolve(message.result)
      }
    }
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params }))
    })
    await send('Page.enable'); await send('Network.enable')
    for (const item of cookie.split('; ')) {
      const split = item.indexOf('=')
      await send('Network.setCookie', { url: origin, name: item.slice(0, split), value: item.slice(split + 1) })
    }
    for (const width of [320, 768, 1024, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      await send('Page.navigate', { url: origin + '/deals' })
      let loaded = false
      for (let i = 0; i < 100; i++) {
        const result = await send('Runtime.evaluate', { expression: "document.body.innerText.includes('Decimal deal') && !!document.querySelector('.shell')", returnByValue: true })
        if (result.result?.value) { loaded = true; break }
        await new Promise(r => setTimeout(r, 150))
      }
      if (!loaded) throw Error('Authenticated screenshot page did not load')
      const image = await send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(output, `deals-${width}.png`), Buffer.from(image.data, 'base64'))
    }
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value
    await evaluate("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Create deal');b.focus();b.click()})()")
    const dialog = await evaluate("!!document.querySelector('[role=dialog][aria-modal=true][aria-label]') && document.querySelector('.drawer').contains(document.activeElement)")
    if (!dialog) throw Error('Dialog accessible name or initial focus missing')
    await send('Accessibility.enable')
    const tree = await send('Accessibility.getFullAXTree')
    if (!tree.nodes.some(n => n.role?.value === 'dialog' && n.name?.value === 'Create deal')) throw Error('Dialog missing from accessibility tree')
    await evaluate("document.querySelector('.drawer').requestSubmit()")
    if (!await evaluate("!!document.querySelector('.drawer [name=name][aria-invalid=true][aria-describedby]') && !!document.querySelector('.drawer .field-error')")) throw Error('Required field message missing')
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    if (!await evaluate("!document.querySelector('.drawer') && document.activeElement.textContent.trim()==='Create deal'")) throw Error('Dialog focus restoration failed')
    console.log('Dialog accessibility tree and keyboard focus checks passed')
    console.log('Responsive screenshots saved in .phase4-artifacts')
  } finally {
    ws?.close()
    child.kill()
    await new Promise(resolve => { if (child.exitCode !== null) resolve(); else { child.once('exit', resolve); setTimeout(resolve, 3000).unref() } })
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { console.error('Temporary browser profile cleanup failed:', profile) }
  }
}
module.exports = { capture }
