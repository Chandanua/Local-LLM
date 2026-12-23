// MASTER I 1B.5: the one question, once, at the moment a bigger brain is needed. Yes: big brains on the internet may think for him. No: this laptop
// only. Control changes it later.
import YesNo from './YesNo.jsx';

export const BRAIN_QUESTION = 'Use big brains on the internet? They see what you ask.';
export default function BrainCard({ onAnswer }) {
  return <YesNo label="Question about big brains" text={BRAIN_QUESTION} onAnswer={onAnswer} />;
}
