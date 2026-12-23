// MASTER I, I2 (2.3): names and folders that hold passwords and keys. One list for the locks, for every tool that reads and for the index of his projects.
// All in lower case, with backslashes.
export const SECRET_NAME = /^(?:\.env(?:\..*)?|.*\.(?:pem|key|ppk|pfx|p12|kdbx?|jks|keystore|ovpn|gpg|agilekeychain|opvault|wallet)|id_(?:rsa|dsa|ecdsa|ed25519).*|[._]netrc|\.npmrc|\.pypirc|\.pgpass|\.git-credentials|\.htpasswd|credentials(?:\.json)?|client_secret.*\.json|service[-_]?account.*\.json|token\.json|secrets?\.(?:json|ya?ml|toml|env|txt)|wallet\.dat|logins\.json|key[34]\.db|\.claude\.json|\.credentials\.json|(?:my |all )?pass ?words?(?:[ _-]?list)?\.(?:txt|csv|xlsx?|docx?|json|md|pdf)|recovery[-_ ]?(?:codes?|keys?|phrase).*|seed[-_ ]?phrase.*)$/;
export const SECRET_FOLDER = new RegExp(['(?:^|\\\\)(?:\\.ssh|\\.gnupg|\\.aws|\\.azure|\\.kube|\\.password-store|\\.claude|\\.codex|\\.gemini|\\.docker\\\\config\\.json|\\.config\\\\(?:gh|gcloud|rclone|hub|op))(?:\\\\|$)',
  '\\\\appdata\\\\(?:local|locallow|roaming)\\\\(?:google\\\\chrome[^\\\\]*|chromium|microsoft\\\\edge[^\\\\]*|bravesoftware|vivaldi|opera software|yandex|mozilla|thunderbird|the browser company[^\\\\]*|zen|librewolf|waterfox)(?:\\\\|$)',
  '\\\\appdata\\\\(?:local|locallow|roaming)\\\\microsoft\\\\(?:credentials|protect|vault|crypto|systemcertificates|identitycache|tokenbroker|outlook|windows\\\\webcache)(?:\\\\|$)',
  '\\\\appdata\\\\.*\\\\?(?:1password|bitwarden|keepass|lastpass|dashlane|nordpass|enpass|roboform|proton ?pass|exodus|electrum|atomic|ledger live|trezor|bitcoin|ethereum|monero|coinomi|guarda|phantom|metamask|telegram desktop|signal|github cli)[^\\\\]*(?:\\\\|$)'].join('|'));

export const isSecretName = (fileName) => SECRET_NAME.test(String(fileName).toLowerCase());
// A path inside a folder he chose, with either slash: one closed name on the way is enough.
export const isSecretPath = (rel) => { const p = String(rel).toLowerCase().replaceAll('/', '\\'); return p.split('\\').some((s) => s && SECRET_NAME.test(s)) || SECRET_FOLDER.test(p); };
