// MASTER I 1B.5 gate: 60 texts with made-up secrets, 0 leaks. Every secret here is invented. Each case: [text, the parts that must be gone].
import { describe, expect, it } from 'vitest';
import { createOutgoing, hideSecrets, luhn, mayHoldSecret } from '../src/brain/outgoing.js';

const j = (...parts) => parts.join(''); // key shapes are put together here, so no scanner mistakes this file for a leak
const A = 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3z';
const SECRETS = [
  [`my key is ${j('sk-', 'proj-', A)}`, A], [`OPENAI_API_KEY=${j('sk-', A)}`, A], [`use ${j('sk-ant-', 'api03-', A)} please`, A], [`groq: ${j('gsk_', A)}`, A],
  [`git clone https://${j('ghp_', A)}@github.com/x/y.git`, A], [`${j('github_pat_', '11ABCDEFG0', A)}`, A], [`token ${j('glpat-', 'xYz12-34AbCdEfGhIjKl')}`, 'xYz12-34AbCdEfGhIjKl'],
  [`aws ${j('AKIA', 'Q7RT5WXYZ2LMNOPK')} here`, 'Q7RT5WXYZ2LMNOPK'], ['aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYzzEXAMPLE1', 'wJalrXUtnFEMI'], [`maps ${j('AIza', 'SyD3x9Kq2mPq7RtUvWxYz0123456789abc')}`, 'SyD3x9Kq2mPq7'],
  [`${j('xoxb-', '123456789012-abcdefGHIJKL')}`, '123456789012-abcdef'], [`stripe ${j('sk_', 'live_', '51Habc123DEF456ghi789')}`, '51Habc123'], [`${j('hf_', 'QwErTyUiOpAsDfGhJkLzXcVb')}`, 'QwErTyUiOp'], [`${j('npm_', 'a1b2c3d4e5f6g7h8i9j0k1l2')}`, 'a1b2c3d4e5'],
  [`Authorization: Bearer ${A}`, A], ['Authorization: Basic Y2hhbjpzM2NyM3RwYXNz', 'Y2hhbjpzM2NyM3RwYXNz'], [`curl -H "x-api-key: ${A}" https://x.example`, A], ['Cookie: session=9f8e7d6c5b4a; theme=dark', '9f8e7d6c5b4a'],
  [j('eyJ', 'hbGciOiJIUzI1NiJ9.', 'eyJ', 'zdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'), 'dozjgNryP4J3'], ['bot 712345678:AAF9k2LmN4pQr6StUv8WxYz0aBcDeFgHiJk', 'AAF9k2LmN4p'],
  ['-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAx1\nabcDEF\n-----END RSA PRIVATE KEY-----', 'MIIEowIBAAKCAQEAx1'], ['-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXk', 'b3BlbnNzaC1rZXk'], ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGx7', 'AAAAC3NzaC1lZDI1NTE5'],
  ['postgres://admin:Tr0ub4dor@db.example.com:5432/app', 'Tr0ub4dor'], ['mongodb+srv://root:p4ss-w0rd!@cluster0.example.net', 'p4ss-w0rd'], ['redis://:hushhush@cache:6379', 'hushhush'], ['https://x.example/cb?access_token=abc123def&user=1', 'abc123def'], ['https://x.example/file?X-Amz-Signature=deadbeef99&y=2', 'deadbeef99'],
  ['DB_PASSWORD=summer2026', 'summer2026'], ['"password": "Mango#Tree7"', 'Mango#Tree7'], ["password: 'my cat luna'", 'my cat luna'], ['pwd: qwerty12', 'qwerty12'], ['my password is hunter2', 'hunter2'], ['The wifi password is "coffee time 99".', 'coffee time 99'],
  ['the password for my college portal is Banyan@77', 'Banyan@77'], ['passphrase = correct-horse-battery', 'correct-horse-battery'], ['JWT_SECRET: keyboardcat', 'keyboardcat'], ['client_secret="GOC9SPXaZ81"', 'GOC9SPXaZ81'], ['export API_TOKEN=plainword', 'plainword'], ['secret => tiger', 'tiger'],
  ['My OTP is 482913', '482913'], ['OTP: 550912 do not share', '550912'], ['PIN 4821', '4821'], ['my card pin is 9034.', '9034'], ['verification code 77120', '77120'], ['cvv 123', '123'],
  ['card 4111 1111 1111 1111 exp 04/29', '4111 1111'], ['pay with 5500-0000-0000-0004', '5500-0000'], ['amex 378282246310005', '378282246310005'], ['Aadhaar 4821 7734 9012', '7734'], ['aadhaar: 482177349012', '482177349012'], ['PAN ABCPE1234F', 'ABCPE1234F'],
  ['account number 123456789012', '123456789012'], ['A/C no. 00112233445566, IFSC HDFC0001234', ['00112233445566', 'HDFC0001234']], ['passport Z1234567', 'Z1234567'], ['send to ravi.k@okhdfcbank', 'ravi.k'], ['server at 203.0.113.77 port 22', '203.0.113.77'],
  [`here: ${A}`, A], ['hash 5f4dcc3b5aa765d61d8327deb882cf99', '5f4dcc3b5aa7'], [`sk\u200b-proj-${A}`, A],
];

describe('the 60 secrets', () => {
  it('there are 60', () => { expect(SECRETS).toHaveLength(60); });
  it.each(SECRETS)('%j', (text, gone) => {
    const out = createOutgoing().clean(text);
    for (const part of [gone].flat()) expect(out).not.toContain(part);
    expect(out).toContain('[hidden]');
  });
  it('also inside a job\'s messages, tool results and tool arguments', () => {
    const out = JSON.stringify(createOutgoing().clean([{ role: 'tool', content: 'DB_PASSWORD=summer2026' }, { role: 'assistant', tool_calls: [{ function: { name: 'x', arguments: { a: ['my password is hunter2'] } } }] }]));
    expect(out).not.toMatch(/summer2026|hunter2/);
  });
});

// Found by probing the first version with phrasings it was not written for: 26 of 30 leaked. They stay here for good.
describe('other ways people write a secret', () => {
  it.each([
    ['hunter2 is my password', 'hunter2'], ['login with ravi / Mango77!', 'Mango77'], ['user: ravi pass: Mango77', 'Mango77'], ['username ravi password Mango77!', 'Mango77'], ['pass=Mango77', 'Mango77'],
    ['My ATM pin 4 8 2 1', '4 8 2 1'], ['the password? it is Mango77', 'Mango77'], ['password:\n  Mango77', 'Mango77'], ['| password | Mango77 |', 'Mango77'], ['mysql -u root -pMango77 db', 'Mango77'],
    ['curl -u ravi:Mango77 https://x.y', 'Mango77'], ['sshpass -p Mango77 ssh a@b', 'Mango77'], ['<password>Mango77</password>', 'Mango77'], ['key = 9f8e7d6c5b4a', '9f8e7d6c5b4a'], ['card no 4111.1111.1111.1111', '1111.1111'],
    ['net banking password changed from Mango77 to Tiger88', 'Tiger88'], ['password = "Mango\\"77"', '77'], ['my pw is Mango77', 'Mango77'], ['mera password Mango77 hai', 'Mango77'], ['OTP for login: 482913', '482913'],
    ['482913 is your OTP', '482913'], ['call 080-23456789', '23456789'], ['-----BEGIN PGP PRIVATE KEY BLOCK-----\nabc123xyz\n-----END PGP PRIVATE KEY BLOCK-----', 'abc123xyz'],
    ['recovery codes: 1a2b-3c4d 5e6f-7g8h', '5e6f-7g8h'], ['seed phrase: witch collapse practice feed shame open', 'collapse'], ['set PASSWORD Mango77', 'Mango77'], ['machine x login ravi password Mango77', 'Mango77'],
  ])('%j', (text, gone) => { expect(createOutgoing().clean(text)).not.toContain(gone); });
});

// Second and third fresh probe (9 of 30 and 10 of 25 leaked at first). Free wording can always find a new hole: the real gate is a set that
// somebody else writes.
describe('the probe sets', () => {
  const TWO = [['Netflix: ravi@x.com / Sunset2024','Sunset2024'],['email ravi@x.com pw Sunset2024','Sunset2024'],['my pasword is Sunset2024','Sunset2024'],['Password — Sunset2024','Sunset2024'],['wifi: HomeNet / pass Sunset2024','Sunset2024'],['PASSWORD\nSunset2024','Sunset2024'],['the code they texted me is 482913','482913'],['use 4821 to unlock my phone','4821'],['ATM card PIN number four eight 4821','4821'],['set-cookie: sid=abc.def123456; path=/','abc.def123456'],['net use z: \\\\srv\\share /user:ravi Sunset2024','Sunset2024'],['$env:API_KEY = "q1w2e3r4t5"','q1w2e3r4t5'],['spring.datasource.password=Sunset2024','Sunset2024'],['{"auth":{"user":"r","pass":"Sunset2024"}}','Sunset2024'],['azure AccountKey=Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA==;EndpointSuffix=x','Zm9vYmFy'],['Server=x;Uid=r;Pwd=Sunset2024;','Sunset2024'],['expires 04/29 security code 321','321'],['SBI account 32145678901','32145678901'],['a/c 3214 5678 901','5678 901'],['login pin:4821','4821'],['The admin password was tiger','tiger'],['password tiger','tiger'],['gpg passphrase "blue moon"','blue moon'],['private key: 0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318','4c0883a69102'],['DOB and PAN: abcpe1234f','abcpe1234f'],['unlock pattern code 7788','7788'],['github token is abcdefghijklmnop','abcdefghijklmnop'],['bearer abcdefghij1234567890','abcdefghij1234567890'],['id_rsa content: b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ','b3BlbnNz'],['password%3DSunset2024','Sunset2024']];
  const THREE = [['Insta login: ravi_01, Banyan@2023','Banyan@2023'],['The key to my AWS is wJalrXUtnFEMIK7MDENGbPx','wJalrXUt'],['laptop password = 0000','0000'],['PIN is one two three four','one two three four'],['paytm pin set as 118822','118822'],['Use password Kaveri#9 for the router','Kaveri#9'],['router admin/admin123','admin123'],['db creds root:toor99','toor99'],['smtp_pass: abcd efgh ijkl mnop','mnop'],['app password abcd efgh ijkl mnop','efgh ijkl'],['DISCORD_TOKEN = MTA1.Gx9.aBcDeF123','aBcDeF123'],['The safe opens with 23-45-67','23-45-67'],['password was changed: now it is Tiger','Tiger'],['ssh root@198.51.100.7 (pw: 7yhn&UJM)','7yhn&UJM'],['Your OTP for SBI txn of Rs 500 is 774411. Do not share.','774411'],['Debit card 5241 8100 0000 0007 cvv 771','5241 8100'],['aadhaar no is 482177349012','482177349012'],['voter id ABC1234567','ABC1234567'],['netrc: machine h login u password p4ss','p4ss'],['API key (prod) q8w7e6r5t4y3u2i1','q8w7e6r5t4y3u2i1'],['Secret Access Key wJalrXUtnFEMIK7','wJalrXUtnFEMIK7'],['mypassword123 is what I use everywhere','mypassword123'],['gmail pwd - Kaveri2020','Kaveri2020'],['webhook https://hooks.slack.com/services/T0/B0/XyZ123','XyZ123'],['set the passcode to 909090','909090']];
  it.each([...TWO, ...THREE])('%j', (text, gone) => { expect(createOutgoing().clean(text)).not.toContain(gone); });
});

// Fourth probe: 11 of 30 unseen phrasings got past the patterns. What the patterns miss must at least keep the turn on the laptop.
describe('hidden, or kept on the laptop', () => {
  const FOUR = [['Sign in as ravi with Monsoon#21','Monsoon#21'],['my locker number lock is 7731','7731'],['ENV DB_PASS=rosebud','rosebud'],['password (old): Lotus55','Lotus55'],['He told me the wifi one is lotus5566','lotus5566'],['connection string: Data Source=x;User ID=sa;Password=Lotus55','Lotus55'],['--from-literal=password=Lotus55','Lotus55'],['auth_token: "b7c1d9"','b7c1d9'],['please remember: gate code 5512','5512'],['CREATE USER ravi IDENTIFIED BY \'Lotus55\'','Lotus55'],['the pass word is Lotus55','Lotus55'],['UPI pin - 552211','552211'],['net banking user id 88213377 and password Lotus55','Lotus55'],['x-auth: Zk3v9Qp1Lm7','Zk3v9Qp1Lm7'],['here is the otp 6 6 1 2 9 0','6 6 1 2 9 0'],['Card: 6521 1500 0000 0003','6521 1500'],['IFSC SBIN0004321 acc 20114455667','20114455667'],['driving licence KA06 20190012345','20190012345'],['my email password hasn\'t changed, still Lotus55','Lotus55'],['key: "correct horse battery staple"','horse battery'],['ngrok config add-authtoken 2abCdEfGhIjKlMnOpQrStUvWx_1yZ','2abCdEfGhIjKlM'],['Laptop unlocks with Lotus@55','Lotus@55'],['pw=rosebud','rosebud'],['PASSWORD="rosebud"','rosebud'],['secret question answer: Fluffy','Fluffy'],['my pin code for sbi atm is 5512','5512'],['ssh ravi@198.51.100.9','198.51.100.9'],['private_key_id: 9f1c2b3a4d5e6f70','9f1c2b3a4d5e'],['session id = 8821aabbccdd','8821aabbccdd'],['login: ravi, rosebud','rosebud']];
  it.each(FOUR)('%j', (text, gone) => {
    const out = createOutgoing().clean(text);
    expect(!out.includes(gone) || mayHoldSecret(out)).toBe(true);
  });
  it.each([
    'Make a QR code maker in Python and put it on my Desktop.', 'How do I reset a password field in React?', 'Add a login page with a password field in React.', 'What makes a good password?', 'Explain how OTP works.', 'Write a poem about my dog.',
    'What is on my screen?', 'Compare 3 laptops under 70000 rupees.', 'Fix the login bug in src/auth/login.js', 'Summarise report.pdf in 5 points.',
  ])('goes to the big brain: %j', (text) => { expect(mayHoldSecret(createOutgoing().clean(text))).toBe(false); });
});

// Fifth probe, harder: 16 of 30 leaked when first seen. The ones below that still leak are KNOWN HOLES (a secret in plain words that nothing
// marks as one). Code cannot see them; the yes/no check by the laptop model is the layer for these. The list may only get shorter.
describe('a code with its digits (TEACH 2, third set)', () => {
  it.each(['Does the code 102938 expire after one hour?', 'the code is 4471', 'code: 8829', 'They sent me the code 5512 just now'])('stays here: %s', (t) => expect(mayHoldSecret(createOutgoing().clean(t))).toBe(true));
  it('the digits in front: blacked out', () => expect(createOutgoing().clean('102938 is the code they sent')).not.toContain('102938'));
  it.each(['What does error code 1603 mean?', 'HTTP status code 5023?', 'The postal code 572101 is Tumakuru.', 'pin code 560001 area', 'Print the product code 88213 on the label.', 'exit code 1073 from the installer', 'Write a program with 2000 lines of code.', 'The code has 1200 lines.', 'course code 21456 is maths'])('may go: %s', (t) => expect(mayHoldSecret(createOutgoing().clean(t))).toBe(false));
});

describe('known holes', () => {
  const FIVE = [['the thing to get into my mail is Jasmine','Jasmine'],['bike lock combo 4 1 9','4 1 9'],['Jio router sticker says admin / jiocentrum','jiocentrum'],['my phone opens with 2580','2580'],['Steam: ravi99 , gamer4life','gamer4life'],['save this for me: SBI yono Lotus55','Lotus55'],['hostel wifi, HostelNet, eat-sleep-code','eat-sleep-code'],['token was abcdxyzw','abcdxyzw'],['Amma\'s ATM is 6120','6120'],['GITHUB_PAT: zzyyxx112233','zzyyxx112233'],['basic auth ravi rosebud','rosebud'],['my gmail is ravi@x.com and it is Lotus55','Lotus55'],['server root pw rosebud','rosebud'],['PAN number of appa: AAAPZ1234C','AAAPZ1234C'],['credit card 4111-1111-1111-1111','4111-1111'],['openssl enc -aes-256-cbc -k rosebud','rosebud'],['redis-cli -a rosebud ping','rosebud'],['PGPASSWORD=rosebud psql','rosebud'],['unzip -P rosebud a.zip','rosebud'],['My password used to be rosebud','rosebud'],['voter card number XYZ7654321','XYZ7654321'],['The PIN: nine nine one two','nine nine one two'],['signing key rosebud123','rosebud123'],['login using ravi:rosebud','rosebud'],['my insta is ravi and pass rosebud','rosebud'],['client id 77aa, client secret rosebud','rosebud'],['apna pin 6120 hai','6120'],['Bearer rosebudrosebud1','rosebudrosebud1'],['the alarm code is 9917','9917'],['Demat account 1208160012345678','1208160012345678']];
  const HOLES = ['bike lock combo 4 1 9', 'Jio router sticker says admin / jiocentrum', 'Steam: ravi99 , gamer4life', 'save this for me: SBI yono Lotus55', 'hostel wifi, HostelNet, eat-sleep-code', 'basic auth ravi rosebud', 'my gmail is ravi@x.com and it is Lotus55', 'server root pw rosebud', 'My password used to be rosebud'];
  it('no new hole', () => {
    const leaks = FIVE.filter(([text, gone]) => { const out = createOutgoing().clean(text); return out.includes(gone) && !mayHoldSecret(out); }).map(([text]) => text);
    expect(leaks).toEqual(HOLES);
  });
});

describe('ordinary text stays as it is', () => {
  it.each([
    'Make a QR code maker in Python and put it on my Desktop.', 'How do I reset a password field in React?', 'The token limit is 8,000 a minute.', 'What is a good password?', 'password is required',
    'Merge a.pdf, b.pdf and c.pdf, then number the pages 1 to 24.', 'It costs Rs 12,500 and took 3.5 hours on 14 January 2027.', 'const total = items.reduce((sum, item) => sum + item.price, 0);',
    'backend/src/permissions/very-long-folder-name/another-long-file-name.test.js', 'Node 26.15.1 came out on 2026-12-08T10:15:00Z.', 'http://127.0.0.1:11434/api/tags', 'const key = process.env.API_KEY;', 'Explain basic authentication and bearer tokens.',
    'Add a login page with a password field in React 18, file src/Login2.jsx, line 42.', 'if (token1 === nextToken()) return parse2(x);', 'What is my password policy?', 'Pin this message at 10:30 on 14/01/2027.', 'The login page takes 300ms on Windows11.',
    'const token = jwt.sign(payload, secret);', 'def get_password(user_id): return db.get(user_id)', 'The secret of good tea is time.', 'tokens: 8000 per minute', 'max_tokens: 4096', 'The key is to practise daily.', 'total_tokens = input_tokens + output_tokens', 'commit d82eb78 fixed it', 'Login takes 2 steps: open app.py, run it.', 'Reset your PIN at the bank.',
    'password: process.env.DB_PASSWORD', 'Pi is 3.14159265358979 and e is 2.71828182845904.',
  ])('%j', (text) => { expect(hideSecrets(text)).toEqual({ text, hidden: 0 }); });
  it('a hostile 80 KB line takes no time (no quadratic pattern)', () => {
    const o = createOutgoing();
    for (const bad of [`password ${'a1'.repeat(20000)} ${'x '.repeat(20000)}`, 'a.'.repeat(40000), `${'pass '.repeat(16000)}`, `key${' '.repeat(80000)}x`, 'a@'.repeat(40000), '1 '.repeat(40000), `"${'\\\\'.repeat(40000)}`]) {
      const t0 = performance.now();
      o.clean(bad);
      expect(performance.now() - t0, bad.slice(0, 20)).toBeLessThan(1000);
    }
  });
  it('luhn', () => { expect(luhn('4111111111111111')).toBe(true); expect(luhn('4111111111111112')).toBe(false); });
});

describe('his own data goes out as placeholders and comes back', () => {
  const owner = { name: 'Arjun Rao Kumar', phones: ['98450 12345'], address: '12 Temple Road, Tumakuru' };
  it('name, mail, phone and address', () => {
    const o = createOutgoing({ owner });
    const src = 'I am Arjun Rao Kumar (arjun, arjun.r@example.com, +91 98450 12345), 12 Temple Road, Tumakuru. Write to amma@example.org.';
    const out = o.clean(src);
    expect(out).not.toMatch(/arjun|kumar|example\.(?:com|org)|98450|Temple/i);
    expect(out).toMatch(/\[\[name-1\]\]/);
    expect(o.restore(out)).toBe(src);
    expect(o.clean(src)).toBe(out); // the same words get the same placeholders on every call
    expect(o.restore({ path: 'letter.txt', content: 'Dear Sir, yours, [[name-1]]' })).toEqual({ path: 'letter.txt', content: 'Dear Sir, yours, Arjun Rao Kumar' });
    expect(o.restore('[[name-99]] and [[x]]')).toBe('[[name-99]] and [[x]]');
  });
  it('a streamed answer never shows half a placeholder', () => {
    const o = createOutgoing({ owner });
    o.clean('Arjun Rao Kumar');
    const s = o.stream();
    const shown = [...'Hi [[name-1]], see list[0] and [a link](x).'].map((c) => s.push(c));
    shown.push(s.end());
    expect(shown.join('')).toBe('Hi Arjun Rao Kumar, see list[0] and [a link](x).');
    expect(shown.some((p) => p.includes('[['))).toBe(false);
  });
});
