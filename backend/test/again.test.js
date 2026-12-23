// MASTER I 3.1: "every weekday at 8, tell me the weather" -> how often (cron), in words, and what is to be done.
import { describe, expect, it } from 'vitest';
import { asReminder, findAgain } from '../src/briefing/again.js';

describe('again and again, in plain words', () => {
  it.each([
    ['Every weekday at 8 in the morning, tell me the weather and my reminders.', '0 8 * * 1-5', 'every weekday at 08:00', 'tell me the weather and my reminders'],
    ['remind me every day at 9pm to take a walk', '0 21 * * *', 'every day at 21:00', 'remind me to take a walk'],
    ['Every morning send me the news', '0 8 * * *', 'every day at 08:00', 'send me the news'],
    ['every night at 11:30 back up my project folder', '30 23 * * *', 'every day at 23:30', 'back up my project folder'],
    ['clean my downloads folder every Sunday', '0 9 * * 0', 'every Sunday at 09:00', 'clean my downloads folder'],
    ['every monday and thursday at 6 pm remind me to go to the gym', '0 18 * * 1,4', 'every Monday and Thursday at 18:00', 'remind me to go to the gym'],
    ['remind me every 30 minutes to drink water', '*/30 * * * *', 'every 30 minutes', 'remind me to drink water'],
    ['check the server every 2 hours', '0 */2 * * *', 'every 2 hours', 'check the server'],
    ['every hour remind me to stand up', '0 * * * *', 'every hour', 'remind me to stand up'],
    ['every weekend at 10 tell me a story', '0 10 * * 0,6', 'every Saturday and Sunday at 10:00', 'tell me a story'],
    ['remind me daily at 7:15 am to stretch', '15 7 * * *', 'every day at 07:15', 'remind me to stretch'],
    ['every month remind me to pay the rent', '0 9 1 * *', 'on the 1st of every month at 09:00', 'remind me to pay the rent'],
    ['every evening at 7 read me the headlines', '0 19 * * *', 'every day at 19:00', 'read me the headlines'],
  ])('%s', (said, cron, label, rest) => { expect(findAgain(said)).toEqual({ cron, label, rest }); });
  it.each(['remind me at 5 to call mum', 'what is every day like in Japan?', 'remind me every 7 minutes to blink', 'I go to the gym every day', 'how do I run a script every hour?', ''])('%s: not a repeated wish this code can plan', (said) => { expect(findAgain(said)).toBeNull(); });
});

describe('other words for a reminder', () => {
  it.each([
    ['set a timer for 10 minutes', 'remind me in 10 minutes that the timer is over'], ['Start a 5 minute timer', 'remind me in 5 minutes that the timer is over'],
    ['wake me up at 7', 'remind me at 7 to wake up'], ["don't let me forget to call the bank at 4pm", 'remind me to call the bank at 4pm'],
    ['remind me at 5 to stretch', 'remind me at 5 to stretch'], ['set an alarm for 6:30 am', 'set an alarm at 6:30 am'],
  ])('%s -> %s', (said, same) => { expect(asReminder(said)).toBe(same); });
});
