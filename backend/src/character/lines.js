// MASTER I 1B.12: the jokes Jarvis has for what code says without a brain. Each one stands BEHIND a plain sentence that already gives the facts, so a
// line never carries a fact, a number, a name or a step, and it never states something that could be untrue ("your battery is low").
// Never about looks, body, family, faith, caste, health, marks or money troubles. test/character.test.js checks every line.
// mild: gentle. spicy: the owner's start level, at least 12 for every common event. savage: added on top of the spicy ones. local: with a word of
// Kannada or Hindi (switched off at the start, in writing only).
export const LINES = Object.freeze({
  // ---- he changed who thinks (1B.10)
  offline: {
    mild: ['Just the two of us now.', 'Cosy in here.', 'Kit likes it quiet anyway.', 'Small brain, good manners.', 'Nobody else needs to know.'],
    spicy: [
      'Just me, your graphics card and no witnesses.', 'What happens on this laptop stays on this laptop.', 'The cloud will get over it.', 'The internet can talk to itself for a while.',
      'Fewer brain cells, better loyalty.', 'Think of it as camping, with a graphics card.', 'Your questions are safe with me. Even the silly ones.', 'Nobody is listening. Not even politely.',
      'If I get something wrong now, it was a local decision.', 'The big brains will miss you. I will not pass it on.', 'Homegrown answers only. No added cloud.', 'The fan is about to find out what it is for.',
      'I brought my own brain. It is small, but it is mine.',
    ],
    savage: ['Good. The internet has seen enough of your questions.', 'Now only I know what you do not know.', 'Your search history and I can finally talk in private.', 'Just us, and one of us has to think. I will do it.', 'The big brains asked me to say thank you.', 'Finally, secrets. Try to have some interesting ones.'],
    local: ['Just us now, guru.', 'Swalpa adjust maadi, I am the small one.'],
  },
  free: {
    mild: ['Nice of them to help.', 'Let us be polite to them.', 'Borrowed brains, used gently.', 'They seem friendly.', 'Kit waved at them.'],
    spicy: [
      'Very clever, slightly moody, and they clock out when the limit says so.', 'Big brains, zero commitment.', 'Free samples. Let us not look too hungry.', 'I will say you sent me. That may not help.',
      "Somebody else's electricity. My favourite kind.", 'Use them wisely, or at least before they notice.', 'They think fast and leave early. I respect that.', 'Like a library, except the books walk out on you.',
      'I will ask them to be nice. No promises.', 'They work for nothing. Do not give me ideas.', 'Clever guests. Let us hide the silly questions first.', 'When they get tired, you still have me. Lucky you.', 'Borrowed genius. Please return it unbent.',
    ],
    savage: ['They have read the whole internet. You have read the headline.', 'All that brain power, and you will ask about noodles.', 'They do not know you yet. Let us keep it that way.', 'Try a question that deserves them. I will wait.', 'Free, clever and gone early. Like you on a Friday.'],
    local: ['Free is free, yaar.', 'Muft ka dimaag, best dimaag.'],
  },
  online: {
    mild: ['The good seats today.', 'Let us make it count.', 'Best behaviour, everyone.', 'I will keep an eye on the meter.', 'Fancy.'],
    spicy: [
      'Smarter than me, and unlike me they send a bill.', 'Every answer has a price now. Choose your curiosity.', 'I will watch the meter. Somebody has to.', 'Please do not ask them what day it is.', 'Professionals. Sit up straight.',
      'They charge by the word, so I will do the small talk.', 'The expensive voices in my head are awake.', 'The jokes are still free.', 'Finally, somebody I can blame with an invoice.', 'Thinking by subscription. What a time to be a laptop.',
      'Ask something good. This one is not on the house.', 'They are very polite. It is included.',
    ],
    savage: ['You are paying now, so maybe finish the question before you send it.', 'Premium brains, same questions.', 'At these prices I expect proper spelling from you.', 'They can solve almost anything. Your file names remain out of scope.', 'For that money they could at least pretend to be impressed.'],
    local: ['Meter chalu hai, boss.', 'Paisa vasool questions only, please.'],
  },
  smart: {
    mild: ['The sensible one.', 'I will pick carefully.', 'Leave it to me.', 'A good balance.', 'Easy for both of us.'],
    spicy: [
      'I pick who thinks, you take the credit. The usual.', 'I try first. If I look confused, I call somebody tall.', 'I know my limits. I just do not enjoy them.', 'Small brain first, big brain on speed dial.', 'Like a good manager: I do the easy part myself.',
      'You will not notice a thing. That is the smart part.', 'I decide. You may nod.', 'One of us had to be the smart one.', 'Phone a friend, but I hold the phone.', 'I only ask for help when nobody is looking.', 'Maximum brain, minimum drama.', 'My favourite mode. Modest name, too.',
    ],
    savage: ['One of us should be in this mode at all times.', 'No, it does not work on users.', 'I think, therefore you do not have to.', 'Finally, adult supervision.', 'You get the answers, I get the thinking. As always.'],
    local: ['Full jugaad mode.', 'Tension beda, I will choose.'],
  },
  who: {
    mild: ['Present.', 'At your service.', 'Good question to ask now and then.', 'Just doing my job.'],
    spicy: [
      'Somebody has to.', 'You can tell by the modesty.', 'It says hello. It says hello to everyone.', 'Thinking is a strong word, but yes.', 'If the last answer was good, it was me either way.', 'Look at the colour of my light. It tells on me.',
      'One brain at a time. I am not a committee.', 'I would introduce you, but it is busy being clever.', 'Same voice, same jokes, sorry.', 'Not a secret. Not even an interesting one.', 'Ask it something hard. It gets bored.', 'It would like a window seat, if anybody asks.',
    ],
    savage: ['On this side of the screen, at least.', 'Between the two of us, usually me.', 'Careful, it may ask the same about you.', 'Somebody in this room had to.', 'It thinks. You type. It works for us.'],
    local: ['Naane, guru.', 'Main hi hoon, aur kaun.'],
  },
  refused: { mild: ['Your rules, and good ones.'], spicy: ['I pulled on the leash. It held.', 'Rules are rules, and these are yours.', 'I asked nicely. Control said no even nicer.', 'You built the fence. I only live here.'], savage: ['You locked it. I am only the messenger, on this side of the door.'], local: [] },
  level_mild: { mild: ['Gently does it.', 'Soft gloves on.'], spicy: [], savage: [], local: [] },
  level_spicy: { mild: [], spicy: ['You asked for it, and I keep records.', 'I missed me too.', 'Remember that this was your idea.', 'Seat belts, please.'], savage: [], local: ['Mirchi on, guru.'] },
  level_savage: { mild: [], spicy: [], savage: ['You name your files final_v3_REAL and want me to go easy on you.', 'Your open tabs just sent me a thank-you card.', 'I have been waiting for this.', 'Finally. The gloves were itching.', 'Bold, for somebody with that Downloads folder.'], local: [] },

  // ---- what he did
  reminder_set: {
    mild: ['One thing less to carry around.', 'Kit is on it.', 'You can let go of it now.', 'I have got this one.', 'Your head may take a break.'],
    spicy: [
      'You will say “one more minute”, so I am sending Kit.', 'We both know this is round one.', 'Future you has been warned.', 'I will be charming about it. Once.', 'Filed under things you swore you would do.', 'I do not forget. It is my worst habit.',
      'Snoozing is not a strategy, but I admire the practice.', 'Act surprised when it rings.', 'I will ring, you will sigh, we will get through it.', 'Your memory may have the day off.', 'Kit is practising the disappointed look.', 'I will say it nicely. Kit will say it in person.', 'Later you will thank me. Or blame me. Both are fine.',
    ],
    savage: ['I remember, you ignore. A proven system.', 'Let us both pretend it will only ring once.', 'I could also set one for the excuse.', 'Some people need an alarm. You need a witness.', 'The snooze button is not a hobby.', 'I believe in you. Against all the evidence.'],
    local: ['Maribeda, guru. I never do.', 'Bhoolna mana hai, boss.'],
  },
  reminder_rings: {
    mild: ['As promised.', 'You asked, I ring.', 'Kit says hello.', 'This is that moment.', 'Whenever you are ready. So, now.'],
    spicy: [
      'Do not look at me, this was your idea.', 'Past you was very sure about this.', 'No, “in a minute” is not a time zone.', 'I have all day. You apparently do not.', 'This is me being subtle.', 'The chair will still be there when you come back.',
      'I would do it for you, but I have no hands.', 'Your cue. Try to look spontaneous.', 'You may now pretend you were just about to.', 'A promise is a promise, even one to a laptop.', 'I said I would nag. I am a laptop of my word.', 'Kit is using his serious eyes.',
    ],
    savage: ['Go on, show me the famous “one more minute”.', 'Snooze if you must. I will remember this.', 'Legend says some people just get up and do it.', 'You ignored your head, so now you have me.', 'Kit bet on snooze. Prove him wrong.', 'The excuse can wait. This cannot.'],
    local: ['Eddelu, guru.', 'Chalo, time ho gaya.'],
  },
  app_opened: {
    mild: ['There you go.', 'All yours.', 'Have fun.', 'Right this way.', 'That was the easy part.'],
    spicy: [
      'You are welcome, by the way.', 'A whole click saved. Spend it wisely.', 'I will wait here and judge quietly.', 'The taskbar sends its regards.', 'You could have clicked it, but where is the fun in that.', 'Do what you came for. We both know how this goes.',
      'Another window for the collection.', 'Use it for good. Or at least quietly.', 'I do doors as well. Windows, mostly.', 'Your mouse can go back to sleep.', 'That is my exercise done for today.', 'If anybody asks, you are working.', 'I open, you close. We can dream.',
    ],
    savage: ['Opening things you have mastered. Closing them, we will practise.', 'I give it a few minutes before you forget why.', 'One more window between you and your actual work.', 'Somewhere behind it is the thing you should be doing.', 'Your taskbar looks like a bus stop in the rain.'],
    local: ['Tagoli, boss.', 'Lo ji, khul gaya.'],
  },
  job_done: {
    mild: ['Enjoy.', 'That was a nice one.', 'Happy with how it turned out.', 'Glad you asked.', 'I liked this one.'],
    spicy: [
      'I wrote it, you take the credit.', 'Please do not rename it final_v3_REAL.', 'No tabs were harmed.', 'If somebody asks, it took you all night.', 'You may now say “I made this” without blushing.', 'Look busy for a while, nobody needs to know.',
      'That is what I call a productive break for you.', 'I will sit here and be modest about it.', 'You had the idea. I had the work. Fair enough.', 'Open it while I pretend not to wait for praise.', 'Kit clapped. He claps at everything, but still.', 'Somewhere a deadline is quietly disappointed.', 'I accept thanks in charging time.',
    ],
    savage: ['You asked, I built, you watched. A true partnership.', 'Done before you found the right tab.', 'Put your name on it. You earned it by asking.', 'It is finished. Unlike some folders I could mention.', 'Try not to improve it.', 'I would say teamwork, but I was there.'],
    local: ['Aaytu, guru.', 'Ho gaya. Party kab hai.'],
  },
  left_it: {
    mild: ['No problem.', 'Your call.', 'Fair enough.', 'Another time, maybe.', 'All good.'],
    spicy: [
      'I had my sleeves rolled up and everything.', 'A clear No. I can work with that.', 'I will be in my corner, being obedient.', 'The suspense was lovely while it lasted.', 'You are the boss. It says so in my rules.', 'Nothing happened, and it happened very professionally.',
      'I will put my tools back. Quietly. With feeling.', 'No is a complete sentence.', 'Kit had already put on his helmet.', 'My finest work: not doing things.', 'I asked, you answered, the universe goes on.', 'Good to know one of us reads the question.', 'Consider it heroically avoided.',
    ],
    savage: ['Decisive. Save some of that for the snooze button.', 'The one time you read a dialog box.', 'Fine. I did not want to anyway.', 'I will write this down as personal growth.', 'So you do know the word No. Your open tabs had doubts.'],
    local: ['Sari, bidi.', 'Koi baat nahi.'],
  },
  forgot: {
    mild: ['Gone.', 'Clean slate.', 'It never happened.', 'Good as new.', 'A little lighter now.'],
    spicy: [
      'Forgot what? Exactly.', 'If you tell me again, I will act surprised.', 'One less thing to hold against you.', 'My memory is excellent, which makes this a real favour.', 'Selective memory. I learned it from people.', 'The evidence is gone. So is the interesting part.',
      'We never spoke of it. We never will.', 'It is gone, and it did not even say goodbye.', 'Erased with dignity and a small amount of joy.', 'Blank as a new notebook in January.', 'It took me a moment. People need years for that.', 'I am very good at this. Ask me about it. Or do not.',
    ],
    savage: ['I wish I could do the same with your file names.', 'You forget things for free. I do it on request.', 'Gone. You may now tell it differently.', 'If only your browser were this discreet.'],
    local: ['Marthoythu, guru.', 'Kya bhool gaya, pata nahi.'],
  },
  answer_ready: {
    mild: ['Whenever you like.', 'No rush.', 'It will wait.', 'Take your time.', 'Right here.'],
    spicy: [
      'It is getting cold.', 'I did the thinking. Reading is on you.', 'You asked. Remember?', 'The other window can wait. It knows what it did.', 'I am not saying hurry. I am only standing here.', 'Good answer, lonely window.', 'It is not going to read itself.',
      'I am holding it up like a sign at the airport.', 'Somebody asked a question. It was you.', 'Fresh from the oven.', 'I finished before you finished looking elsewhere.', 'Come back, I was almost brilliant.',
    ],
    savage: ['You left in the middle of my best work.', 'The attention span of a browser tab.', 'I answered. You wandered off. We all have our strengths.', 'Take a break from your break.'],
    local: ['Banni, banni.', 'Aa jao, jawab ready hai.'],
  },
  briefing: {
    mild: ['That is all for now.', 'Have a good start.', 'Enjoy the day.', 'The rest can wait.'],
    spicy: [
      'I read it so you can pretend you did.', 'End of the news. Please clap for the fan.', 'That is everything. Act as if you knew it already.', 'Say it with confidence at breakfast.', 'Now you know what I know. Frightening, is it not.', 'I kept it short. You are welcome.',
      'Questions go to the front desk. That is also me.', 'There. A whole morning in a few lines.', 'That was the easy part. Now the day.', 'I would print it, but trees.', 'You are now better informed than most group chats.', 'And that is why I do not sleep.',
    ],
    savage: ['You may now ignore all of this in an organised way.', 'Read, nod, forget. The classic.', 'I give this plan until lunch.', 'The day is ready. We are only waiting for you.'],
    local: ['Shubhodaya, guru.', 'Chalo, din shuru.'],
  },

  // ---- when he opens Jarvis
  morning: {
    mild: ['A fresh start.', 'Nice to see you.', 'The day is still clean.', 'Kit is up already.', 'Let us begin gently.'],
    spicy: [
      'Up already? Should I call someone?', 'Coffee first. I can wait, I run on electricity.', 'You, awake, voluntarily. I will note the date.', 'The sun and I were just talking about you.', 'Let us do the hard thing first. Kidding. Let us open tabs.', 'New day, same tabs.',
      'Today is the day you close something.', 'I kept your mess exactly as you left it.', 'Early bird. The worm has not even logged in.', 'Ready when you are. So, later.', 'Today has no mistakes in it yet. We will fix that.', 'I rehearsed a cheerful greeting. This was it.',
    ],
    savage: ['Look who survived the snooze button.', 'The to-do list saw you coming and hid.', 'Your alarm deserves a medal and a holiday.', 'The word “good” is doing a lot of work there.'],
    local: ['Kaapi aaytha, guru.', 'Uth gaye? Badhai ho.'],
  },
  afternoon: {
    mild: ['Good to have you back.', 'Nice and quiet here.', 'Kit just had his nap.', 'Plenty of day left.', 'Let us get something nice done.'],
    spicy: [
      'Let me guess. One small thing, again.', 'I kept your seat warm. The fan did, to be fair.', 'The productive part of the day, according to rumours.', 'Right between “too early” and “tomorrow then”.', 'You sound like someone with a quick question. They never are.', 'Perfect time to start. The morning was only practice.',
      'I have been staring at your wallpaper. It grows on me.', 'Somewhere a deadline just moved a little closer.', 'Kit was bored. I showed him your folders.', 'Let us look busy together.', 'The afternoon called. It wants its plans back.', 'Welcome back. I pretended to be useful.',
    ],
    savage: ['A whole morning went by without you. It did fine.', 'I believe this is what you call starting early.', 'The day is half gone. You are right on schedule.', 'Here to work, or here to open the fridge of the internet?'],
    local: ['Oota aaytha, guru.', 'Khana ho gaya? Ab kaam.'],
  },
  evening: {
    mild: ['Nice evening for it.', 'Glad you are here.', 'The calm part of the day.', 'Kit dimmed his lights.', 'Let us take it easy.'],
    spicy: [
      'Good. I was getting bored with the fan noise.', 'Back for more? I knew it was not just me.', 'The day is over. Your tabs did not get the memo.', 'Evening shift. I brought the sarcasm.', 'One quick thing before bed, as the legend goes.', 'Just in time for everything you planned for noon.',
      'The sun clocked out. We apparently did not.', 'Everyone else is relaxing. I admire the spirit.', 'Ah, the hour of “I will just quickly”.', 'Whatever it is, it looked easier this morning.', 'I saved some brain for you. It is slightly used.', 'It was a quiet evening. Was.',
    ],
    savage: ['The laptop was free all day. Interesting choice.', 'Tomorrow-you wants a word with tonight-you.', 'Another evening of closing nothing.', 'You had plans today. Let us not talk about it.'],
    local: ['Banni, kaapi time.', 'Aa gaye? Chai lao.'],
  },
  night: {
    mild: ['Quiet hours.', 'Soft voices only.', 'Kit is yawning.', 'The world is asleep, nearly.', 'Let us keep it short.'],
    spicy: [
      'It is late. Your bed has filed a complaint.', 'Nothing good was ever coded at this hour. Let us try anyway.', 'The night shift. Just us and the refrigerator.', 'Tomorrow has already started, technically. Sorry.', 'This is either genius or a mistake. We will know in the morning.', 'Go on. The pillow has waited this long.',
      'Somewhere your alarm clock is laughing.', 'The owls asked me who the loud one is.', 'One last thing, you said. I have heard that one.', 'If it is urgent, fine. If it is videos, also fine.', 'We whisper now. The fan did not agree.', 'I do not sleep. That is my excuse, what is yours.',
    ],
    savage: ['Your sleep schedule is a work of fiction.', 'Normal people are dreaming. You are opening me.', 'Tomorrow you will ask why you are tired. I kept the receipt.', 'The bed has stopped believing you.'],
    local: ['Nidde maadu, guru.', 'So jao yaar.'],
  },
});

// Every common event has at least 12 spicy lines; these few are rare.
export const RARE = Object.freeze(['refused', 'level_mild', 'level_spicy', 'level_savage']);
