// One-time login helper. The app talks to the production API, so the OTP is typed by a person,
// not by the automation. Run:  npm run login -- <10-digit test number>
// The script enters the number, taps REQUEST OTP and then waits (up to 10 minutes) for you to
// type the OTP in the emulator window. Because the tests run with noReset, the logged-in
// session is reused by every later test run.
import fs from 'node:fs';
import { remote } from 'webdriverio';
import { androidCapabilities } from '../config/capabilities.ts';

const phone = process.argv[2];
if (!/^\d{10}$/.test(phone ?? '')) {
  console.error('Usage: npm run login -- <10-digit test phone number>');
  process.exit(1);
}

// Attach without relaunching, so an OTP screen that is already open is kept.
const driver = await remote({
  hostname: '127.0.0.1',
  port: 4723,
  logLevel: 'error',
  capabilities: { ...androidCapabilities, 'appium:autoLaunch': false },
});
try {
  if ((await driver.getCurrentPackage()) !== androidCapabilities['appium:appPackage']) {
    await driver.activateApp(androidCapabilities['appium:appPackage']);
    await driver.pause(4000);
  }
  // Right after the emulator boots, Android may show "System UI isn't responding"; answer Wait.
  for (let i = 0; i < 3; i++) {
    const wait = await driver.$('//*[@text="Wait"]');
    if (!(await wait.isExisting())) break;
    await wait.click();
    await driver.pause(2000);
  }
  // Android's 16 KB page-size warning appears on every cold start of this build.
  const ok = await driver.$('//android.widget.Button[@text="OK"]');
  if (await ok.isExisting()) await ok.click();

  if (/Enter the OTP sent to/.test(await driver.getPageSource())) {
    console.log('OTP screen is already open.');
  } else {
    const field = await driver.$('//android.widget.EditText');
    await field.waitForDisplayed({ timeout: 20000 });
    await field.click();
    await field.setValue(phone);
    if (await driver.isKeyboardShown()) await driver.hideKeyboard();
    await driver.$('~REQUEST OTP').click();
    console.log('OTP requested.');
  }
  console.log('Type the OTP in the emulator window now and tap CONTINUE (waiting up to 10 minutes)…');

  fs.mkdirSync('artifacts', { recursive: true });
  const onLoginOrOtp = (xml: string) => /Hello Visionary|REQUEST OTP|Enter the OTP sent to|Resend [Cc]ode/.test(xml);

  // 1. The OTP screen must actually appear (skips the loading moment right after REQUEST OTP).
  await driver.waitUntil(async () => /Enter the OTP sent to/.test(await driver.getPageSource()), {
    timeout: 60_000,
    interval: 1000,
    timeoutMsg: 'The OTP screen did not appear within 60 seconds',
  });
  // 2. Logged in once neither login nor OTP screen is shown on two checks in a row.
  let clearChecks = 0;
  await driver.waitUntil(
    async () => {
      clearChecks = onLoginOrOtp(await driver.getPageSource()) ? 0 : clearChecks + 1;
      return clearChecks >= 2;
    },
    { timeout: 600_000, interval: 3000, timeoutMsg: 'Still on the login/OTP screen after 10 minutes' },
  );
  await driver.pause(3000);
  await driver.saveScreenshot('artifacts/06-after-login.png');
  fs.writeFileSync('artifacts/06-after-login.xml', await driver.getPageSource());
  console.log('Logged in. Screenshot saved to artifacts/06-after-login.png');
} finally {
  await driver.deleteSession();
}
