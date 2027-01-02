// What the made-up voices say in the voice tests (part 5). Gates, written down before the first run:
//   heard:        at least 95 of 100 sentences that start with "Jarvis" wake him (clean, and with noise 15 dB below the voice)
//   false wakes:  at most 1 in 8 hours of other speech (LibriSpeech test-clean), after the second check
//   light:        within 300 ms after the word ends; CPU while waiting: at most 3 %
//   commands:     at least 18 of 20 spoken commands written down right (the word that matters, not every comma)
// `want` = what must be in the written words (lower case, one of the spellings in each group).
export const COMMANDS = [
  { say: 'open WhatsApp Beta', want: [['whatsapp beta']] },
  { say: 'open Notepad', want: [['notepad']] },
  { say: 'open VS Code', want: [['vs code', 'vscode', 'visual studio code']] },
  { say: 'set the volume to thirty percent', want: [['volume'], ['30', 'thirty']] },
  { say: 'what is the time now?', want: [['time']] },
  { say: 'open my Downloads folder', want: [['download']] },
  { say: 'pause the music', want: [['pause'], ['music']] },
  { say: 'remind me at six thirty to call Ravi', want: [['6:30', '6.30', 'six thirty', '630'], ['ravi']] },
  { say: 'make a PDF from my lab record', want: [['pdf'], ['lab record']] },
  { say: 'search for the weather in Bengaluru', want: [['weather'], ['bengaluru', 'bangalore']] },
  { say: 'open OBS Studio', want: [['obs']] },
  { say: 'take a screenshot', want: [['screenshot', 'screen shot']] },
  { say: 'what is on my screen?', want: [['screen']] },
  { say: 'close Spotify', want: [['spotify']] },
  { say: 'write a mail to my professor about the seminar', want: [['mail'], ['professor'], ['seminar']] },
  { say: 'make the screen a little brighter', want: [['bright']] },
  { say: 'how much is eighteen percent of four thousand five hundred?', want: [['18', 'eighteen'], ['4,500', '4500', 'four thousand']] },
  { say: 'open Android Studio', want: [['android studio']] },
  { say: 'turn on do not disturb', want: [['do not disturb']] },
  { say: 'stop everything', want: [['stop everything']] },
];
// Sounds like the name but is not: these must not wake him (the small detector may ask, the second check says no).
export const NEAR = ['Travis, open the door', 'The service is very slow today', 'Java is a programming language', 'The harvest is ready', 'I am a bit nervous about the exam', 'Jars of honey stand on the shelf', 'Marvin said he would come later', 'Drivers must update their papers', 'The jar with the sugar is empty', 'She was jealous of his new phone'];
export const EN = 'af_alloy af_aoede af_bella af_heart af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis'.split(' ');
export const IN = 'hf_alpha hf_beta hm_omega hm_psi'.split(' '); // Hindi voices reading English: nearest to an Indian accent that is here
export const VOICES = [...EN, ...IN];
