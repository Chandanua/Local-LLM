// The key window. It knows nothing but what it shows, and the key leaves it only through window.keys.save().
const $ = (id) => document.getElementById(id);
const say = (text, bad = false) => { $('hint').textContent = text; $('hint').classList.toggle('bad', bad); };

const info = await window.keys.info();
if (!info) window.keys.cancel();
else {
  document.title = `Connect ${info.name}`;
  $('title').textContent = `Connect ${info.name}`;
  $('where').textContent = info.local ? `${info.host} is a program on this laptop.` : `Your key goes to ${info.host} and nowhere else.`;
  $('label').textContent = info.local ? 'Does it want a key? Most do not: leave this empty' : 'Paste your key';
  $('page').hidden = !info.known;
  if (!info.known && !info.local) {
    $('stranger').hidden = false;
    $('stranger').textContent = `Jarvis does not know ${info.host}. Go on only if you trust it: it gets this key and what you ask.`;
  }
  const facts = info.local
    ? ['It counts as layer 1 and costs nothing.', 'Jarvis cannot see what it does with your questions, so your files and your memory stay with Ollama.']
    : ['Windows encrypts the key for your user. The page, the database and the brains never see it.',
      'They see what you ask them. It costs your money, only inside the limit you set. The limit starts at ₹0.',
      'The clipboard is emptied afterwards. If you use its history (Win+V), delete the key there too.'];
  $('facts').replaceChildren(...facts.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
}

$('key').addEventListener('input', () => { const text = $('key').value.trim(); say(text.length > 8 ? `It ends in ${text.slice(-4)}` : ''); });
$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('save').disabled = true;
  say('One moment');
  const { error } = await window.keys.save($('key').value);
  if (!error) { $('key').value = ''; return; } // the window closes now
  $('save').disabled = false;
  say(error, true);
  $('key').focus();
});
$('cancel').addEventListener('click', () => window.keys.cancel());
$('page').addEventListener('click', () => window.keys.openPage());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.keys.cancel(); });
