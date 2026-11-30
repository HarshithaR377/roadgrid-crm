// Appium capabilities for the GreenRabbit Android app on the local emulator.
// noReset keeps the app's data between runs, so a login done once (by a person, see README)
// is reused by every test run until the app is reinstalled or its data is cleared.
export const APP_PACKAGE = 'com.greenrabbit.app';
export const APP_ACTIVITY = 'com.greenrabbit.app.MainActivity';

export const androidCapabilities = {
  platformName: 'Android',
  'appium:automationName': 'UiAutomator2',
  'appium:deviceName': process.env.ANDROID_DEVICE ?? 'emulator-5554',
  'appium:appPackage': APP_PACKAGE,
  'appium:appActivity': APP_ACTIVITY,
  'appium:noReset': true,
  // Leave the app running when a session ends, so the next session continues where it was.
  'appium:dontStopAppOnReset': true,
  'appium:autoGrantPermissions': true,
  'appium:newCommandTimeout': 300,
  // Flutter draws its own widgets; this makes their accessibility labels visible to UiAutomator2.
  'appium:disableWindowAnimation': true,
  'appium:settings[allowInvisibleElements]': false,
};
