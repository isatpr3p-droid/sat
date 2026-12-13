/* isatprep · site settings. Edit these values; nothing else needs to change. */
window.SAT_CONFIG = {
  // Shown on the welcome and results screens.
  brand: 'isatprep',
  community: 'isatprep',
  telegram: 'https://t.me/isatprep',        // link on the results page ("Back to the channel"). Leave '' to hide.

  // Google Apps Script web-app URL that saves results into your Google Sheet (see README.md → "Results sheet").
  // Leave '' while testing — results then stay on the device only.
  // Sheet: "isatprep results" (Google account isatpr3p@gmail.com) · Apps Script deployment "isatprep results v1".
  resultsUrl: 'https://script.google.com/macros/s/AKfycbyeQDEJoThNaWCdQOe2MzafXG257rtnXwhaCiaMvoexorM2U1YYgmvXWvsbEFbSQfA9/exec',

  // Desmos graphing calculator API key (isatprep's own key from Desmos).
  desmosKey: 'bb33e0cf722d4c86a5648b4b5dd872ff',

  // Optional break music from YouTube (played in YouTube's embedded player). Video id after watch?v=  — '' to hide.
  breakMusicYoutube: 'ZZ1FsZt9yUg',
  breakMusicYoutubeLabel: 'Viral phonk mix · YouTube',

  // SHA-256 of the private preview key (?preview=<key> shows every answer). The key itself is in PREVIEW_LINK.txt, outside the site.
  previewHash: '167cdcbcb6e13b5c4c3735e963ba0bc8451579cf70f6e93a18f2dd94c349894a',

  // Early answer review for chosen students: sha256("<test id>:<telegram username, lowercase>:<code>") per mock.
  // The codes themselves are only in UNLOCK_LINKS.txt, outside the site. Never put a code here.
  reviewUnlocks: {
    'mock5-r3hd': [
      'b9785df529c05851c8fc313d663eb57d3533ed2c47d06a9a9024e0091a089fa0',
      'ba474e5ba108ae4c7fbb2f3f879f99828da63e3c0ccf641702bddf6bbf403be3',
      '151bd0d137628c5a1641d0a099bbb7e92ed01ac8b8279057d9925a72e05fe633',
      '0d2fabd520b1169b3049437ad0ae648b60c1bb40aa22f8256db081287cba10ad',
      'd28af869e9e9636b7f34f9ac0b7d20676ae78d13a25b91ed79364a80b7b48697',
      '675990a60843db9a239d7886147765fc58a604e939b94e0d5ded71dc53696629',
      'ad48d8107030b6289fc979a3817383d6cef853eb605da59489b0172ddb277299',
      '0d98ce0b59c965f50b7b477189d8eceaefd0c36c05fb4eb1e0a9031ea029f320',
      '161a5144f24c8ef6ed3320f263a4cec00c2fb303ff079ef1959398d0bfb161e7',
      'a3853b132d37f4090ae57d439ce8045fe358300404e348ba62af821e1ace7de6',
      '83d6ad5264e7eb0724bce64dac4271c8336256339807f74c24b47ad94e39b41f',
      'd4037af3cb3db55e73e6445faac982d04109f1db5892640afdb5f4e7ac2c65e1',
      '36624650537602c7c7fdccb7f5630c1661de46966ecb264c4ad4e370344dca71',
      'a31951c1a08e7faac26a6937c0b3f0b2adccf7154ae70c07466981c28e36e513',
      '4ed49ff3eafe7836354770db5dff6ef076756665035d0168f68f1ff64e7fac59',
      'e86fa92766053b0d9e1ed83921c291876dcf4777deb763d07755e5d44c93937e',
      'c90fb1dc4c94e50e1b4cb709fb6bc66e7a04dd7173c77ca572857d581328fbd3',
      'a89c5759b0a2d79fd7b5d69d790de69798c55e948204443b1c111806e479739b',
    ],
    'mock6-m3dx': [
      'bec60ac2a9c423ddb143cba964bf75a8e60727bcd0eacfe1bab061f4c64effea',
    ],
  },

  // Time zone used to show opening/closing times (IANA name).
  timeZone: 'Asia/Tashkent',

  // Battle Mode online battles (Supabase project "isatprep"). The publishable key is meant to be public.
  // Never put the secret / service_role key here. battleOnline: true opens Quick Match and friend battles for everyone.
  supabaseUrl: 'https://ahasduqsuindnmvjvjfq.supabase.co',
  supabaseKey: 'sb_publishable_02k3_ZkAjK6o0vKpXYQwIA_uCvbRBAf',
  battleOnline: true,

  // Telegram accounts (see ACCOUNTS_SETUP.md in the project folder). false = the site works without logging in, as before.
  // true = only members of the Telegram marathon group can use it (they log in through the isatprep bot), progress
  // follows their account, and the question files are locked. After changing it, run  python3 build/catalog.py .
  accounts: true,
  googleLogin: true,      // "Continue with Google" on the landing page (needs the Google provider on in Supabase, see GOOGLE_SETUP.md)
  telegramGroup: 'https://t.me/+UkhwPAN_HRA0MDIy',          // the group's public invite link, shown on the login screen (e.g. 'https://t.me/+AbCd…')

  // Score estimate (the real SAT uses an unpublished scoring model).
  scoring: { hardSpan: 600, easySpan: 430, easyCap: 630 },

  // Streak reminders on phones (js/install.js): the PUBLIC half of the push key. Public by design; the private half is a
  // Supabase secret only. build/push/make-keys.mjs fills this in. '' = the reminder switch and question stay hidden.
  pushKey: ''
};
