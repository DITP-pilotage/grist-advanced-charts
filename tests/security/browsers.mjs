// Starts Chrome, Edge or Firefox without a window, and drives it without an npm package.
//
// Both kinds return the same five functions. Every address the browser asks for ends up at the
// local server given by `port`, so nothing leaves the machine. Chrome and Edge speak the DevTools
// protocol; Firefox speaks WebDriver BiDi, and reaches the server through a small local proxy.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const SIZE = { width: 1200, height: 1400 };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, f, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    try { const r = await f(); if (r) return r; } catch { /* not ready yet */ }
  }
  throw Error(`timed out waiting for ${what}`);
}

// Values come back as JSON text, which both protocols return the same way.
const asJson = (expression) => `(async () => JSON.stringify(await (${expression})))()`;
const parse = (text) => (text === undefined ? undefined : JSON.parse(text));

// Sends numbered commands over a WebSocket; `onEvent` receives everything that is not an answer.
async function connect(url, onEvent) {
  const ws = new WebSocket(url);
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = () => no(Error('no connection')); });
  const pending = new Map();
  let lastId = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!pending.has(m.id)) return onEvent?.(m);
    const { yes, no } = pending.get(m.id);
    pending.delete(m.id);
    return m.error ? no(Error(m.message || m.error.message)) : yes(m.result);
  };
  return (method, params = {}, sessionId = undefined) => new Promise((yes, no) => { pending.set(++lastId, { yes, no }); ws.send(JSON.stringify({ id: lastId, method, params, sessionId })); });
}

function start(file, args) {
  const child = spawn(file, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  child.said = '';
  child.stderr.on('data', (d) => { child.said = (child.said + d).slice(-3000); });
  child.on('error', (e) => { child.said += e.message; });
  process.on('exit', () => child.kill());
  return child;
}
// Reads the file where the browser writes its port. If it never comes, what it said tells why.
const started = (child, file, read) => until('the browser', () => read(fs.readFileSync(file, 'utf8')), 60000)
  .catch((e) => { throw Error(`${e.message}, which said:\n${child.said}`); });

async function stop(child) {
  child.kill();
  if (child.exitCode === null) await Promise.race([new Promise((r) => child.once('exit', r)), sleep(5000)]);
}

async function openChromium(file, { port, profile, site }) {
  const child = start(file, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${port}`, '--disable-popup-blocking', 'about:blank']);
  const debugPort = await started(child, path.join(profile, 'DevToolsActivePort'), (text) => text.split('\n')[0]);
  const page = await until('a page', async () => (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((t) => t.type === 'page'));
  // The browser keeps its normal isolation, so the dashboard may run in a process of its own. Each
  // such frame is a separate session, followed here to find the dashboard's.
  let frames = [];
  const follow = (sessionId) => Promise.all([
    send('Runtime.enable', {}, sessionId),
    send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId),
  ]).catch(() => { /* the frame is already gone */ });
  const send = await connect(page.webSocketDebuggerUrl, ({ method, params, sessionId }) => {
    if (method === 'Target.attachedToTarget') follow(params.sessionId);
    else if (method === 'Target.detachedFromTarget') frames = frames.filter((f) => f.sessionId !== params.sessionId);
    else if (method === 'Runtime.executionContextCreated') frames.push({ sessionId, id: params.context.id, origin: params.context.origin });
    else if (method === 'Runtime.executionContextDestroyed') frames = frames.filter((f) => f.sessionId !== sessionId || f.id !== params.executionContextId);
    else if (method === 'Runtime.executionContextsCleared') frames = frames.filter((f) => f.sessionId !== sessionId);
  });
  await send('Page.enable');
  await follow();
  await send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1, mobile: false });
  const run = async (expression, { id: contextId, sessionId } = {}) => {
    const r = await send('Runtime.evaluate', { expression: asJson(expression), contextId, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return parse(r.result.value);
  };
  return {
    name: (await send('Browser.getVersion')).product,
    navigate: (url) => send('Page.navigate', { url }),
    evaluate: (expression) => run(expression),
    inDashboard: async (expression) => {
      const frame = frames.find((c) => c.origin === site);
      if (!frame) throw Error('no dashboard');
      return run(expression, frame);
    },
    hover: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    close: () => stop(child),
  };
}

async function openFirefox(file, { port, profile, onPlainRequest }) {
  const proxy = http.createServer((req, res) => { onPlainRequest(new URL(req.url)); res.writeHead(404); res.end(); });
  proxy.on('connect', (req, socket) => {
    socket.on('error', () => {});
    const up = net.connect(port, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); up.pipe(socket); socket.pipe(up); });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
  });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const proxyPort = proxy.address().port;
  const prefs = {
    'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': proxyPort,
    'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': proxyPort, 'network.proxy.failover_direct': false,
    'network.trr.mode': 5, 'network.http.http3.enable': false, 'dom.disable_open_during_load': false,
    'app.update.enabled': false, 'datareporting.policy.dataSubmissionEnabled': false, 'browser.shell.checkDefaultBrowser': false,
  };
  fs.mkdirSync(profile);
  fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));
  const child = start(file, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', 'about:blank']);
  const { ws_port: wsPort } = await started(child, path.join(profile, 'WebDriverBiDiServer.json'), JSON.parse);
  const send = await until('a connection', () => connect(`ws://127.0.0.1:${wsPort}/session`));
  const { capabilities } = await send('session.new', { capabilities: { alwaysMatch: { acceptInsecureCerts: true } } });
  const page = async () => (await send('browsingContext.getTree')).contexts[0];
  const { context } = await page();
  await send('browsingContext.setViewport', { context, viewport: SIZE });
  const run = async (expression, target) => {
    const r = await send('script.evaluate', { expression: asJson(expression), target: { context: target }, awaitPromise: true, userActivation: true });
    if (r.type === 'exception') throw Error(r.exceptionDetails.text);
    return parse(r.result.value);
  };
  return {
    name: `Firefox/${capabilities.browserVersion}`,
    navigate: (url) => send('browsingContext.navigate', { context, url, wait: 'complete' }),
    evaluate: (expression) => run(expression, context),
    inDashboard: async (expression) => run(expression, (await page()).children[0].context),
    // Sent to the dashboard's own frame: Firefox does not pass a simulated mouse on to a frame inside.
    hover: async (x, y) => send('input.performActions', { context: (await page()).children[0].context, actions: [{ type: 'pointer', id: 'mouse', actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y) }] }] }),
    close: async () => { await Promise.race([send('browser.close').catch(() => {}), sleep(5000)]); await stop(child); proxy.close(); proxy.closeAllConnections(); },
  };
}

export const openBrowser = (file, options) => (/firefox/i.test(path.basename(file)) ? openFirefox : openChromium)(file, options);
