// Textes du site en français (langue par défaut). La version anglaise (en.ts) a la même forme.
// `{name}` : nom du produit, `{price}` : prix de PRO, `{email}` : adresse de contact.

export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export const fr = {
  meta: {
    locale: 'fr_FR',
    home: {
      title: '{name} — Téléchargez et convertissez, même avec une petite connexion',
      description:
        'Application gratuite pour Windows et Linux : téléchargements qui reprennent après une coupure, vidéos, conversion, découpage et économie de données mobiles.',
    },
    features: {
      title: 'Fonctionnalités — {name}',
      description:
        'Téléchargements multi-segments, vidéos et playlists, conversion, découpage, budget data et heures creuses : tout ce que fait {name}.',
    },
    download: {
      title: 'Télécharger {name} pour Windows ou Linux',
      description:
        'Téléchargez la dernière version de {name} pour Windows ou Linux : version, taille et empreinte de chaque fichier.',
    },
    pricing: {
      title: 'Tarifs — {name} Gratuit et PRO',
      description:
        '{name} est gratuit. PRO lève les limites pour {price}, payé une seule fois par mobile money ou carte.',
    },
    checkout: {
      title: 'Acheter {name} PRO',
      description: 'Achetez {name} PRO pour {price} par mobile money ou carte bancaire.',
    },
    done: {
      title: 'Merci — {name} PRO',
      description: 'Votre clé de licence arrive par e-mail.',
    },
    recover: {
      title: 'Retrouver ma clé — {name}',
      description: 'Clé perdue : recevez un code par e-mail et obtenez une nouvelle clé.',
    },
    extension: {
      title: 'Extension navigateur — {name}',
      description:
        'Installer l’extension pour Chrome, Edge et Firefox qui envoie pages, vidéos et liens à {name}.',
    },
    privacy: {
      title: 'Confidentialité — {name}',
      description: 'Les données que {name} collecte, pourquoi, et combien de temps.',
    },
    terms: {
      title: 'Conditions d’utilisation — {name}',
      description: 'Conditions d’utilisation de {name} et de l’offre PRO.',
    },
    contact: {
      title: 'Contact — {name}',
      description: 'Écrire à l’équipe de {name}.',
    },
  },
  nav: {
    label: 'Navigation principale',
    home: 'Accueil',
    features: 'Fonctionnalités',
    pricing: 'Tarifs',
    download: 'Télécharger',
    language: 'Langue',
    otherLanguage: 'English',
    skip: 'Aller au contenu',
  },
  footer: {
    tagline: 'Fait pour les connexions lentes, chères et instables.',
    product: 'Produit',
    help: 'Aide',
    legal: 'Informations',
    recover: 'Retrouver ma clé',
    extension: 'Extension navigateur',
    privacy: 'Confidentialité',
    terms: 'Conditions d’utilisation',
    contact: 'Contact',
    rights: '© {year} {name}. Tous droits réservés.',
  },
  common: {
    soon: 'Bientôt',
    available: 'Disponible',
    included: 'Inclus',
    unlimited: 'Illimité',
    free: 'Gratuit',
    pro: 'PRO',
    email: 'Adresse e-mail',
    noscript: 'Activez JavaScript dans votre navigateur pour utiliser ce formulaire.',
    serviceClosed:
      'Le paiement en ligne n’est pas encore ouvert. Revenez bientôt : cette page sera active au lancement de PRO.',
    networkError: 'Le serveur ne répond pas. Vérifiez votre connexion puis réessayez.',
    errors: {
      VALIDATION: 'Une information est invalide. Vérifiez le formulaire.',
      RATE_LIMIT: 'Trop d’essais en peu de temps. Patientez une minute puis réessayez.',
      PAYMENT: 'Le service de paiement ne répond pas. Réessayez dans quelques minutes.',
      INVALID_CODE: 'Code incorrect ou expiré. Demandez un nouveau code.',
      default: 'Une erreur est survenue. Réessayez dans quelques minutes.',
    },
  },
  home: {
    eyebrow: 'Windows et Linux · Gratuit',
    title: 'Téléchargez tout, même quand la connexion coupe.',
    lead: '{name} reprend vos téléchargements là où ils s’étaient arrêtés, après une coupure de réseau ou de courant. Vidéos, conversion, découpage : tout se fait sur votre ordinateur, en surveillant votre forfait data.',
    primary: 'Télécharger {name}',
    secondary: 'Voir les tarifs',
    highlightsTitle: 'Pensé pour les vraies conditions',
    highlights: [
      {
        title: 'Rien n’est perdu',
        text: 'Une coupure de courant ou de réseau ? Le téléchargement repart du dernier octet reçu, pas du début.',
      },
      {
        title: 'Votre forfait sous contrôle',
        text: 'Budget data par jour ou par mois, alerte à 80 %, pause automatique, heures creuses pour les forfaits nuit.',
      },
      {
        title: 'Léger sur les PC modestes',
        text: 'Prévu pour 4 Go de mémoire et les disques presque pleins, avec un mode PC modeste.',
      },
      {
        title: 'Tout reste chez vous',
        text: 'Vos fichiers et votre historique ne quittent jamais votre ordinateur. Aucune statistique d’utilisation n’est envoyée.',
      },
    ],
    modulesTitle: 'Une seule application',
    modulesLead: 'Chaque outil s’appuie sur un logiciel libre éprouvé.',
    modulesLink: 'Toutes les fonctionnalités',
    proTitle: 'PRO : un seul paiement, à vie',
    proText:
      'L’offre gratuite suffit pour commencer. PRO lève les limites pour {price}, payé une fois par mobile money ou carte.',
    proLink: 'Comparer Gratuit et PRO',
  },
  modules: [
    {
      id: 'downloads',
      name: 'Téléchargements',
      text: 'Liens HTTP et FTP, torrents et magnets, découpés en segments pour aller plus vite, avec reprise après coupure.',
      details: [
        'Plusieurs liens collés d’un coup, renommage, dossier au choix',
        'Jusqu’à 32 segments par fichier (8 en Gratuit)',
        'Limite de vitesse pour laisser de la bande passante au reste',
      ],
      engine: 'aria2',
      available: true,
    },
    {
      id: 'media',
      name: 'Vidéos et musique',
      text: 'Collez le lien d’une vidéo : choisissez la qualité ou l’audio seul, téléchargez une playlist entière.',
      details: [
        'Taille estimée avant de télécharger',
        'Playlists : 20 éléments en Gratuit, illimitées en PRO',
        'Session de votre navigateur pour les vidéos qui l’exigent',
      ],
      engine: 'yt-dlp',
      available: true,
    },
    {
      id: 'converter',
      name: 'Conversion',
      text: 'Convertissez une vidéo ou un son dans un autre format, ou extrayez l’audio, en lot.',
      details: [
        'MP4, WEBM, MP3, OGG, FLAC, WAV',
        'Qualité « Légère » pour WhatsApp et la data mobile',
        'Taille estimée avant de convertir',
      ],
      engine: 'FFmpeg',
      available: true,
    },
    {
      id: 'trimmer',
      name: 'Découpage',
      text: 'Gardez seulement le passage qui vous intéresse, avec aperçu, miniatures et forme d’onde.',
      details: ['Export rapide sans réencodage', 'Export précis à l’image près'],
      engine: 'FFmpeg',
      available: true,
    },
    {
      id: 'datasaver',
      name: 'Économie de données',
      text: 'Suivez ce que vous consommez et décidez quand télécharger.',
      details: [
        'Compteur par jour et par mois',
        'Budget, alerte à 80 %, pause à 100 %',
        'Heures creuses et bouton « Plus tard »',
        'Mode connexion mesurée',
      ],
      engine: '',
      available: true,
    },
    {
      id: 'share',
      name: 'Partage local',
      text: 'Envoyez et recevez des fichiers avec un téléphone sur le même Wi-Fi, grâce à un QR code, sans Internet.',
      details: [],
      engine: '',
      available: false,
    },
    {
      id: 'files',
      name: 'Fichiers',
      text: 'Retrouvez ce qui remplit votre disque, les doublons et les gros fichiers, et renommez en masse.',
      details: [],
      engine: '',
      available: false,
    },
    {
      id: 'transcription',
      name: 'Transcription',
      text: 'Sous-titres SRT ou VTT générés sur votre ordinateur, sans envoyer le son sur Internet.',
      details: [],
      engine: 'whisper.cpp',
      available: false,
    },
  ],
  features: {
    title: 'Fonctionnalités',
    lead: 'Tout ce que fait {name} aujourd’hui, et ce qui arrive.',
    engine: 'Moteur : {engine}',
    resilienceTitle: 'Robuste par conception',
    resilience: [
      'Reprise après une coupure de courant : les tâches reprennent à la réouverture.',
      'Détection du réseau : en cas de coupure, les téléchargements se mettent en attente et repartent seuls.',
      'Les fichiers inachevés ne remplacent jamais un fichier existant.',
    ],
  },
  download: {
    title: 'Télécharger {name}',
    lead: 'Gratuit, pour Windows (10 et 11) et Linux.',
    loading: 'Recherche de la dernière version…',
    recommended: 'Recommandé pour votre ordinateur',
    detected: 'Détecté : {system}',
    button: 'Télécharger pour {system}',
    version: 'Version {version}',
    size: '{size}',
    others: 'Autres systèmes',
    file: 'Système',
    fileSize: 'Taille',
    checksum: 'Empreinte SHA-256',
    none: 'Aucune version n’est encore publiée. Revenez bientôt.',
    unavailable: 'Impossible de joindre le serveur des versions. Réessayez plus tard.',
    mac: 'macOS n’est pas encore pris en charge : {name} existe pour Windows et Linux.',
    mobile:
      '{name} est une application pour ordinateur (Windows ou Linux). Ouvrez cette page sur votre PC pour la télécharger.',
    systems: {
      'win32-x64': 'Windows 64 bits',
      'win32-ia32': 'Windows 32 bits',
      'win32-arm64': 'Windows ARM',
      'linux-x64': 'Linux 64 bits',
      'linux-arm64': 'Linux ARM',
    } as Record<string, string>,
    megabytes: '{value} Mo',
    ia32Note:
      'Windows 32 bits : la conversion, le découpage et la fusion des vidéos ne sont pas disponibles (FFmpeg n’existe pas en 32 bits).',
    stepsTitle: 'Après le téléchargement',
    steps: [
      'Ouvrez le fichier téléchargé et suivez l’installation.',
      'Les outils vidéo (yt-dlp, et FFmpeg : 110 à 160 Mo) s’installent la première fois que vous en avez besoin, après votre accord, une seule fois.',
      'C’est prêt : collez un lien pour commencer.',
    ],
  },
  pricing: {
    title: 'Tarifs',
    lead: 'Commencez gratuitement. Passez à PRO quand vous en avez besoin.',
    freeName: 'Gratuit',
    freePrice: '0 GNF',
    freeText: 'Toutes les fonctions, avec quelques limites.',
    freeCta: 'Télécharger',
    proName: 'PRO',
    proPrice: '{price}',
    proPeriod: 'une seule fois, à vie',
    proText: 'Toutes les limites levées sur votre ordinateur.',
    proCta: 'Acheter PRO',
    feature: 'Fonction',
    rows: {
      downloads: 'Téléchargements simultanés',
      segments: 'Segments par fichier',
      conversions: 'Conversions et découpes',
      conversionsFree: '{count} par mois',
      playlists: 'Éléments par playlist',
      transcription: 'Transcription',
      transcriptionFree: 'Modèle de base, 10 min par fichier',
      transcriptionPro: 'Tous les modèles',
      datasaver: 'Économie de données',
      share: 'Partage local',
    },
    note: 'Les fonctions d’économie de données restent gratuites, pour tous.',
    faqTitle: 'Questions fréquentes',
    faq: [
      {
        q: 'Comment payer ?',
        a: 'Par mobile money (Orange Money, MTN MoMo…) ou carte bancaire, sur la page sécurisée de CinetPay. Nous ne voyons jamais vos informations de paiement.',
      },
      {
        q: 'Comment reçoit-on la licence ?',
        a: 'Par e-mail, quelques minutes après le paiement. Collez la clé dans {name}, page Licence.',
      },
      {
        q: 'Faut-il être connecté en permanence ?',
        a: 'Non. La licence est vérifiée sur votre ordinateur. Une connexion tous les 21 jours suffit pour la renouveler ; sans connexion plus longtemps, {name} repasse en Gratuit sans rien perdre, et PRO revient à la connexion suivante.',
      },
      {
        q: 'Et si je change d’ordinateur ?',
        a: 'Une licence fonctionne sur un ordinateur à la fois. Désactivez-la depuis la page Licence, puis activez-la sur le nouveau (un transfert tous les 30 jours).',
      },
      {
        q: 'J’ai perdu ma clé.',
        a: 'Indiquez l’adresse utilisée à l’achat sur la page « Retrouver ma clé » : un code vous est envoyé, puis une nouvelle clé.',
      },
    ],
  },
  checkout: {
    title: 'Acheter {name} PRO',
    lead: '{price}, payé une seule fois. La clé de licence est envoyée à l’adresse indiquée.',
    emailHint: 'Votre clé y sera envoyée. Vérifiez-la bien.',
    accept: 'J’accepte les conditions d’utilisation.',
    termsLink: 'Lire les conditions d’utilisation',
    submit: 'Payer {price}',
    redirecting: 'Ouverture de la page de paiement…',
    methods:
      'Vous allez être redirigé vers CinetPay : mobile money ou carte bancaire. Nous ne voyons jamais vos informations de paiement.',
    summaryTitle: 'Votre commande',
    summaryItem: '{name} PRO — licence à vie',
    summaryTotal: 'Total',
    includedTitle: 'Inclus',
    included: [
      '8 téléchargements simultanés, 32 segments',
      'Conversions et découpes illimitées',
      'Playlists illimitées',
      'Licence à vie, sans abonnement',
    ],
  },
  done: {
    title: 'Merci !',
    lead: 'Si votre paiement a été validé, votre clé de licence arrive par e-mail dans quelques minutes.',
    stepsTitle: 'Pour activer PRO',
    steps: [
      'Ouvrez {name} sur votre ordinateur.',
      'Allez sur la page Licence.',
      'Collez la clé reçue par e-mail, puis « Activer ».',
    ],
    noMail:
      'Rien reçu après 15 minutes ? Regardez dans les courriers indésirables, puis utilisez « Retrouver ma clé » avec la même adresse.',
    recover: 'Retrouver ma clé',
    download: 'Télécharger {name}',
  },
  recover: {
    title: 'Retrouver ma clé',
    lead: 'Indiquez l’adresse utilisée à l’achat : nous y envoyons un code à 6 chiffres. Avec ce code, vous obtenez une nouvelle clé (l’ancienne cesse de fonctionner, vos appareils déjà activés le restent).',
    send: 'Recevoir un code',
    sent: 'Si cette adresse correspond à un achat, un code vient d’y être envoyé.',
    code: 'Code reçu par e-mail',
    codeHint: '6 chiffres, valable 10 minutes.',
    verify: 'Obtenir ma nouvelle clé',
    restart: 'Utiliser une autre adresse',
    newKey: 'Votre nouvelle clé',
    newKeyHint: 'Elle vous a aussi été envoyée par e-mail. Collez-la dans {name}, page Licence.',
    copy: 'Copier la clé',
    copied: 'Clé copiée',
  },
  extension: {
    title: 'Extension navigateur',
    lead: 'L’extension pour Chrome, Edge et Firefox envoie à {name} la page, la vidéo ou le lien que vous regardez. Elle est fournie avec l’application.',
    howTitle: 'Ce qu’elle fait',
    how: [
      '« Envoyer cette page » : sur une page vidéo, {name} s’ouvre et propose les qualités disponibles.',
      'Elle liste les vidéos, sons et fichiers repérés sur la page, chacun avec son bouton « Envoyer ».',
      'Clic droit sur un lien, une vidéo ou la page : « Envoyer à {name} ».',
      'Si vous l’activez dans son menu : un bouton « Télécharger avec {name} » au survol des vidéos, sur tous les sites (le navigateur vous demande une fois l’autorisation). Un clic propose les qualités ; le téléchargement se suit dans une petite fenêtre (pourcentage, vitesse, temps restant).',
      'Rien ne se télécharge sans votre accord dans l’application.',
    ],
    installTitle: 'Installer',
    chromiumTitle: 'Chrome et Edge',
    chromium: [
      'Dans {name}, ouvrez Réglages → Intégration navigateurs, puis « Ouvrir le dossier de l’extension ».',
      'Dans le navigateur, ouvrez chrome://extensions (ou edge://extensions) et activez le « Mode développeur ».',
      'Cliquez sur « Charger l’extension non empaquetée » et choisissez ce dossier.',
    ],
    firefoxTitle: 'Firefox',
    firefox: [
      'Ouvrez about:debugging, puis « Ce Firefox ».',
      'Cliquez sur « Charger un module complémentaire temporaire » et choisissez le fichier manifest.json du dossier de l’extension.',
    ],
    firefoxNote:
      'Firefox retire ce module à sa fermeture ; une version installable durablement viendra avec sa publication sur le site des modules Firefox.',
    pairTitle: 'Associer, une seule fois',
    pair: [
      'Dans {name}, Réglages → Intégration navigateurs, copiez le code d’association.',
      'Cliquez sur l’icône de l’extension, collez le code, puis « Associer ».',
    ],
    privacyTitle: 'Vie privée',
    privacy: [
      'L’extension ne parle qu’à {name}, sur votre ordinateur (127.0.0.1). Aucune donnée de navigation ne part sur Internet.',
      'Elle ne lit une page que lorsque vous ouvrez son menu sur cette page, sauf si vous activez le bouton sur les vidéos.',
      'Seule l’extension associée peut envoyer un lien : un site web ne peut ni voir ni piloter {name}.',
    ],
    meanwhile:
      'Sans l’extension, copiez le lien dans votre navigateur et collez-le dans {name} : il le reconnaît tout seul.',
  },
  contact: {
    title: 'Contact',
    lead: 'Une question, un problème avec une licence, une idée ? Écrivez-nous.',
    emailLabel: 'E-mail',
    delay: 'Nous répondons en général sous 2 jours ouvrés, en français ou en anglais.',
    licenseTitle: 'Pour une licence',
    licenseText:
      'Indiquez l’adresse e-mail utilisée à l’achat. Ne nous envoyez jamais votre clé ni de code reçu par e-mail.',
    lostKey: 'Clé perdue ? Récupérez-la vous-même en deux minutes :',
  },
  privacy: {
    title: 'Politique de confidentialité',
    updated: 'Dernière mise à jour : 26 octobre 2026',
    intro:
      'Cette page décrit exactement les données que {name} traite, pourquoi, et combien de temps. En bref : l’application fonctionne sur votre ordinateur, sans compte et sans statistiques d’utilisation ; seules les données nécessaires à l’achat et à la licence PRO sont conservées sur notre serveur.',
    sections: [
      {
        title: 'Responsable du traitement',
        paragraphs: ['Augustin Kolié, personne physique, Conakry (Guinée). Contact : {email}.'],
      },
      {
        title: 'Dans l’application',
        paragraphs: [
          'Vos fichiers, votre historique de téléchargements, vos réglages et votre compteur de données restent sur votre ordinateur. Ils ne nous sont jamais envoyés.',
          'L’application n’envoie aucune statistique d’utilisation, aucun rapport de plantage et ne contient aucun traceur.',
          'Elle se connecte seulement : aux adresses que vous lui demandez de télécharger ; à GitHub, pour installer et mettre à jour ses outils (aria2, FFmpeg, yt-dlp) et vérifier que le réseau répond ; à notre serveur de licences, si vous utilisez PRO.',
          'Si vous choisissez d’utiliser la session de votre navigateur pour une vidéo, ses cookies sont lus sur votre ordinateur par yt-dlp pour ce site seulement ; ils ne nous sont jamais transmis.',
        ],
      },
      {
        title: 'Lors d’un achat',
        paragraphs: [
          'Nous conservons votre adresse e-mail (pour vous envoyer la clé et vous permettre de la retrouver), la commande (montant, devise, date, statut) et la réponse du prestataire de paiement (statut, moyen de paiement utilisé, référence de la transaction).',
          'Le paiement est réalisé sur la page de CinetPay. Votre numéro de mobile money ou de carte y est saisi et traité par CinetPay selon sa propre politique de confidentialité ; nous ne le recevons pas.',
          'Votre clé de licence n’est jamais conservée en clair : seule son empreinte (SHA-256) est enregistrée.',
        ],
      },
      {
        title: 'Lors de l’activation de PRO',
        paragraphs: [
          'Nous enregistrons un identifiant de votre ordinateur, calculé à partir de l’identifiant du système puis haché : il ne permet pas de retrouver votre ordinateur ni votre identité. S’y ajoutent la version de l’application et les dates d’activation et de dernière vérification.',
          'Ces données servent à limiter une licence à un appareil et à permettre son transfert.',
        ],
      },
      {
        title: 'Récupération d’une clé',
        paragraphs: [
          'Le code à 6 chiffres envoyé par e-mail est conservé haché, valable 10 minutes et utilisable une seule fois.',
        ],
      },
      {
        title: 'Journal de sécurité',
        paragraphs: [
          'Les opérations sensibles (achat, activation, désactivation, récupération) sont consignées avec leur date, pour détecter les fraudes et répondre à vos demandes.',
          'Votre adresse IP est utilisée sur le moment pour limiter le nombre de requêtes (protection contre les abus) ; notre serveur ne l’enregistre pas. L’hébergeur du serveur peut conserver des journaux techniques pendant une durée limitée.',
        ],
      },
      {
        title: 'Ce site',
        paragraphs: [
          'Ce site n’utilise aucun cookie, aucune mesure d’audience et aucun traceur. Il ne charge aucune police, image ni script depuis un autre site.',
          'Les formulaires d’achat et de récupération envoient l’adresse e-mail saisie à notre serveur de licences, et rien d’autre.',
        ],
      },
      {
        title: 'Destinataires',
        paragraphs: [
          'Vos données ne sont ni vendues ni louées. Elles sont traitées par nous et par les prestataires strictement nécessaires : CinetPay (paiement), l’hébergeur du serveur de licences et le service d’envoi des e-mails.',
        ],
      },
      {
        title: 'Durée de conservation',
        paragraphs: [
          'Commandes, paiements et licences : pendant toute la durée de vie de la licence, puis le temps exigé par les obligations comptables.',
          'Codes de récupération : 10 minutes de validité, supprimés ensuite.',
          'Activations : tant que la licence existe ; une désactivation est conservée pour appliquer le délai de transfert.',
        ],
      },
      {
        title: 'Vos droits',
        paragraphs: [
          'Conformément à la loi guinéenne L/2016/037/AN relative à la cybersécurité et à la protection des données à caractère personnel, vous pouvez demander l’accès à vos données, leur rectification ou leur suppression, et vous opposer à leur traitement, en écrivant à {email}. La suppression de vos données rend la licence associée inutilisable.',
        ],
      },
    ] as LegalSection[],
  },
  terms: {
    title: 'Conditions d’utilisation',
    updated: 'Dernière mise à jour : 26 octobre 2026',
    intro:
      'Ces conditions s’appliquent à l’application {name}, à ce site et à l’offre PRO. En installant l’application ou en achetant PRO, vous les acceptez.',
    sections: [
      {
        title: 'Éditeur',
        paragraphs: [
          '{name} est édité par Augustin Kolié, personne physique, Conakry (Guinée). Contact : {email}.',
        ],
      },
      {
        title: 'L’application',
        paragraphs: [
          '{name} est une application pour Windows et Linux. L’offre Gratuite donne accès à toutes les fonctions disponibles, avec les limites indiquées sur la page Tarifs.',
          'L’application s’appuie sur des logiciels libres (aria2, FFmpeg, yt-dlp…), distribués sous leurs propres licences, listées dans l’application.',
        ],
      },
      {
        title: 'Utilisation responsable',
        paragraphs: [
          'Vous êtes seul responsable des contenus que vous téléchargez, convertissez ou partagez. Respectez les droits d’auteur et les conditions des sites que vous utilisez : ne téléchargez que des contenus que vous avez le droit d’obtenir.',
          'Il est interdit de contourner le système de licence, de revendre des clés ou de les partager publiquement.',
        ],
      },
      {
        title: 'Offre PRO',
        paragraphs: [
          'PRO coûte {price}, payé une seule fois. La licence est valable pour toute la durée de vie du produit, sur un ordinateur à la fois. Elle peut être transférée vers un autre ordinateur une fois tous les 30 jours.',
          'La clé est envoyée par e-mail après la confirmation du paiement par le prestataire. La licence est vérifiée sur votre ordinateur ; une connexion à Internet au moins tous les 21 jours est nécessaire pour la renouveler. Sans connexion plus longtemps, l’application repasse en Gratuit sans perte de données, et PRO revient à la connexion suivante.',
          'Les limites des offres peuvent évoluer ; une licence PRO déjà achetée garde toujours au moins les avantages décrits au moment de l’achat.',
        ],
      },
      {
        title: 'Paiement',
        paragraphs: [
          'Le paiement est réalisé par CinetPay (mobile money ou carte bancaire). Nous ne recevons jamais vos informations de paiement.',
          'En cas de problème (paiement débité sans clé reçue, double paiement), écrivez à {email} avec l’adresse utilisée à l’achat : chaque demande est examinée.',
        ],
      },
      {
        title: 'Responsabilité',
        paragraphs: [
          'L’application est fournie telle quelle. Nous faisons le maximum pour qu’elle soit fiable, mais ne pouvons garantir qu’un site tiers reste téléchargeable, ni l’absence de toute erreur. Gardez une copie de vos fichiers importants.',
          'Notre responsabilité est limitée au montant payé pour PRO.',
        ],
      },
      {
        title: 'Modifications',
        paragraphs: [
          'Ces conditions peuvent être mises à jour ; la date en haut de page l’indique. Les changements importants sont annoncés sur ce site.',
        ],
      },
      {
        title: 'Droit applicable',
        paragraphs: [
          'Ces conditions sont régies par le droit guinéen. En cas de litige, une solution amiable est recherchée en priorité ; à défaut, les tribunaux de Conakry sont compétents.',
        ],
      },
    ] as LegalSection[],
  },
};

export type Dictionary = typeof fr;
