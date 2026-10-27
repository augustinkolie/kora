// Site texts in English: same shape as fr.ts (checked by the `Dictionary` type).
import type { Dictionary, LegalSection } from './fr';

export const en: Dictionary = {
  meta: {
    locale: 'en_US',
    home: {
      title: '{name} — Download and convert, even on a weak connection',
      description:
        'Free app for Windows and Linux: downloads that resume after an outage, videos, conversion, trimming and mobile data saving.',
    },
    features: {
      title: 'Features — {name}',
      description:
        'Multi-segment downloads, videos and playlists, conversion, trimming, data budget and off-peak hours: everything {name} does.',
    },
    download: {
      title: 'Download {name} for Windows or Linux',
      description:
        'Download the latest {name} for Windows or Linux: version, size and checksum of every file.',
    },
    pricing: {
      title: 'Pricing — {name} Free and PRO',
      description:
        '{name} is free. PRO lifts the limits for {price}, paid once by mobile money or card.',
    },
    checkout: {
      title: 'Buy {name} PRO',
      description: 'Buy {name} PRO for {price} by mobile money or bank card.',
    },
    done: {
      title: 'Thank you — {name} PRO',
      description: 'Your licence key is on its way by email.',
    },
    recover: {
      title: 'Recover my key — {name}',
      description: 'Lost key: get a code by email and receive a new key.',
    },
    extension: {
      title: 'Browser extension — {name}',
      description:
        'Install the Chrome, Edge and Firefox extension that sends pages, videos and links to {name}.',
    },
    privacy: {
      title: 'Privacy — {name}',
      description: 'The data {name} collects, why, and for how long.',
    },
    terms: {
      title: 'Terms of use — {name}',
      description: 'Terms of use of {name} and of the PRO plan.',
    },
    contact: {
      title: 'Contact — {name}',
      description: 'Write to the {name} team.',
    },
  },
  nav: {
    label: 'Main navigation',
    home: 'Home',
    features: 'Features',
    pricing: 'Pricing',
    download: 'Download',
    language: 'Language',
    otherLanguage: 'Français',
    skip: 'Skip to content',
  },
  footer: {
    tagline: 'Made for slow, costly and unstable connections.',
    product: 'Product',
    help: 'Help',
    legal: 'Information',
    recover: 'Recover my key',
    extension: 'Browser extension',
    privacy: 'Privacy',
    terms: 'Terms of use',
    contact: 'Contact',
    rights: '© {year} {name}. All rights reserved.',
  },
  common: {
    soon: 'Coming soon',
    available: 'Available',
    included: 'Included',
    unlimited: 'Unlimited',
    free: 'Free',
    pro: 'PRO',
    email: 'Email address',
    noscript: 'Turn on JavaScript in your browser to use this form.',
    serviceClosed:
      'Online payment is not open yet. Come back soon: this page will work when PRO launches.',
    networkError: 'The server is not responding. Check your connection and try again.',
    errors: {
      VALIDATION: 'Some information is invalid. Please check the form.',
      RATE_LIMIT: 'Too many attempts in a short time. Wait a minute and try again.',
      PAYMENT: 'The payment service is not responding. Try again in a few minutes.',
      INVALID_CODE: 'Wrong or expired code. Ask for a new code.',
      default: 'Something went wrong. Try again in a few minutes.',
    },
  },
  home: {
    eyebrow: 'Windows and Linux · Free',
    title: 'Download anything, even when the connection drops.',
    lead: '{name} resumes your downloads where they stopped, after a network or power cut. Videos, conversion, trimming: everything happens on your computer, while keeping an eye on your data plan.',
    primary: 'Download {name}',
    secondary: 'See pricing',
    highlightsTitle: 'Built for real conditions',
    highlights: [
      {
        title: 'Nothing is lost',
        text: 'Power or network cut? The download resumes from the last byte received, not from the start.',
      },
      {
        title: 'Your data plan under control',
        text: 'Daily or monthly data budget, alert at 80%, automatic pause, off-peak hours for night bundles.',
      },
      {
        title: 'Light on modest PCs',
        text: 'Designed for 4 GB of memory and nearly full disks, with a modest PC mode.',
      },
      {
        title: 'Everything stays with you',
        text: 'Your files and history never leave your computer. No usage statistics are sent.',
      },
    ],
    modulesTitle: 'One single app',
    modulesLead: 'Each tool relies on proven open-source software.',
    modulesLink: 'All features',
    proTitle: 'PRO: one payment, for life',
    proText:
      'The free plan is enough to get started. PRO lifts the limits for {price}, paid once by mobile money or card.',
    proLink: 'Compare Free and PRO',
  },
  modules: [
    {
      id: 'downloads',
      name: 'Downloads',
      text: 'HTTP and FTP links, torrents and magnets, split into segments to go faster, resumed after an outage.',
      details: [
        'Paste several links at once, rename, choose the folder',
        'Up to 32 segments per file (8 on Free)',
        'Speed limit to leave bandwidth for everything else',
      ],
      engine: 'aria2',
      available: true,
    },
    {
      id: 'media',
      name: 'Videos and music',
      text: 'Paste a video link: choose the quality or audio only, download a whole playlist.',
      details: [
        'Estimated size before downloading',
        'Playlists: 20 items on Free, unlimited on PRO',
        'Your browser session for videos that require it',
      ],
      engine: 'yt-dlp',
      available: true,
    },
    {
      id: 'converter',
      name: 'Conversion',
      text: 'Convert a video or a sound to another format, or extract the audio, in batches.',
      details: [
        'MP4, WEBM, MP3, OGG, FLAC, WAV',
        '“Light” quality for WhatsApp and mobile data',
        'Estimated size before converting',
      ],
      engine: 'FFmpeg',
      available: true,
    },
    {
      id: 'trimmer',
      name: 'Trimming',
      text: 'Keep only the part you need, with preview, thumbnails and waveform.',
      details: ['Fast export without re-encoding', 'Frame-accurate export'],
      engine: 'FFmpeg',
      available: true,
    },
    {
      id: 'datasaver',
      name: 'Data saver',
      text: 'Track what you use and decide when to download.',
      details: [
        'Daily and monthly counter',
        'Budget, alert at 80%, pause at 100%',
        'Off-peak hours and a “Later” button',
        'Metered connection mode',
      ],
      engine: '',
      available: true,
    },
    {
      id: 'share',
      name: 'Local sharing',
      text: 'Send and receive files with a phone on the same Wi-Fi, with a QR code, without Internet.',
      details: [],
      engine: '',
      available: false,
    },
    {
      id: 'files',
      name: 'Files',
      text: 'Find what fills your disk, duplicates and large files, and rename in bulk.',
      details: [],
      engine: '',
      available: false,
    },
    {
      id: 'transcription',
      name: 'Transcription',
      text: 'SRT or VTT subtitles generated on your computer, without sending the audio over the Internet.',
      details: [],
      engine: 'whisper.cpp',
      available: false,
    },
  ],
  features: {
    title: 'Features',
    lead: 'Everything {name} does today, and what is coming.',
    engine: 'Engine: {engine}',
    resilienceTitle: 'Robust by design',
    resilience: [
      'Resumes after a power cut: tasks start again when the app reopens.',
      'Network detection: when the connection drops, downloads wait and restart on their own.',
      'Unfinished files never replace an existing file.',
    ],
  },
  download: {
    title: 'Download {name}',
    lead: 'Free, for Windows (10 and 11) and Linux.',
    loading: 'Looking for the latest version…',
    recommended: 'Recommended for your computer',
    detected: 'Detected: {system}',
    button: 'Download for {system}',
    version: 'Version {version}',
    size: '{size}',
    others: 'Other systems',
    file: 'System',
    fileSize: 'Size',
    checksum: 'SHA-256 checksum',
    none: 'No version has been published yet. Come back soon.',
    unavailable: 'Cannot reach the release server. Try again later.',
    mac: 'macOS is not supported yet: {name} is available for Windows and Linux.',
    mobile: '{name} is a desktop app (Windows or Linux). Open this page on your PC to download it.',
    systems: {
      'win32-x64': 'Windows 64-bit',
      'win32-ia32': 'Windows 32-bit',
      'win32-arm64': 'Windows ARM',
      'linux-x64': 'Linux 64-bit',
      'linux-arm64': 'Linux ARM',
    },
    megabytes: '{value} MB',
    ia32Note:
      'Windows 32-bit: conversion, trimming and video merging are not available (FFmpeg does not exist in 32-bit).',
    stepsTitle: 'After downloading',
    steps: [
      'Open the downloaded file and follow the installation.',
      'Video tools (yt-dlp, and FFmpeg: 110 to 160 MB) are installed the first time you need them, after your approval, only once.',
      'Done: paste a link to get started.',
    ],
  },
  pricing: {
    title: 'Pricing',
    lead: 'Start for free. Upgrade to PRO when you need it.',
    freeName: 'Free',
    freePrice: '0 GNF',
    freeText: 'Every feature, with a few limits.',
    freeCta: 'Download',
    proName: 'PRO',
    proPrice: '{price}',
    proPeriod: 'once, for life',
    proText: 'All limits lifted on your computer.',
    proCta: 'Buy PRO',
    feature: 'Feature',
    rows: {
      downloads: 'Simultaneous downloads',
      segments: 'Segments per file',
      conversions: 'Conversions and trims',
      conversionsFree: '{count} per month',
      playlists: 'Items per playlist',
      transcription: 'Transcription',
      transcriptionFree: 'Base model, 10 min per file',
      transcriptionPro: 'All models',
      datasaver: 'Data saver',
      share: 'Local sharing',
    },
    note: 'Data saving features stay free, for everyone.',
    faqTitle: 'Frequently asked questions',
    faq: [
      {
        q: 'How do I pay?',
        a: 'By mobile money (Orange Money, MTN MoMo…) or bank card, on CinetPay’s secure page. We never see your payment details.',
      },
      {
        q: 'How do I get the licence?',
        a: 'By email, a few minutes after payment. Paste the key into {name}, Licence page.',
      },
      {
        q: 'Do I need to be online all the time?',
        a: 'No. The licence is checked on your computer. Going online once every 21 days is enough to renew it; offline for longer, {name} switches back to Free without losing anything, and PRO comes back the next time you connect.',
      },
      {
        q: 'What if I change computers?',
        a: 'A licence works on one computer at a time. Deactivate it from the Licence page, then activate it on the new one (one transfer every 30 days).',
      },
      {
        q: 'I lost my key.',
        a: 'Enter the address used for the purchase on the “Recover my key” page: we send you a code, then a new key.',
      },
    ],
  },
  checkout: {
    title: 'Buy {name} PRO',
    lead: '{price}, paid once. The licence key is sent to the address you enter.',
    emailHint: 'Your key will be sent there. Double-check it.',
    accept: 'I accept the terms of use.',
    termsLink: 'Read the terms of use',
    submit: 'Pay {price}',
    redirecting: 'Opening the payment page…',
    methods:
      'You will be redirected to CinetPay: mobile money or bank card. We never see your payment details.',
    summaryTitle: 'Your order',
    summaryItem: '{name} PRO — lifetime licence',
    summaryTotal: 'Total',
    includedTitle: 'Included',
    included: [
      '8 simultaneous downloads, 32 segments',
      'Unlimited conversions and trims',
      'Unlimited playlists',
      'Lifetime licence, no subscription',
    ],
  },
  done: {
    title: 'Thank you!',
    lead: 'If your payment was confirmed, your licence key will arrive by email within a few minutes.',
    stepsTitle: 'To activate PRO',
    steps: [
      'Open {name} on your computer.',
      'Go to the Licence page.',
      'Paste the key from the email, then “Activate”.',
    ],
    noMail:
      'Nothing after 15 minutes? Check your spam folder, then use “Recover my key” with the same address.',
    recover: 'Recover my key',
    download: 'Download {name}',
  },
  recover: {
    title: 'Recover my key',
    lead: 'Enter the address used for the purchase: we send a 6-digit code to it. With this code you get a new key (the old one stops working, devices already activated stay activated).',
    send: 'Get a code',
    sent: 'If this address matches a purchase, a code has just been sent to it.',
    code: 'Code received by email',
    codeHint: '6 digits, valid for 10 minutes.',
    verify: 'Get my new key',
    restart: 'Use another address',
    newKey: 'Your new key',
    newKeyHint: 'It was also sent to you by email. Paste it into {name}, Licence page.',
    copy: 'Copy the key',
    copied: 'Key copied',
  },
  extension: {
    title: 'Browser extension',
    lead: 'The extension for Chrome, Edge and Firefox sends {name} the page, video or link you are viewing. It comes with the app.',
    howTitle: 'What it does',
    how: [
      '“Send this page”: on a video page, {name} opens and offers the available qualities.',
      'It lists the videos, sounds and files found on the page, each with its “Send” button.',
      'Right-click a link, a video or the page: “Send to {name}”.',
      'If you turn it on in its menu: a “Download with {name}” button when you hover over videos, on every site (the browser asks for permission once). One click offers the qualities; the download is followed in a small window (percentage, speed, time left).',
      'Nothing is downloaded without your approval in the app.',
    ],
    installTitle: 'Install',
    chromiumTitle: 'Chrome and Edge',
    chromium: [
      'In {name}, open Settings → Browser integration, then “Open the extension folder”.',
      'In the browser, open chrome://extensions (or edge://extensions) and turn on “Developer mode”.',
      'Click “Load unpacked” and choose this folder.',
    ],
    firefoxTitle: 'Firefox',
    firefox: [
      'Open about:debugging, then “This Firefox”.',
      'Click “Load Temporary Add-on” and choose the manifest.json file of the extension folder.',
    ],
    firefoxNote:
      'Firefox removes this add-on when it closes; a permanently installable version will come with its publication on the Firefox add-ons site.',
    pairTitle: 'Pair, only once',
    pair: [
      'In {name}, Settings → Browser integration, copy the pairing code.',
      'Click the extension icon, paste the code, then “Pair”.',
    ],
    privacyTitle: 'Privacy',
    privacy: [
      'The extension only talks to {name}, on your computer (127.0.0.1). No browsing data goes to the Internet.',
      'It only reads a page when you open its menu on that page, unless you turn on the button on videos.',
      'Only the paired extension can send a link: a website can neither see nor control {name}.',
    ],
    meanwhile:
      'Without the extension, copy the link in your browser and paste it into {name}: it recognises it on its own.',
  },
  contact: {
    title: 'Contact',
    lead: 'A question, a licence problem, an idea? Write to us.',
    emailLabel: 'Email',
    delay: 'We usually reply within 2 working days, in French or English.',
    licenseTitle: 'About a licence',
    licenseText:
      'Give the email address used for the purchase. Never send us your key or a code received by email.',
    lostKey: 'Lost key? Recover it yourself in two minutes:',
  },
  privacy: {
    title: 'Privacy policy',
    updated: 'Last updated: 26 October 2026',
    intro:
      'This page describes exactly which data {name} processes, why, and for how long. In short: the app runs on your computer, without an account and without usage statistics; only the data needed for purchases and the PRO licence is kept on our server.',
    sections: [
      {
        title: 'Data controller',
        paragraphs: ['Augustin Kolié, individual, Conakry (Guinea). Contact: {email}.'],
      },
      {
        title: 'In the app',
        paragraphs: [
          'Your files, download history, settings and data counter stay on your computer. They are never sent to us.',
          'The app sends no usage statistics, no crash reports, and contains no trackers.',
          'It only connects: to the addresses you ask it to download; to GitHub, to install and update its tools (aria2, FFmpeg, yt-dlp) and check that the network responds; to our licence server, if you use PRO.',
          'If you choose to use your browser session for a video, its cookies are read on your computer by yt-dlp for that site only; they are never sent to us.',
        ],
      },
      {
        title: 'When you buy',
        paragraphs: [
          'We keep your email address (to send you the key and let you recover it), the order (amount, currency, date, status) and the payment provider’s response (status, payment method used, transaction reference).',
          'Payment takes place on CinetPay’s page. Your mobile money or card number is entered and processed there by CinetPay under its own privacy policy; we do not receive it.',
          'Your licence key is never stored in plain text: only its fingerprint (SHA-256) is recorded.',
        ],
      },
      {
        title: 'When you activate PRO',
        paragraphs: [
          'We record an identifier of your computer, computed from the system identifier and then hashed: it cannot be used to find your computer or your identity. We also record the app version and the activation and last check dates.',
          'This data is used to limit a licence to one device and to allow transfers.',
        ],
      },
      {
        title: 'Recovering a key',
        paragraphs: [
          'The 6-digit code sent by email is stored hashed, valid for 10 minutes and usable once.',
        ],
      },
      {
        title: 'Security log',
        paragraphs: [
          'Sensitive operations (purchase, activation, deactivation, recovery) are logged with their date, to detect fraud and answer your requests.',
          'Your IP address is used on the spot to limit the number of requests (abuse protection); our server does not store it. The server’s host may keep technical logs for a limited time.',
        ],
      },
      {
        title: 'This website',
        paragraphs: [
          'This website uses no cookies, no audience measurement and no trackers. It loads no fonts, images or scripts from any other website.',
          'The purchase and recovery forms send the email address you enter to our licence server, and nothing else.',
        ],
      },
      {
        title: 'Recipients',
        paragraphs: [
          'Your data is neither sold nor rented. It is processed by us and by the strictly necessary providers: CinetPay (payment), the licence server’s host and the email delivery service.',
        ],
      },
      {
        title: 'Retention',
        paragraphs: [
          'Orders, payments and licences: for the whole life of the licence, then as long as accounting obligations require.',
          'Recovery codes: valid for 10 minutes, then deleted.',
          'Activations: as long as the licence exists; a deactivation is kept to apply the transfer delay.',
        ],
      },
      {
        title: 'Your rights',
        paragraphs: [
          'Under Guinean law L/2016/037/AN on cybersecurity and the protection of personal data, you can request access to, correction or deletion of your data, and object to its processing, by writing to {email}. Deleting your data makes the associated licence unusable.',
        ],
      },
    ] as LegalSection[],
  },
  terms: {
    title: 'Terms of use',
    updated: 'Last updated: 26 October 2026',
    intro:
      'These terms apply to the {name} app, this website and the PRO plan. By installing the app or buying PRO, you accept them.',
    sections: [
      {
        title: 'Publisher',
        paragraphs: [
          '{name} is published by Augustin Kolié, individual, Conakry (Guinea). Contact: {email}.',
        ],
      },
      {
        title: 'The app',
        paragraphs: [
          '{name} is an app for Windows and Linux. The Free plan gives access to every available feature, with the limits shown on the Pricing page.',
          'The app relies on open-source software (aria2, FFmpeg, yt-dlp…), distributed under their own licences, listed in the app.',
        ],
      },
      {
        title: 'Responsible use',
        paragraphs: [
          'You alone are responsible for the content you download, convert or share. Respect copyright and the terms of the websites you use: only download content you are entitled to obtain.',
          'Circumventing the licence system, reselling keys or sharing them publicly is forbidden.',
        ],
      },
      {
        title: 'PRO plan',
        paragraphs: [
          'PRO costs {price}, paid once. The licence is valid for the whole life of the product, on one computer at a time. It can be transferred to another computer once every 30 days.',
          'The key is sent by email once the provider confirms the payment. The licence is checked on your computer; going online at least once every 21 days is needed to renew it. Offline for longer, the app switches back to Free without data loss, and PRO comes back the next time you connect.',
          'Plan limits may change; a PRO licence already bought always keeps at least the benefits described at the time of purchase.',
        ],
      },
      {
        title: 'Payment',
        paragraphs: [
          'Payment is handled by CinetPay (mobile money or bank card). We never receive your payment details.',
          'If something goes wrong (payment taken but no key received, double payment), write to {email} with the address used for the purchase: every request is reviewed.',
        ],
      },
      {
        title: 'Liability',
        paragraphs: [
          'The app is provided as is. We do our best to make it reliable, but cannot guarantee that a third-party website stays downloadable, or that there is no error at all. Keep a copy of your important files.',
          'Our liability is limited to the amount paid for PRO.',
        ],
      },
      {
        title: 'Changes',
        paragraphs: [
          'These terms may be updated; the date at the top of the page shows it. Important changes are announced on this website.',
        ],
      },
      {
        title: 'Governing law',
        paragraphs: [
          'These terms are governed by Guinean law. In case of dispute, an amicable solution is sought first; failing that, the courts of Conakry have jurisdiction.',
        ],
      },
    ] as LegalSection[],
  },
};
