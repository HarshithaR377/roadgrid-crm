// Exploration helper: opens the app, then saves a screenshot and the element tree of the current
// screen to artifacts/<name>.png / .xml and prints the elements a test could target.
//   npm run explore -- <name> [--type "<text>"] [--tap "<label>"]... [--wait <ms>]
// --type fills the first text field on the screen before any taps.
import fs from 'node:fs';
import { remote } from 'webdriverio';
import { androidCapabilities } from '../config/capabilities.ts';

const args = process.argv.slice(2);
const name = args[0] && !args[0].startsWith('--') ? args[0] : 'screen';
const taps: string[] = [];
let typeText: string | null = null;
let waitMs = 4000;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--tap') taps.push(args[++i]);
  if (args[i] === '--type') typeText = args[++i];
  if (args[i] === '--wait') waitMs = Number(args[++i]);
}

// --attach: look at whatever is on screen now, without (re)launching the app.
const attach = args.includes('--attach');
const capabilities = attach ? { ...androidCapabilities, 'appium:autoLaunch': false, 'appium:dontStopAppOnReset': true } : androidCapabilities;
const driver = await remote({ hostname: '127.0.0.1', port: 4723, logLevel: 'error', capabilities });
try {
  await driver.pause(waitMs);
  if (typeText !== null) {
    const field = await driver.$('//android.widget.EditText');
    await field.click();
    await field.setValue(typeText);
    console.log(`typed: ${typeText}`);
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
    await driver.pause(1000);
  }
  for (const label of taps) {
    const el = await driver.$(`//*[@content-desc=${JSON.stringify(label)} or @text=${JSON.stringify(label)} or starts-with(@content-desc, ${JSON.stringify(label)})]`);
    await el.waitForDisplayed({ timeout: 15000 });
    await el.click();
    console.log(`tapped: ${label}`);
    await driver.pause(2500);
  }
  fs.mkdirSync('artifacts', { recursive: true });
  await driver.saveScreenshot(`artifacts/${name}.png`);
  const xml = await driver.getPageSource();
  fs.writeFileSync(`artifacts/${name}.xml`, xml);
  console.log(`activity: ${await driver.getCurrentActivity()}`);
  // Print every element with a label, text or click handler. Attributes are read one by one,
  // because their order differs between elements.
  for (const m of xml.matchAll(/<([\w.]+) ([^>]*?)\/?>/g)) {
    const [, cls, attrs] = m;
    const attr = (k: string) => attrs.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`))?.[1] ?? '';
    const text = attr('text');
    const desc = attr('content-desc');
    const clickable = attr('clickable') === 'true';
    const editable = cls.endsWith('EditText');
    if (!text && !desc && !clickable && !editable) continue;
    const tag = editable ? '[edit]' : clickable ? '[tap] ' : '      ';
    console.log(`${tag} ${cls.split('.').pop()?.padEnd(12)} desc=${JSON.stringify(desc.replace(/&#10;|\n/g, ' | '))} text=${JSON.stringify(text)} ${attr('bounds')}`);
  }
} finally {
  await driver.deleteSession();
}
