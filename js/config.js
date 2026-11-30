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
    ]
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
  accounts: false,
  telegramGroup: 'https://t.me/+UkhwPAN_HRA0MDIy',          // the group's public invite link, shown on the login screen (e.g. 'https://t.me/+AbCd…')

  // Score estimate (the real SAT uses an unpublished scoring model).
  scoring: { hardSpan: 600, easySpan: 430, easyCap: 630 }
};
